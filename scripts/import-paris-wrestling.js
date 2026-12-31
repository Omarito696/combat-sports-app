import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from 'vite';
import { judoFinishMethod } from '../src/lib/judoFinish.js';
import { verifyEvent } from '../src/lib/verification.js';

const deltaArgument = process.argv.find(arg => arg.startsWith('--raf-results='));
const additional = Boolean(deltaArgument) || process.argv.includes('--additional');
const judo = process.argv.includes('--judo');
const adcc = process.argv.includes('--adcc');
if ([judo, additional, adcc].filter(Boolean).length > 1) throw new Error('Select one tournament archive at a time.');
const archiveFile = judo ? './data/judo.json' : adcc ? './data/adcc.json' : additional ? './data/additional-wrestling.json' : './data/olympic-wrestling.json';
const archive = JSON.parse(readFileSync(deltaArgument ? deltaArgument.slice('--raf-results='.length) : new URL(archiveFile, import.meta.url)));
const judoProfiles = judo ? JSON.parse(readFileSync(new URL('./data/judo-profiles.json', import.meta.url))) : {};
if (deltaArgument && archive.some(event => event.organization !== 'RAF' ||
  event.status !== 'upcoming' || !/^https:\/\/en\.wikipedia\.org\/w\/index\.php\?oldid=\d+$/.test(event.source) ||
  event.bouts.some(bout => ![0, 1].includes(bout[5])))) {
  throw new Error('Expected only completed RAF results with pinned Wikimedia revisions.');
}
const discipline = judo ? 'Judo' : adcc ? 'BJJ' : 'Wrestling';
const places = { 1968: 'Mexico City, Mexico', 1972: 'Munich, West Germany', 1976: 'Montreal, Canada', 1980: 'Moscow, Soviet Union', 1984: 'Los Angeles, United States', 1988: 'Seoul, South Korea',
  1992: 'Barcelona, Spain', 1996: 'Atlanta, United States', 2000: 'Sydney, Australia', 2004: 'Athens, Greece', 2008: 'Beijing, China', 2012: 'London, United Kingdom',
  2016: 'Rio de Janeiro, Brazil', 2020: 'Tokyo, Japan', 2024: 'Paris, France' };
const stages = ['Championship final', 'Gold medal match', 'Bronze medal match', 'Semifinal', 'Quarterfinal',
  'Fifth-place match', 'Seventh-place match', 'Ninth-place match', 'Repechage', 'Round of 16', 'Round of 32', 'Round of 64', 'Round of 128', 'Qualification', 'Tournament bout', 'Final pool', 'Pool stage'];
const uuid = value => createHash('sha256').update(`${judo ? 'judo' : adcc ? 'adcc' : 'paris-wrestling'}:${value}`).digest('hex')
  .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-8$3-a$4-$5');
const legacyNames = new Set(['Rei Higuchi', 'Spencer Lee', 'Gulomjon Abdullaev',
  'Bekzat Almaz Uulu', 'Aman Sehrawat', 'Darian Cruz']);
const legacyMedalKeys = new Map([
  ['Rei Higuchi', 'gold'], ['Gulomjon Abdullaev', 'bronze-a'], ['Aman Sehrawat', 'bronze-b'],
]);
const athletes = new Map();
const events = [];
const fights = [];
const updates = [];
const scoreText = value => Array.isArray(value) ? value.join(' / ') || null : value == null ? null : String(value);
const today = new Date().toISOString().slice(0, 10);

for (const bracket of archive.toSorted((a, b) => b.year - a.year)) {
  const { year, title, weight, date, venue, source, bouts } = bracket;
  const hasResults = bouts.some(bout => bout[5] === 0 || bout[5] === 1 || (judo && bout[11]?.shared_win === true));
  if (bracket.status === 'upcoming' && date < today && !hasResults) {
    console.log(`Skipped expired schedule snapshot: ${bracket.name}.`);
    continue;
  }
  const cardSource = bracket.officialSource ?? source;
  const cardSourceType = bracket.officialSource ? 'official_org' : 'wikipedia';
  const organization = bracket.organization ?? 'Olympics';
  const legacy = organization === 'Olympics' && year === 2024 && title === "Men's freestyle 57 kg";
  const eventKey = additional ? `bracket:${organization}:${year}:${title}` : `bracket:${year}:${title}`;
  const event = {
    id: uuid(legacy ? 'medal-bouts:mens-freestyle-57kg' : eventKey),
    name: bracket.name ?? `${places[year].split(',')[0]} ${year} · ${title}`,
    discipline, organization, date, venue, location: bracket.location ?? places[year],
    status: bracket.status ?? 'completed',
    date_source_url: cardSource, date_source_type: cardSourceType,
    card_source_url: cardSource, card_source_type: cardSourceType, event_confidence: 'medium',
  };
  const bracketAthletes = new Map();
  const bracketFights = bouts.toSorted((a, b) => stages.indexOf(a[0]) - stages.indexOf(b[0]))
    .map(([stage, left, right, leftScore, rightScore, winnerIndex, method, boutWeight, finishTime, finishPeriod, titleBout, scoreDetails], index) => {
      if (adcc && ((finishPeriod != null && !Number.isInteger(finishPeriod)) || typeof titleBout !== 'boolean')) {
        throw new Error(`Invalid ADCC bout fields in ${event.name}: ${left.name} vs ${right.name}`);
      }
      const sharedWin = judo && scoreDetails?.shared_win === true;
      const noWinner = judo && scoreDetails?.no_winner === true;
      if (noWinner && (sharedWin || winnerIndex != null || !scoreDetails.source || scoreDetails.result_code !== 'double_disqualification')) {
        throw new Error(`Invalid double disqualification in ${event.name}`);
      }
      if (sharedWin && (winnerIndex != null || !scoreDetails.source || !scoreDetails.result_code)) {
        throw new Error(`Invalid joint judo result in ${event.name}`);
      }
      const winner = [left, right][winnerIndex];
      const withdrawnPairing = judo && Boolean(scoreDetails?.pairing_correction_source);
      const completed = !withdrawnPairing && Boolean(winner || sharedWin || noWinner);
      const legacyMedal = legacy && stage.includes('medal match') && legacyMedalKeys.get(winner?.name);
      if (legacyMedal && winnerIndex === 1) {
        [left, right] = [right, left];
        [leftScore, rightScore] = [rightScore, leftScore];
      }
      const ids = [left, right].map(person => {
        const id = uuid(`athlete:${legacyNames.has(person.name) ? person.name : person.key}`);
        const bio = judoProfiles[person.key];
        if (!athletes.has(id)) athletes.set(id, {
          id, name: person.name, nationality: person.country, discipline, organization, weight_class: boutWeight ?? weight,
          ...(person.wikipedia !== false && { wikipedia_url: `https://en.wikipedia.org/wiki/${encodeURIComponent(person.key)}` }),
          weight_source_url: cardSource, weight_source_type: cardSourceType,
          wins: null, losses: null, draws: null, no_contests: null,
          ...(bio && { wikidata_id: bio.qid, date_of_birth: bio.birth, height_cm: bio.height }),
        });
        bracketAthletes.set(id, { id, name: person.name });
        return id;
      });
      const winnerId = ids[legacyMedal ? 0 : winnerIndex];
      const scoreA = scoreText(leftScore);
      const scoreB = scoreText(rightScore);
      const officialResult = scoreDetails?.result_code ? scoreDetails.source : null;
      const resultSource = (adcc ? scoreDetails?.source : null) ?? officialResult ?? source ?? cardSource;
      const resultSourceType = adcc && resultSource?.startsWith('https://adcombat.com/') ? 'official_org'
        : adcc && resultSource?.startsWith('https://www.flograppling.com/') ? 'sports_db'
          : officialResult ? 'official_org' : (source ? 'wikipedia' : cardSourceType);
      const finishMethod = judo && completed && judoFinishMethod({
        method, time: finishTime, year, division: boutWeight ?? bracket.name.split(' · ').at(-1), details: scoreDetails,
      });
      // Retain the imported bout ID when a published draw corrects a round or pairing.
      const identityStage = judo ? scoreDetails?.original_stage ?? stage : stage;
      const identityKeys = judo && scoreDetails?.original_athlete_keys
        ? scoreDetails.original_athlete_keys : [left.key, right.key];
      const fight = {
        id: uuid(legacyMedal ? `match:${legacyMedal}`
          : `match:${event.id}:${identityStage}:${[...identityKeys].sort().join('|')}${judo && boutWeight?.endsWith(' Open') ? `:${boutWeight}` : ''}`),
        event_id: event.id, discipline, weight_class: boutWeight ?? weight,
        fighter_a_id: ids[0], fighter_b_id: ids[1], fighter_a_name: left.name, fighter_b_name: right.name,
        status: withdrawnPairing ? 'cancelled' : completed ? 'completed' : 'scheduled',
        winner_id: completed ? winnerId ?? null : null, winner_name: completed ? winner?.name ?? null : null,
        method: withdrawnPairing ? null : method,
        is_main_event: stage === 'Gold medal match' || (organization === 'RAF' && index === 0),
        is_title_fight: Boolean(titleBout), order: index + 1, card_section: stage,
        rounds: bracket.rounds ?? (['NCAA', 'RAF'].includes(organization) || (organization === 'Olympics' && [1968, 1972, 1976].includes(year)) || Array.isArray(leftScore) ? 3 : 2),
        finish_time: withdrawnPairing ? null : finishTime ?? null, finish_round: withdrawnPairing ? null : finishPeriod ?? null,
        fighter_a_score: scoreA, fighter_b_score: scoreB,
        result_source_url: completed ? resultSource : null, result_source_type: completed ? resultSourceType : null,
        result_confidence: completed ? 'medium' : 'low',
        card_source_url: judo && !completed ? (bracket.officialDraw ?? cardSource) : cardSource, card_source_type: cardSourceType,
        ...(judo && { statistics: { judo: { competition: organization, ...scoreDetails, ...(finishMethod && { finish_method: finishMethod }) } } }),
        ...(!judo && !adcc && { statistics: { wrestling: { score_format: Array.isArray(leftScore) ? 'periods' : 'total',
          team_a: left.code, team_b: right.code,
          ...(scoreDetails && { score_details: scoreDetails }),
          ...(additional && { competition: organization, style: bracket.style ?? title.replace(/ \d+ kg$/, '') }),
        } } }),
      };
      if (completed) updates.push({
        id: uuid(`result:${fight.id}`), fight_id: fight.id, type: 'fight_end', fighter_name: winner?.name ?? null,
        description: noWinner ? `${left.name} and ${right.name} both disqualified`
          : sharedWin ? `${left.name} and ${right.name} declared joint winners`
          : `${winner.name} won · ${method}${scoreA != null && scoreB != null ? ` · ${left.name} ${scoreA} — ${right.name} ${scoreB}` : ''}`,
      });
      return fight;
    });
  const activeBracketFights = bracketFights.filter(fight => fight.status !== 'cancelled');
  const verification = verifyEvent(event, activeBracketFights, [...bracketAthletes.values()]);
  if (verification.verified_fight_count !== activeBracketFights.length) {
    throw new Error(`Invalid tournament bracket ${event.name}: ${JSON.stringify(verification.fight_verifications.filter(x => !x.verification.valid))}`);
  }
  events.push(event);
  fights.push(...bracketFights);
}
for (const rows of [events, fights, updates]) {
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Duplicate tournament record IDs.');
}

if (deltaArgument && fights.length && process.argv.includes('--publish')) {
  const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
  if (!env.FIGHT_CATALOG_SERVER_KEY || !env.VITE_SUPABASE_URL) throw new Error('Catalog writer configuration is missing.');
  const client = createClient(env.VITE_SUPABASE_URL, env.FIGHT_CATALOG_SERVER_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let published = 0;
  for (const fight of fights) {
    const { id, event_id, fighter_a_id, fighter_b_id, winner_id, winner_name, method,
      fighter_a_score, fighter_b_score, result_source_url, result_source_type, result_confidence, statistics } = fight;
    const fields = { status: 'completed', winner_id, winner_name, method, fighter_a_score, fighter_b_score,
      result_source_url, result_source_type, result_confidence, statistics };
    const { data: changed, error } = await client.from('fight').update(fields)
      .eq('id', id).eq('event_id', event_id).eq('fighter_a_id', fighter_a_id).eq('fighter_b_id', fighter_b_id)
      .eq('status', 'scheduled').is('winner_id', null).select('id').maybeSingle();
    if (error) throw new Error(`Cannot publish RAF bout ${id}: ${error.message}`);
    if (!changed) {
      // Recover a result message if the previous run finished the bout before writing it.
      const { data: existing, error: readError } = await client.from('fight').select('id')
        .eq('id', id).eq('status', 'completed').eq('winner_id', winner_id).eq('method', method)
        .eq('fighter_a_score', fighter_a_score).eq('fighter_b_score', fighter_b_score)
        .eq('result_source_url', result_source_url).maybeSingle();
      if (readError) throw new Error(`Cannot verify RAF bout ${id}: ${readError.message}`);
      if (!existing) continue;
    }
    const { error: updateError } = await client.from('fight_event').upsert(
      updates.find(update => update.fight_id === id), { ignoreDuplicates: true });
    if (updateError) throw new Error(`Cannot publish RAF result message ${id}: ${updateError.message}`);
    published++;
  }
  console.log(`Published or verified ${published} scheduled RAF bout result(s).`);
} else if (!deltaArgument && process.argv.includes('--publish')) {
  const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
  if (!env.FIGHT_CATALOG_SERVER_KEY || !env.VITE_SUPABASE_URL) throw new Error('Catalog writer configuration is missing.');
  const client = createClient(env.VITE_SUPABASE_URL, env.FIGHT_CATALOG_SERVER_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const writes = [
    ['fighter', [...athletes.values()], additional],
    ['event', events.filter(row => row.status === 'completed')],
    ['event', events.filter(row => row.status === 'upcoming'), true],
    ['fight', fights.filter(row => row.status === 'completed' || row.status === 'cancelled')],
    ['fight', fights.filter(row => row.status === 'scheduled'), true],
    ['fight_event', updates],
  ];
  for (const [table, rows, ignoreDuplicates = false] of writes) {
    for (let offset = 0; offset < rows.length; offset += 100) {
      const { error } = await client.from(table).upsert(rows.slice(offset, offset + 100), {
        defaultToNull: false, ignoreDuplicates,
      });
      if (error) throw new Error(`Cannot import ${table} at row ${offset + 1}: ${error.message}`);
    }
  }
  if (judo) {
    for (const draw of archive.filter(bracket => bracket.status === 'upcoming' && bracket.officialDraw && bracket.bouts.length)) {
      const eventId = uuid(`bracket:${draw.year}:${draw.title}`);
      const visible = new Set(fights.filter(fight => fight.event_id === eventId).map(fight => fight.id));
      if (!visible.size) continue;
      const { data: rows, error: readError } = await client.from('fight').select('id,status,statistics')
        .eq('event_id', eventId).in('status', ['scheduled', 'cancelled']);
      if (readError) throw readError;
      const restored = rows.filter(row => row.status === 'cancelled' && row.statistics?.judo?.draw_source && visible.has(row.id)).map(row => row.id);
      for (let offset = 0; offset < restored.length; offset += 100) {
        const { error } = await client.from('fight').update({ status: 'scheduled' })
          .eq('event_id', eventId).eq('status', 'cancelled').in('id', restored.slice(offset, offset + 100));
        if (error) throw error;
      }
      const superseded = rows.filter(row => row.status === 'scheduled' && row.statistics?.judo?.draw_source && !visible.has(row.id)).map(row => row.id);
      for (let offset = 0; offset < superseded.length; offset += 100) {
        const { error } = await client.from('fight').update({ status: 'cancelled' })
          .eq('event_id', eventId).eq('status', 'scheduled').in('id', superseded.slice(offset, offset + 100));
        if (error) throw error;
      }
    }
  }
  console.log(`Published the ${judo ? 'judo' : adcc ? 'ADCC' : additional ? 'additional wrestling' : 'Olympic wrestling'} archive.`);
}
console.log(`${events.length} brackets, ${fights.length} bouts, ${athletes.size} athlete profiles.`);

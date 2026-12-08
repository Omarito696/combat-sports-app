import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from 'vite';
import { verifyEvent } from '../src/lib/verification.js';

const archive = JSON.parse(readFileSync(new URL('./data/olympic-wrestling.json', import.meta.url)));
const discipline = 'Wrestling';
const organization = 'Olympics';
const places = { 2004: 'Athens, Greece', 2008: 'Beijing, China', 2012: 'London, United Kingdom',
  2016: 'Rio de Janeiro, Brazil', 2020: 'Tokyo, Japan', 2024: 'Paris, France' };
const stages = ['Gold medal match', 'Bronze medal match', 'Semifinal', 'Quarterfinal',
  'Fifth-place match', 'Repechage', 'Round of 16', 'Round of 32', 'Qualification', 'Pool stage'];
const uuid = value => createHash('sha256').update(`paris-wrestling:${value}`).digest('hex')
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

for (const bracket of archive.toSorted((a, b) => b.year - a.year)) {
  const { year, title, weight, date, venue, source, bouts } = bracket;
  const legacy = year === 2024 && title === "Men's freestyle 57 kg";
  const event = {
    id: uuid(legacy ? 'medal-bouts:mens-freestyle-57kg' : `bracket:${year}:${title}`),
    name: `${places[year].split(',')[0]} ${year} · ${title}`,
    discipline, organization, date, venue, location: places[year], status: 'completed',
    date_source_url: source, date_source_type: 'wikipedia',
    card_source_url: source, card_source_type: 'wikipedia', event_confidence: 'medium',
  };
  const bracketAthletes = new Map();
  const bracketFights = bouts.toSorted((a, b) => stages.indexOf(a[0]) - stages.indexOf(b[0]))
    .map(([stage, left, right, leftScore, rightScore, winnerIndex, method], index) => {
      const winner = [left, right][winnerIndex];
      const legacyMedal = legacy && stage.includes('medal match') && legacyMedalKeys.get(winner.name);
      if (legacyMedal && winnerIndex === 1) {
        [left, right] = [right, left];
        [leftScore, rightScore] = [rightScore, leftScore];
      }
      const ids = [left, right].map(person => {
        const id = uuid(`athlete:${legacyNames.has(person.name) ? person.name : person.key}`);
        if (!athletes.has(id)) athletes.set(id, {
          id, name: person.name, nationality: person.country, discipline, organization, weight_class: weight,
          wikipedia_url: `https://en.wikipedia.org/wiki/${encodeURIComponent(person.key)}`,
          weight_source_url: source, weight_source_type: 'wikipedia',
          wins: null, losses: null, draws: null, no_contests: null,
        });
        bracketAthletes.set(id, { id, name: person.name });
        return id;
      });
      const winnerId = ids[legacyMedal ? 0 : winnerIndex];
      const scoreA = scoreText(leftScore);
      const scoreB = scoreText(rightScore);
      const fight = {
        id: uuid(legacyMedal ? `match:${legacyMedal}`
          : `match:${event.id}:${stage}:${[left.key, right.key].sort().join('|')}`),
        event_id: event.id, discipline, weight_class: weight,
        fighter_a_id: ids[0], fighter_b_id: ids[1], fighter_a_name: left.name, fighter_b_name: right.name,
        status: 'completed', winner_id: winnerId, winner_name: winner.name, method,
        is_main_event: stage === 'Gold medal match', order: index + 1, card_section: stage,
        rounds: Array.isArray(leftScore) ? 3 : 2,
        fighter_a_score: scoreA, fighter_b_score: scoreB,
        result_source_url: source, result_source_type: 'wikipedia', result_confidence: 'medium',
        card_source_url: source, card_source_type: 'wikipedia',
        statistics: { wrestling: { score_format: Array.isArray(leftScore) ? 'periods' : 'total',
          team_a: left.code, team_b: right.code } },
      };
      updates.push({
        id: uuid(`result:${fight.id}`), fight_id: fight.id, type: 'fight_end', fighter_name: winner.name,
        description: `${winner.name} won · ${method}${scoreA != null && scoreB != null ? ` · ${left.name} ${scoreA} — ${right.name} ${scoreB}` : ''}`,
      });
      return fight;
    });
  const verification = verifyEvent(event, bracketFights, [...bracketAthletes.values()]);
  if (verification.verified_fight_count !== bouts.length) {
    throw new Error(`Invalid wrestling bracket ${event.name}: ${JSON.stringify(verification.fight_verifications.filter(x => !x.verification.valid))}`);
  }
  events.push(event);
  fights.push(...bracketFights);
}
for (const rows of [events, fights, updates]) {
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Duplicate wrestling record IDs.');
}

if (process.argv.includes('--publish')) {
  const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
  if (!env.FIGHT_CATALOG_SERVER_KEY || !env.VITE_SUPABASE_URL) throw new Error('Catalog writer configuration is missing.');
  const client = createClient(env.VITE_SUPABASE_URL, env.FIGHT_CATALOG_SERVER_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  for (const [table, rows] of [['fighter', [...athletes.values()]], ['event', events], ['fight', fights], ['fight_event', updates]]) {
    for (let offset = 0; offset < rows.length; offset += 100) {
      const { error } = await client.from(table).upsert(rows.slice(offset, offset + 100), { defaultToNull: false });
      if (error) throw new Error(`Cannot import ${table} at row ${offset + 1}: ${error.message}`);
    }
  }
  console.log('Published the Olympic wrestling archive.');
}
console.log(`${events.length} brackets, ${fights.length} bouts, ${athletes.size} athlete profiles.`);

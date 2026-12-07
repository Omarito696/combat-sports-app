import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { loadEnv } from 'vite';
import { verifyEvent } from '../src/lib/verification.js';

const source = 'https://en.wikipedia.org/w/index.php?title=Wrestling_at_the_2024_Summer_Olympics_%E2%80%93_Men%27s_freestyle_57_kg&oldid=1346835950';
const official = 'https://cms.uww.org/event/paris-2024?section=results';
const discipline = 'Wrestling';
const organization = 'Olympics';
const weight_class = '57 kg';
const uuid = value => createHash('sha256').update(`paris-wrestling:${value}`).digest('hex')
  .replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, '$1-$2-8$3-a$4-$5');

const event = {
  id: uuid('medal-bouts:mens-freestyle-57kg'), name: 'Paris 2024 · Men’s Freestyle 57 kg Medal Bouts',
  discipline, organization, date: '2024-08-09', status: 'completed',
  location: 'Paris, France', venue: 'Grand Palais Éphémère',
  date_source_url: official, date_source_type: 'official',
  card_source_url: source, card_source_type: 'wikipedia', event_confidence: 'high',
};
const athletes = [
  ['Rei Higuchi', 'Japan', 'JP'], ['Spencer Lee', 'United States', 'US'],
  ['Gulomjon Abdullaev', 'Uzbekistan', 'UZ'], ['Bekzat Almaz Uulu', 'Kyrgyzstan', 'KG'],
  ['Aman Sehrawat', 'India', 'IN'], ['Darian Cruz', 'Puerto Rico', 'PR'],
].map(([name, nationality, country_code]) => ({
  id: uuid(`athlete:${name}`), name, nationality, country_code, discipline, organization, weight_class,
  weight_source_url: source, weight_source_type: 'wikipedia',
  wins: null, losses: null, draws: null, no_contests: null,
}));

const fights = [
  ['gold', 0, 1, 4, 2], ['bronze-a', 2, 3, 5, 1], ['bronze-b', 4, 5, 13, 5],
].map(([stage, a, b, pointsA, pointsB], index) => ({
  id: uuid(`match:${stage}`), event_id: event.id, discipline, weight_class,
  fighter_a_id: athletes[a].id, fighter_b_id: athletes[b].id,
  fighter_a_name: athletes[a].name, fighter_b_name: athletes[b].name,
  status: 'completed', winner_id: athletes[a].id, winner_name: athletes[a].name,
  is_main_event: stage === 'gold', order: index + 1, rounds: 2,
  method: 'Victory by points', fighter_a_score: String(pointsA), fighter_b_score: String(pointsB),
  result_source_url: source, result_source_type: 'wikipedia', result_confidence: 'high',
  card_source_url: source, card_source_type: 'wikipedia',
}));

const verification = verifyEvent(event, fights, athletes);
if (verification.verified_fight_count !== fights.length) {
  throw new Error(`Wrestling results failed catalog verification: ${JSON.stringify(verification.issues)}`);
}
if (process.argv.includes('--publish')) {
  const env = { ...loadEnv('development', process.cwd(), ''), ...process.env };
  if (!env.FIGHT_CATALOG_SERVER_KEY || !env.VITE_SUPABASE_URL) throw new Error('Catalog writer configuration is missing.');
  const client = createClient(env.VITE_SUPABASE_URL, env.FIGHT_CATALOG_SERVER_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const updates = fights.map(fight => ({
    id: uuid(`result:${fight.id}`), fight_id: fight.id, type: 'fight_end', fighter_name: fight.winner_name,
    description: `${fight.winner_name} wins on points, ${fight.fighter_a_score}–${fight.fighter_b_score}.`,
  }));
  for (const [table, rows] of [['fighter', athletes], ['event', [event]], ['fight', fights], ['fight_event', updates]]) {
    const { error } = await client.from(table).upsert(rows, { defaultToNull: false });
    if (error) throw new Error(`Cannot import ${table}: ${error.message}`);
  }
  console.log('Published the Paris 2024 men’s freestyle wrestling medal bouts.');
}
console.log(`${event.name}: ${verification.verified_fight_count} verified matches, ${athletes.length} athletes.`);

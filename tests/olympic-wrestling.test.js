import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DISPLAY_TIER, verifyHistoricalFight } from '../src/lib/verification.js';
import { olympicAppearances, worldsDivision } from '../src/lib/olympicWrestling.js';

test('the historical result keeps the bracket spelling while verifying linked athlete identities', () => {
  const match = {
    status: 'completed',
    fighter_a_id: 'athlete-a',
    fighter_b_id: 'athlete-b',
    fighter_a_name: 'Valeria Zholobova',
    fighter_b_name: 'Opponent',
    winner_id: 'athlete-a',
    winner_name: 'Valeria Zholobova',
    method: 'Victory by periods',
    result_source_url: 'https://en.wikipedia.org/wiki/Olympic_wrestling',
  };
  const athletes = [{ id: 'athlete-a', name: 'Valeria Koblova' }, { id: 'athlete-b', name: 'Opponent' }];
  assert.equal(verifyHistoricalFight(match, { status: 'completed' }, athletes).tier, DISPLAY_TIER.VERIFIED_HISTORICAL);
});

test('Olympic histories separate score formats, walkovers, styles, and final standings', () => {
  const events = [
    { id: 'paris', organization: 'Olympics', discipline: 'Wrestling', date: '2024-08-09',
      name: "Paris 2024 · Men's freestyle 57 kg" },
    { id: 'london', organization: 'Olympics', discipline: 'Wrestling', date: '2012-08-09',
      name: "London 2012 · Men's Greco-Roman 55 kg" },
  ];
  const bout = { status: 'completed', fighter_a_id: 'a', fighter_b_id: 'b', winner_id: 'a', fighter_b_name: 'Opponent' };
  const history = olympicAppearances('a', [
    { ...bout, event_id: 'paris', method: 'Victory by points', fighter_a_score: '4', fighter_b_score: '2',
      statistics: { wrestling: { score_format: 'total', team_a: 'JPN' } } },
    { ...bout, event_id: 'paris', method: 'Victory by walkover', fighter_a_score: '0', fighter_b_score: '0',
      statistics: { wrestling: { score_format: 'total' } } },
    { ...bout, event_id: 'london', method: 'Victory by fall', fighter_a_score: '1 / 2', fighter_b_score: '0 / 0',
      statistics: { wrestling: { score_format: 'periods' } } },
  ], events, { paris: { rows: [{ id: 'a', rank: 1, medal: 'Gold' }] } });
  assert.equal(history.games, 2);
  assert.equal(history.wins, 2);
  assert.deepEqual(history.medals, ['Gold']);
  assert.equal(history.appearances[0].team, 'JPN');
  assert.deepEqual(history.styles.map(({ scored, periodMatches, walkovers }) => [scored, periodMatches, walkovers]),
    [[1, 0, 1], [0, 1, 0]]);
  assert.equal(history.styles[0].pointsFor, 4);
  assert.equal(history.styles[1].falls, 1);
});

test('Olympic metadata covers 270 divisions with readable, non-duplicated standing rows', () => {
  const metadata = JSON.parse(readFileSync(new URL('../src/data/olympicWrestlingMetadata.json', import.meta.url)));
  assert.equal(Object.keys(metadata.standings).length, 270);
  for (const division of Object.values(metadata.standings)) {
    assert.match(division.source, /oldid=\d+/);
    assert.equal(new Set(division.rows.map(row => row.id)).size, division.rows.length);
    assert.ok(division.rows.some(row => row.medal === 'Gold'));
  }
  for (const data of Object.values(metadata.athletes)) {
    assert.match(data.qid, /^Q\d+$/);
    assert.ok(data.birth || data.height);
  }
});

test('additional wrestling snapshots separate announced matchups from recorded results', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  assert.deepEqual([...new Set(archive.map(event => event.organization))], ['UWW', 'NCAA', 'RAF', 'Asian Games', 'USA Wrestling', 'European Championships', 'Bill Farrell Memorial', 'Pan-American Championships']);
  for (const event of archive) {
    if (event.source) assert.match(event.source, /oldid=\d+/);
    else {
      assert.match(event.officialSource, /^https:\/\//);
      if (event.status === 'upcoming') assert.equal(event.bouts.length, 0);
      else assert.ok(event.bouts.length);
    }
    for (const [, left, right, a, b, winner, method] of event.bouts) {
      assert.notEqual(left.key, right.key);
      if (winner == null && event.status === 'upcoming') {
        assert.deepEqual([a, b, winner, method], [null, null, null, null]);
      } else {
        assert.ok(winner === 0 || winner === 1);
        assert.ok(method);
      }
    }
  }
});

test('World Championships standings track all editions without affecting Olympic records', () => {
  const standings = JSON.parse(readFileSync(new URL('../src/data/worldWrestlingStandings.json', import.meta.url)));
  assert.equal(Object.keys(standings).length, 132);
  for (const { rows, source } of Object.values(standings)) {
    assert.match(source, /oldid=\d+/);
    assert.ok(rows.some(row => row.medal === 'Gold'));
    assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  }
  const event = { organization: 'UWW', discipline: 'Wrestling', name: "2024 UWW Worlds · Women's freestyle 59 kg",
    location: 'Tirana, Albania' };
  assert.deepEqual(worldsDivision(event), { city: 'Tirana', year: '2024', style: "Women's freestyle", weight: '59 kg' });
});

test('the inaugural NCAA women’s 117 lb final uses the official runner-up', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  const event = archive.find(row => row.name === '2026 NCAA Women’s Wrestling Finals');
  assert.equal(event.bouts.length, 10);
  const [, winner, runnerUp, a, b] = event.bouts.find(row => row[7] === '117 lbs');
  assert.deepEqual([winner.name, runnerUp.name, a, b], ['Yu Sakamoto', 'Riley Rayome', 4, 3]);
});

test('Wrestling period checkpoints stay within the recorded bout totals', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  const bouts = archive.flatMap(event => event.bouts).filter(bout => bout[11]?.period_end_scores);
  assert.ok(bouts.length >= 26);
  for (const bout of bouts) {
    const [, , , totalA, totalB] = bout;
    let previous = [0, 0, 0];
    for (const [period, a, b] of bout[11].period_end_scores) {
      assert.ok(period > previous[0] && a >= previous[1] && b >= previous[2]);
      if (totalA != null) assert.ok(a <= totalA);
      if (totalB != null) assert.ok(b <= totalB);
      previous = [period, a, b];
    }
  }
});

test('U23 Worlds retains full medal rounds and sources additional bouts', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  const divisions = archive.filter(event => event.title.startsWith('U23 Worlds'));
  assert.equal(divisions.length, 30);
  for (const { bouts } of divisions) {
    assert.equal(bouts.filter(bout => bout[0] === 'Gold medal match').length, 1);
    assert.equal(bouts.filter(bout => bout[0] === 'Bronze medal match').length, 2);
    assert.equal(bouts.filter(bout => bout[0] === 'Semifinal').length, 2);
    for (const bout of bouts) {
      const { classification_points: [a, b], source } = bout[11];
      assert.notEqual(a, b);
      assert.equal(bout[5], Number(b > a));
      assert.match(source, /#page=\d+$/);
      if (!['Gold medal match', 'Bronze medal match', 'Semifinal'].includes(bout[0])) {
        assert.match(bout[11].report_source, /^https:\/\/(www\.themat\.com|wrestling\.ca|awf\.az|www\.fflutte\.com|www\.ringen\.de|olympic\.kz|www\.nt\.am|[a-z0-9.]+\.wrestrus\.ru|dagpravda\.ru)\//);
      }
    }
  }
});

test('Astana gold finals agree with the official classification points and durations', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  const astana = archive.filter(event => event.name?.startsWith('2026 UWW Worlds · '));
  assert.equal(astana.length, 30);
  for (const event of astana) {
    const [final] = event.bouts.filter(bout => bout[0] === 'Gold medal match');
    const [a, b] = final[11].classification_points;
    assert.equal(final[5], Number(b > a));
    assert.match(final[8], /^[0-6]:[0-5]\d$/);
    assert.match(final[11].source, /results_10_astana\.pdf#page=\d+$/);
    if (final[11].result_code === 'VSU') assert.equal(final[6], 'Victory by technical superiority');
  }
});

test('all Astana semifinals and bronze bouts have official scoring details', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  for (const stage of ['Semifinal', 'Bronze medal match']) {
    const bouts = archive.filter(event => event.name?.startsWith('2026 UWW Worlds · '))
      .flatMap(event => event.bouts).filter(bout => bout[0] === stage);
    assert.equal(bouts.length, 60);
    for (const bout of bouts) {
      const { classification_points: [a, b], result_code: code, source } = bout[11];
      assert.equal(bout[5], Number(b > a));
      assert.match(bout[8], /^(?:[0-5]:[0-5]\d|6:00)$/);
      assert.match(code, /^V[A-Z0-9]+$/);
      assert.match(source, /results_10_astana\.pdf#page=\d+$/);
    }
  }
});

test('every Astana bout has a sourced classification and preserves unknown duration', () => {
  const archive = JSON.parse(readFileSync(new URL('../scripts/data/additional-wrestling.json', import.meta.url)));
  const bouts = archive.filter(event => event.name?.startsWith('2026 UWW Worlds · ')).flatMap(event => event.bouts);
  assert.equal(bouts.length, 877);
  let missingDuration = 0;
  for (const bout of bouts) {
    const { classification_points: [a, b], source } = bout[11];
    assert.notEqual(a, b);
    assert.equal(bout[5], Number(b > a));
    assert.match(source, /results_10_astana\.pdf#page=\d+$/);
    if (bout[8] == null) missingDuration++;
    else assert.match(bout[8], /^(?:[0-5]:[0-5]\d|6:00)$/);
  }
  assert.ok(missingDuration > 0);
});

import { normalizeJudoTextSnapshot } from '../server/judo-text-feed.js';
import { readFileSync } from 'node:fs';
import { createWrestlingReplay } from '../server/wrestling-live-replay.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { createWrestlingLiveRelay } from '../server/wrestling-live-relay.js';

test('sample wrestling feed reaches the ticker and handles clocks, outages, and corrected results', async t => {
  const id = '10000000-0000-4000-8000-100000000001';
  const observed = 10_000;
  let now = observed + 2000;
  let upstreamDown = false;
  const bout = { id, phase: 'wrestling', running: true, period: 2, updatedAt: new Date(observed).toISOString(),
    clockRemaining: 48, points: { a: 4, b: 2 }, cautions: { a: 0, b: 1 },
    actions: [{ period: 2, side: 'a', label: 'Takedown', points: 2, clockRemaining: 48 }],
    internal: 'private test value' };
  const { server, refresh } = createWrestlingLiveRelay({ now: () => now, pollMs: 60_000,
    load: async () => {
      if (upstreamDown) throw new Error('Test outage');
      return { bouts: [bout] };
    },
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const vite = await createServer({
    configFile: false, esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  t.after(() => vite.close());
  const { WrestlingLivePanel, WrestlingPostBoutTicker, fetchWrestlingLive } = await vite.ssrLoadModule('/src/components/shared/WrestlingLiveTicker.jsx');
  const read = fight => fetchWrestlingLive(fight, undefined,
    (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options));
  const panel = state => renderToStaticMarkup(createElement(WrestlingLivePanel, { state, names: ['Red', 'Blue'] }));
  bout.judoScore = { a: { ippon: 0, wazaAri: 1, yuko: 0, shido: 0 }, b: { shido: 2 } };
  bout.goldenScore = true;
  await refresh();
  const live = await read(id);
  assert.match(panel(live), /0:46/);
  assert.equal(live.judoScore.a.wazaAri, 1);
  assert.equal(live.judoScore.b.shido, 2);
  assert.equal(live.judoScore.b.ippon, null);
  assert.equal(live.goldenScore, true);
  assert.match(panel(live), /Red · Takedown · \+2/);
  assert.doesNotMatch(JSON.stringify(live), /private test value/);
  assert.equal(await read('wrong-bout'), null);

  assert.match(panel(live), /Golden Score/);
  assert.match(panel(live), /Waza-ari/);
  const scored = bout.actions;
  bout.actions = [
    { side: 'a', kind: 'throw_attempt', label: 'Uchi-mata', clockRemaining: 48, points: 7 },
    { side: 'b', kind: 'submission_attempt', label: 'Juji-gatame', clockRemaining: 44 },
    { side: 'a', kind: 'osaekomi_attempt', label: 'Kesa-gatame', clockRemaining: 40, points: 8 },
    { side: 'a', kind: 'osaekomi_start', clockRemaining: 35 },
    { side: 'a', kind: 'toketa', clockRemaining: 32, holdDuration: 3, points: 9 },
    { side: 'b', kind: 'throw_scored', label: 'O-uchi-gari', clockRemaining: 21 },
    { side: 'b', kind: 'osaekomi_scored', label: 'Kesa-gatame', clockRemaining: 11, holdDuration: 10 },
    { side: 'a', kind: 'submission_finished', label: 'Juji-gatame', clockRemaining: 5 },
  ];
  await refresh();
  const attempts = await read(id);
  assert.equal(attempts.actions[0].points, null);
  assert.match(panel(attempts), /Red · Throw attempt · Uchi-mata/);
  assert.match(panel(attempts), /Blue · Submission attempt · Juji-gatame/);
  assert.match(panel(attempts), /Red · Osae-komi attempt · Kesa-gatame/);
  assert.match(panel(attempts), /Red · Osae-komi called/);
  assert.match(panel(attempts), /Red · Toketa \(hold ended\) · 3s hold/);
  assert.match(panel(attempts), /Blue · Scoring throw · O-uchi-gari.*Blue · Scoring hold · Kesa-gatame · 10s hold.*Red · Submission finish · Juji-gatame/);
  assert.doesNotMatch(panel(attempts), /\+[789]/);
  bout.actions.push(...Array.from({ length: 24 }, (_, index) => ({
    side: 'a', kind: 'throw_attempt', label: 'Uchi-mata', clockRemaining: 4 - Math.floor(index / 6),
  })));
  await refresh();
  const fullSequence = (await read(id)).actions;
  assert.equal(fullSequence.length, 32);
  assert.deepEqual(fullSequence.slice(0, 8), attempts.actions);
  bout.actions = scored;
  delete bout.judoScore;
  delete bout.goldenScore;

  bout.running = false;
  bout.phase = 'break';
  await refresh();
  assert.match(panel(await read(id)), /Period break.*0:48/);
  now += 31_000;
  assert.match(panel(await read(id)), /feed disconnected/);

  upstreamDown = true;
  await refresh();
  assert.doesNotMatch(panel(await read(id)), /Time remaining/);
  upstreamDown = false;
  bout.phase = 'finished';
  bout.result = { winner: 'a', method: 'Decision', official: false };
  await refresh();
  assert.match(panel(await read(id)), /Provisional result · Red wins/);
  bout.result = { winner: 'b', method: 'Decision', official: true };
  await refresh();
  const final = panel(await read(id));
  assert.match(final, /Official result · Blue wins/);
  assert.doesNotMatch(final, /Time remaining/);
  bout.phase = 'wrestling';
  bout.updatedAt = new Date(observed - 1000).toISOString();
  await refresh();
  assert.match(panel(await read(id)), /Official result · Blue wins/);

  const recorded = renderToStaticMarkup(createElement(WrestlingPostBoutTicker, {
    names: ['Red', 'Blue'], details: { scorecard_actions: [[1, 'Stalling warning', 'Period 2']],
      reported_actions: [[0, 'Takedown', 'Period 1']], source: 'https://example.org/results' },
  }));
  assert.match(recorded, /Period 2 · Blue · Stalling warning/);
  assert.match(recorded, /Red · Takedown · Period 1/);
  assert.match(recorded, /https:\/\/example.org\/results/);

});

test('replay advances through scheduled observations, an outage and final scoring', async t => {
  let now = Date.UTC(2026, 0, 1);
  const start = now;
  const frames = JSON.parse(readFileSync(new URL('./fixtures/wrestling-live-replay.json', import.meta.url)));
  const { server, refresh } = createWrestlingLiveRelay({
    load: createWrestlingReplay(frames, () => now), now: () => now, pollMs: 60_000,
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const id = frames[0].bouts[0].id;
  const read = async atMs => {
    now = start + atMs;
    await refresh();
    return fetch(`http://127.0.0.1:${server.address().port}/api/wrestling-live?fight=${id}`).then(res => res.json());
  };
  assert.equal((await read(0)).phase, 'waiting');
  assert.equal((await read(6000)).clockRemaining, 148);
  assert.equal((await read(8000)).clockRemaining, null);
  assert.equal((await read(12000)).actions[1].label, 'Penalty point');
  assert.equal((await read(16000)).result.official, true);
});

test('judo text snapshots separate sourced announcements from unsupported text', () => {
  const source = 'https://example.test/judo-live/contest-42';
  const snapshot = { bouts: [{
    id: '10000000-0000-4000-8000-100000000001', phase: 'wrestling',
    source, judoka: ['White', 'Blue'], updatedAt: '2026-12-18T10:00:00Z',
    updates: [
      { sequence: 3, source, judoka: 'Blue', text: 'Scoring hold: Kesa-gatame' },
      { sequence: 1, source, judoka: 'White', text: 'Throw attempt: Uchi-mata' },
      { sequence: 2, source, judoka: 'Blue', text: 'Maybe it was Ippon' },
      { sequence: 4, source: 'https://example.test/judo-live-copy/a', judoka: 'Blue', text: 'Ippon' },
      { sequence: 5, source, judoka: 'Someone else', text: 'Ippon' },
    ],
  }] };
  const trusted = ['https://example.test/judo-live'];
  const [{ actions, judoScore }] = normalizeJudoTextSnapshot(snapshot, trusted).bouts;
  assert.deepEqual(actions.map(({ side, kind, label, source }) => ({ side, kind, label, source })), [
    { side: 'a', kind: 'throw_attempt', label: 'Uchi-mata', source },
    { side: 'b', kind: 'osaekomi_scored', label: 'Kesa-gatame', source },
  ]);
  assert.deepEqual(judoScore, {});
  snapshot.bouts[0].phase = 'finished';
  assert.deepEqual(normalizeJudoTextSnapshot(snapshot, trusted).bouts, []);
});

test('judo commentary travels through the same replay and HTTP relay as wrestling', async t => {
  const start = Date.UTC(2026, 0, 1);
  let now = start;
  const source = 'https://example.test/judo-contests/42';
  const id = '10000000-0000-4000-8000-100000000042';
  const bout = { id, source, judoka: ['Akari Omori', 'Inbal Shemesh'] };
  const updates = [
    { sequence: 2, source, judoka: 'Inbal Shemesh', text: 'Osae-komi attempt: Kesa-gatame' },
    { sequence: 1, source, judoka: 'Akari Omori', text: 'Throw attempt: Ashi-guruma' },
    { sequence: 3, source, judoka: 'Akari Omori', text: 'Scoring throw: Ashi-guruma' },
  ];
  const replay = createWrestlingReplay([
    { atMs: 0, bouts: [{ ...bout, phase: 'waiting' }] },
    { atMs: 1000, bouts: [{ ...bout, phase: 'wrestling', updates }] },
    { atMs: 2000, bouts: null },
    { atMs: 3000, bouts: [{ ...bout, phase: 'finished', updates,
      result: { source, official: true, winner: 'a', method: 'Ippon' } }] },
  ], () => now);
  const { server, refresh } = createWrestlingLiveRelay({
    load: async () => normalizeJudoTextSnapshot(await replay(), ['https://example.test/judo-contests']),
    now: () => now, pollMs: 60_000,
  });
  t.after(() => { server.closeAllConnections(); server.close(); });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const read = async offset => {
    now = start + offset;
    await refresh();
    return fetch(`http://127.0.0.1:${server.address().port}/api/wrestling-live?fight=${id}`).then(res => res.json());
  };
  assert.equal((await read(0)).phase, 'waiting');
  const live = await read(1000);
  assert.deepEqual(live.actions.map(({ side, kind, label }) => [side, kind, label]), [
    ['a', 'throw_attempt', 'Ashi-guruma'],
    ['b', 'osaekomi_attempt', 'Kesa-gatame'],
    ['a', 'throw_scored', 'Ashi-guruma'],
  ]);
  assert.deepEqual((await read(2000)).actions, []);
  assert.equal((await read(3000)).result.official, true);
});

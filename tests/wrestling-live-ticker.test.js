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
  const live = await read(id);
  assert.match(panel(live), /0:46/);
  assert.match(panel(live), /Red · Takedown · \+2/);
  assert.doesNotMatch(JSON.stringify(live), /private test value/);
  assert.equal(await read('wrong-bout'), null);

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

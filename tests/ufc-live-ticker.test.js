import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { subscribeToUfcCard } from '../server/ufc-live.js';
import { createUfcLiveRelay } from '../server/ufc-live-relay.js';
import { idFor } from '../server/ufcalendar-id.js';

test('a sample provider stream reaches the fight ticker through the HTTP relay', async t => {
  const slug = 'ufc-sample-card';
  const event = { slug, status: 'live' };
  const sockets = [];
  const retries = [];
  const now = 15_000;
  class SampleSocket extends EventTarget {
    send() {}
    close() { this.dispatchEvent(new Event('close')); }
    frame(type, data) {
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type, data }) }));
    }
  }
  const vite = await createServer({
    configFile: false,
    esbuild: { jsx: 'automatic' },
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, hmr: false, watch: null },
  });
  t.after(() => vite.close());
  const { UfcLivePanel, fetchUfcLiveState } = await vite.ssrLoadModule('/src/components/shared/UfcLiveTicker.jsx');
  const relay = createUfcLiveRelay({
    slug, now: () => now,
    subscribe: onState => subscribeToUfcCard({
      key: 'sample-server-key', slug, onState,
      openSocket: () => {
        const socket = new SampleSocket();
        sockets.push(socket);
        return socket;
      },
      retry: callback => retries.push(callback),
      cancelRetry: () => {},
    }),
  });
  t.after(() => { relay.closeAllConnections(); relay.close(); });
  relay.listen(0, '127.0.0.1');
  await once(relay, 'listening');
  const request = (path, options) => fetch(`http://127.0.0.1:${relay.address().port}${path}`, options);
  const read = id => fetchUfcLiveState(slug, idFor('fight', id), undefined, request);
  const panel = state => renderToStaticMarkup(createElement(UfcLivePanel, { state, names: ['Red', 'Blue'] }));
  const current = {
    fight_id: 42, phase: 'round', round: 2, clock_sec: 67, clock_observed_at: 10_000,
    stats: { a: { sig_strikes_landed: 20, internal_field: 'private' }, b: { sig_strikes_landed: 18 } },
    timeline: [{ clock: '1:02', side: 'b', type: 'takedown' }],
  };
  sockets[0].frame('snapshot', { event, current });
  const live = await read(42);
  assert.match(panel(live), /Round 2/);
  assert.match(panel(live), /1:12/);
  assert.match(panel(live), /Blue · takedown/);
  assert.doesNotMatch(JSON.stringify(live), /internal_field|sample-server-key/);
  assert.equal(panel(await read(43)), '');

  sockets[0].close();
  const disconnected = panel(await read(42));
  assert.match(disconnected, /Reconnecting/);
  assert.doesNotMatch(disconnected, /Elapsed round time/);

  retries[0]();
  sockets[1].frame('snapshot', { event, current });
  assert.match(panel(await read(42)), /Elapsed round time/);
  sockets[1].frame('fight.final', { event, last: { fight_id: 42, winner: 'b', method: 'Decision', round: 3 } });
  const final = panel(await read(42));
  assert.match(final, /Blue wins · Decision · Round 3/);
  assert.doesNotMatch(final, /Elapsed round time/);
});

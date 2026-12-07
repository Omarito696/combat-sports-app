import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { elapsedRoundSeconds, subscribeToUfcCard } from './ufc-live.js';
import { idFor } from './ufcalendar-id.js';

const metrics = ['sig_strikes_landed', 'takedowns_landed', 'knockdowns', 'control_time_sec'];
const statsFor = stats => Object.fromEntries(metrics.filter(key => Number.isFinite(stats?.[key]))
  .map(key => [key, stats[key]]));
const matchesFight = (entry, id) => entry?.fight_id != null && idFor('fight', entry.fight_id) === id;

export function createUfcLiveRelay({ slug, subscribe, now = Date.now }) {
  let state;
  let observedAt;
  const results = new Map();
  const server = createServer((request, response) => {
    const url = URL.parse(request.url, 'http://localhost');
    if (request.method !== 'GET' || url?.pathname !== '/api/ufc-live' || url.searchParams.get('event') !== slug) {
      response.writeHead(404).end();
      return;
    }
    const id = url.searchParams.get('fight');
    const updatedAt = now();
    const connected = Boolean(state?.connected && (state.complete || updatedAt - observedAt < 60_000));
    const current = connected && matchesFight(state.current, id) ? state.current : null;
    const final = results.get(id);
    response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({
      connected,
      current: current && {
        round: current.round, phase: current.phase, elapsed: elapsedRoundSeconds(current, updatedAt),
        stats: { a: statsFor(current.stats?.a), b: statsFor(current.stats?.b) },
        timeline: Array.isArray(current.timeline) ? current.timeline.slice(-12).map(({ type, round, clock, side }) =>
          ({ type, round, clock, side })) : [],
      },
      final: final && { winner: final.winner, method: final.method, round: final.round, time: final.time },
    }));
  });
  const stop = subscribe(value => {
    state = value;
    observedAt = now();
    if (state.last?.fight_id != null) results.set(idFor('fight', state.last.fight_id), state.last);
  });
  server.once('close', stop);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const slug = process.env.UFC_LIVE_EVENT_SLUG;
  const key = process.env.UFCALENDAR_API_KEY;
  const relay = createUfcLiveRelay({ slug, subscribe: onState => subscribeToUfcCard({ key, slug, onState }) });
  relay.listen(3002, '127.0.0.1');
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => relay.close());
}

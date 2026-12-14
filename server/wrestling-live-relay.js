import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { normalizeJudoTextSnapshot } from './judo-text-feed.js';
import { loadWrestlingReplay } from './wrestling-live-replay.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const phases = new Set(['waiting', 'wrestling', 'break', 'finished']);
const nonnegative = value => Number.isInteger(value) && value >= 0 ? value : null;
const side = value => ['a', 'b'].includes(value) ? value : null;
const judoHoldKinds = new Set(['osaekomi_attempt', 'osaekomi_start', 'toketa', 'osaekomi_scored']);
const unscoredJudoKinds = new Set(['throw_attempt', 'submission_attempt', 'osaekomi_attempt', 'osaekomi_start', 'toketa']);
const scoredJudoKinds = new Set(['throw_scored', 'submission_finished', 'osaekomi_scored']);
const label = value => typeof value === 'string' ? value.slice(0, 140) : null;

export function createWrestlingLiveRelay({ load, now = Date.now, pollMs = 2000 }) {
  let bouts = new Map();
  let connected = false;
  let loading = false;
  let lastSuccess = 0;
  async function refresh() {
    if (loading) return;
    loading = true;
    try {
      const snapshot = await load();
      if (!Array.isArray(snapshot?.bouts)) throw new Error('Invalid wrestling feed snapshot.');
      const latest = new Map();
      for (const bout of snapshot.bouts) {
        if (!uuid.test(bout?.id ?? '') || !phases.has(bout.phase)) continue;
        const timestamp = Date.parse(bout.updatedAt);
        if (!Number.isFinite(timestamp) || timestamp - now() >= 5000) continue;
        const previous = latest.get(bout.id) ?? bouts.get(bout.id);
        // Late responses must never roll back a known score or reopen an official result.
        const outdated = previous && (timestamp < Date.parse(previous.updatedAt) ||
          (previous.result?.official === true && (bout.phase !== 'finished' || bout.result?.official !== true)));
        latest.set(bout.id, outdated ? previous : structuredClone(bout));
      }
      bouts = latest;
      lastSuccess = now();
      connected = true;
    } catch {
      connected = false;
    } finally {
      loading = false;
    }
  }

  const server = createServer((req, res) => {
    const request = URL.parse(req.url, 'http://localhost');
    const id = request?.searchParams.get('fight');
    const bout = uuid.test(id ?? '') ? bouts.get(id) : undefined;
    if (req.method !== 'GET' || request?.pathname !== '/api/wrestling-live' || !bout) {
      res.writeHead(404).end();
      return;
    }
    const currentTime = now();
    const observed = Date.parse(bout.updatedAt);
    const active = connected && currentTime - lastSuccess < 15_000 && Number.isFinite(observed)
      && currentTime - observed < 30_000 && observed - currentTime < 5000;
    const seconds = nonnegative(bout.clockRemaining);
    const offset = bout.phase === 'wrestling' && bout.running === true
      ? Math.max(0, Math.floor((currentTime - observed) / 1000)) : 0;
    const final = bout.phase === 'finished';
    const points = active || final ? { a: nonnegative(bout.points?.a), b: nonnegative(bout.points?.b) } : null;
    const cautions = active || final ? { a: nonnegative(bout.cautions?.a), b: nonnegative(bout.cautions?.b) } : null;
    const judoScore = (active || final) && bout.judoScore ? Object.fromEntries(
      ['a', 'b'].map(corner => [corner, Object.fromEntries(
        ['ippon', 'wazaAri', 'yuko', 'shido'].map(field => [field, nonnegative(bout.judoScore[corner]?.[field])]),
      )]),
    ) : null;
    const actions = Array.isArray(bout.actions) && (active || final)
      ? judoScore ? bout.actions : bout.actions.slice(-20)
      : [];
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({
      connected: active,
      phase: bout.phase,
      period: active || final ? nonnegative(bout.period) : null,
      clockRemaining: active && !final && seconds != null ? Math.max(0, seconds - offset) : null,
      points,
      cautions,
      ...(judoScore && { judoScore, goldenScore: bout.goldenScore === true }),
      actions: actions.map(action => {
        const kind = judoScore && (unscoredJudoKinds.has(action?.kind) || scoredJudoKinds.has(action?.kind))
          ? action.kind : null;
        const holdDuration = judoHoldKinds.has(kind) ? nonnegative(action.holdDuration) : null;
        return {
          period: nonnegative(action?.period), side: side(action?.side), label: label(action?.label),
          clockRemaining: nonnegative(action?.clockRemaining), points: kind ? null : nonnegative(action?.points),
          ...(judoScore && /^https:\/\//.test(action?.source ?? '') && { source: action.source }),
          ...(kind && { kind }),
          ...(holdDuration != null && { holdDuration }),
        };
      }),
      result: final ? { winner: side(bout.result?.winner), method: label(bout.result?.method),
        official: bout.result?.official === true } : null,
    }));
  });
  let timer;
  server.once('listening', () => {
    void refresh();
    timer = setInterval(refresh, pollMs);
    timer.unref();
  });
  server.once('close', () => clearInterval(timer));
  return { server, refresh };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const textUrl = process.env.JUDO_TEXT_FEED_URL;
  const url = URL.parse(textUrl ?? process.env.WRESTLING_LIVE_FEED_URL ?? '');
  const trustedSources = process.env.JUDO_TEXT_SOURCE_PREFIXES?.split(',').map(value => value.trim()).filter(Boolean);
  if (textUrl && !trustedSources?.length) throw new Error('Set JUDO_TEXT_SOURCE_PREFIXES to the approved publishers or account paths.');
  const replayPath = process.argv.find(arg => arg.startsWith('--replay='))?.slice('--replay='.length);
  if (replayPath && (process.env.NODE_ENV === 'production' || url)) {
    throw new Error('Wrestling replay is for local testing and cannot use an upstream feed.');
  }
  if (!replayPath && url?.protocol !== 'https:') throw new Error('Set WRESTLING_LIVE_FEED_URL to an authorized HTTPS source adapter.');
  const token = textUrl ? process.env.JUDO_TEXT_FEED_TOKEN : process.env.WRESTLING_LIVE_FEED_TOKEN;
  const { server } = createWrestlingLiveRelay({
    load: replayPath ? loadWrestlingReplay(replayPath) : async () => {
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        signal: AbortSignal.timeout(3000),
        redirect: 'error',
      });
      if (!res.ok) throw new Error('Wrestling feed unavailable.');
      const payload = await res.json();
      return textUrl ? normalizeJudoTextSnapshot(payload, trustedSources) : payload;
    },
  });
  server.listen(3003, '127.0.0.1');
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close());
}

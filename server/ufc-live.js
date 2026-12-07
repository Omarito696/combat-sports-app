const frameTypes = new Set(['snapshot', 'update', 'fight.final', 'event.completed']);

export function elapsedRoundSeconds(current, now = Date.now(), connected = true) {
  if (!Number.isFinite(current?.clock_sec)) return null;
  const observed = typeof current.clock_observed_at === 'number'
    ? current.clock_observed_at : Date.parse(current.clock_observed_at);
  const sinceObserved = connected && current.phase === 'round' && Number.isFinite(observed)
    ? Math.max(0, Math.floor((now - observed) / 1000)) : 0;
  return Math.max(0, Math.min(300, current.clock_sec + sinceObserved));
}

export function applyLiveFrame(previous, frame, slug) {
  if (!frameTypes.has(frame?.type)) return previous;
  const data = frame.data ?? frame;
  if (data.event?.slug !== slug) return previous;
  const last = Object.hasOwn(data, 'last') ? data.last : previous.last;
  const current = Object.hasOwn(data, 'current') ? data.current : previous.current;
  const complete = frame.type === 'event.completed' || data.event.status === 'completed';
  const finishedCurrent = frame.type === 'fight.final' && last
    && (current?.fight_id == null || current.fight_id === last.fight_id);
  return { connected: true, current: complete || finishedCurrent ? null : current, last, complete };
}

export function subscribeToUfcCard({
  key, slug, onState, openSocket = url => new WebSocket(url),
  retry = setTimeout, cancelRetry = clearTimeout,
}) {
  if (!key || !/^ufc-[a-z0-9-]+$/.test(slug)) throw new Error('A server API key and UFC card slug are required.');
  const url = new URL('wss://live.ufcalendar.com/v1');
  url.searchParams.set('key', key);
  let state = { connected: false, current: null, last: null, complete: false };
  let socket;
  let timer;
  let attempt = 0;
  let stopped = false;

  function connect() {
    if (stopped) return;
    const connection = openSocket(url);
    socket = connection;
    connection.addEventListener('open', () => {
      if (!stopped && socket === connection) connection.send(JSON.stringify({ action: 'subscribe', event: slug }));
    });
    connection.addEventListener('message', event => {
      if (stopped || socket !== connection) return;
      let frame;
      try { frame = JSON.parse(event.data); } catch { return; }
      const next = applyLiveFrame(state, frame, slug);
      if (next === state) return;
      state = next;
      attempt = 0;
      onState(state);
      if (state.complete) connection.close();
    });
    connection.addEventListener('error', () => connection.close());
    connection.addEventListener('close', () => {
      if (stopped || state.complete || socket !== connection) return;
      socket = null;
      state = { ...state, connected: false, current: null };
      onState(state);
      timer = retry(connect, Math.min(30_000, 1000 * 2 ** attempt++));
    });
  }

  connect();
  return () => {
    stopped = true;
    cancelRetry(timer);
    socket?.close();
  };
}

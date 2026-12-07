import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

const metrics = [
  ['Significant strikes', 'sig_strikes_landed'],
  ['Takedowns', 'takedowns_landed'],
  ['Knockdowns', 'knockdowns'],
  ['Control time', 'control_time_sec'],
];
const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export async function fetchUfcLiveState(event, fight, signal, request = fetch) {
  const response = await request(`/api/ufc-live?${new URLSearchParams({ event, fight })}`, { signal });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return null;
  return response.json();
}

export function UfcLivePanel({ state, names, secondsSincePoll = 0 }) {
  if (!state) return null;
  const { current, final, connected } = state;
  const fighter = side => ({ a: names[0], b: names[1] })[side];
  if (final && !current) {
    return <p role="status" className="mb-3 rounded-lg border p-3">
      {fighter(final.winner) ? `${fighter(final.winner)} wins` : 'Result'}
      {final.method && ` · ${final.method}`}
      {final.round != null && ` · Round ${final.round}`}
      {final.time && ` · ${final.time}`}
    </p>;
  }
  if (!connected) return <p role="status" className="mb-3 text-sm text-muted-foreground">Reconnecting to live updates.</p>;
  if (!current) return null;

  const elapsed = current.elapsed == null ? null
    : Math.min(300, current.elapsed + (current.phase === 'round' ? secondsSincePoll : 0));
  return (
    <div className="mb-3 space-y-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold">Round {current.round ?? '—'}</span>
        {elapsed !== null && <span className="tabular-nums" aria-label="Elapsed round time">{clock(elapsed)}</span>}
        <span className="text-xs text-muted-foreground">Unofficial live stats</span>
      </div>
      <table className="w-full text-sm">
        <thead><tr><th scope="col">Statistic</th>{names.map((name, index) => <th scope="col" key={index}>{name}</th>)}</tr></thead>
        <tbody>{metrics.map(([label, field]) => {
          const values = [current.stats.a[field], current.stats.b[field]];
          return values.some(value => value != null) && <tr key={field}>
            <th scope="row">{label}</th>
            {values.map((value, index) => <td key={index} className="text-center tabular-nums">
              {value == null ? '—' : field === 'control_time_sec' ? clock(value) : value}
            </td>)}
          </tr>;
        })}</tbody>
      </table>
      {current.timeline.length > 0 && <ol aria-label="In-round actions" className="space-y-1 text-sm">
        {current.timeline.map((action, index) => <li key={index}>
          {[action.clock, fighter(action.side), action.type?.replaceAll('_', ' ')].filter(Boolean).join(' · ')}
        </li>)}
      </ol>}
    </div>
  );
}

export default function UfcLiveTicker({ event, fight, names }) {
  const [now, setNow] = useState(Date.now);
  const query = useQuery({
    queryKey: ['ufc-live', event, fight],
    queryFn: ({ signal }) => fetchUfcLiveState(event, fight, signal),
    refetchInterval: query => query.state.data?.final ? false : 2000,
    retry: false,
  });
  const running = query.data?.current?.phase === 'round';
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);
  const secondsSincePoll = Math.max(0, Math.floor((now - query.dataUpdatedAt) / 1000));
  const state = query.isError || (running && secondsSincePoll >= 8)
    ? { ...query.data, connected: false, current: null }
    : query.data;
  if (!state || (state.connected && !state.current && !state.final)) {
    return <p className="mb-3 text-sm text-muted-foreground">Waiting for updates for this bout.</p>;
  }
  return <UfcLivePanel state={state} names={names} secondsSincePoll={secondsSincePoll} />;
}

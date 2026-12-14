import { useQuery } from '@tanstack/react-query';

const judoFields = [['Ippon', 'ippon'], ['Waza-ari', 'wazaAri'], ['Yuko', 'yuko'], ['Shido', 'shido']];
const actionLabels = {
  throw_attempt: 'Throw attempt',
  throw_scored: 'Scoring throw',
  submission_finished: 'Submission finish',
  osaekomi_scored: 'Scoring hold',
  submission_attempt: 'Submission attempt',
  osaekomi_attempt: 'Osae-komi attempt',
  osaekomi_start: 'Osae-komi called',
  toketa: 'Toketa (hold ended)',
};

const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export async function fetchWrestlingLive(fight, signal, request = fetch) {
  const response = await request(`/api/wrestling-live?${new URLSearchParams({ fight })}`, { signal });
  if (!response.ok || !response.headers.get('Content-Type')?.includes('application/json')) return null;
  return response.json();
}

export function WrestlingLivePanel({ state, names, discipline = 'wrestling' }) {
  if (!state) return <p className="text-sm text-muted-foreground">Waiting for live {discipline} updates.</p>;
  const { connected, result, points, cautions, period, clockRemaining, judoScore, goldenScore, actions = [] } = state;
  const name = value => ({ a: names[0], b: names[1] })[value];
  if (!connected && !result) return <p role="status" className="text-sm text-muted-foreground">Live {discipline} feed disconnected.</p>;
  if (state.phase === 'waiting') return <p className="text-sm text-muted-foreground">Waiting for this match to start.</p>;
  return <section className="space-y-2 rounded-lg border p-3" aria-label={judoScore ? 'Live judo scoring' : 'Live wrestling scoring'}>
    {result ? <p role="status">
      {result.official ? 'Official result' : 'Provisional result'}
      {name(result.winner) && ` · ${name(result.winner)} wins`}
      {result.method && ` · ${result.method}`}
    </p> : <p>
      {goldenScore ? 'Golden Score' : state.phase === 'break' ? 'Period break' : period != null ? `Period ${period}` : 'Live scoring'}
      {clockRemaining != null && <span className="ml-3 tabular-nums" aria-label="Time remaining">{clock(clockRemaining)}</span>}
    </p>}
    {judoScore && <table className="w-full text-left text-sm">
      <thead><tr><th scope="col">Judoka</th>{judoFields.map(([title]) =>
        <th scope="col" key={title}>{title}</th>)}</tr></thead>
      <tbody>{['a', 'b'].map(corner => <tr key={corner} className="border-t">
        <th scope="row" className="py-1">{name(corner)}</th>
        {judoFields.map(([, key]) => <td key={key}>{judoScore[corner]?.[key] ?? '—'}</td>)}
      </tr>)}</tbody>
    </table>}
    {!judoScore && points && <table className="w-full text-left text-sm">
      <thead><tr><th scope="col">Wrestler</th><th scope="col">Points</th><th scope="col">Cautions</th></tr></thead>
      <tbody>{['a', 'b'].map(corner => <tr key={corner} className="border-t">
        <th scope="row" className="py-1">{name(corner)}</th>
        <td>{points[corner] ?? '—'}</td><td>{cautions?.[corner] ?? '—'}</td>
      </tr>)}</tbody>
    </table>}
    {actions.length > 0 && <ol aria-label={judoScore ? 'Recorded actions' : 'Scoring actions'} className="space-y-1 text-sm">
      {actions.map((action, index) => <li key={index}>
        {[action.period != null ? `P${action.period}` : null,
          action.clockRemaining != null ? clock(action.clockRemaining) : null, name(action.side), actionLabels[action.kind], action.label,
          action.holdDuration != null ? `${action.holdDuration}s hold` : null,
          action.points != null ? `+${action.points}` : null].filter(Boolean).join(' · ')}
        {action.source && <a className="ml-2 text-primary underline" target="_blank" rel="noreferrer"
          href={action.source}>Source</a>}
      </li>)}
    </ol>}
  </section>;
}

export function WrestlingPostBoutTicker({ details, names }) {
  if (!details?.reported_actions?.length && !details?.scorecard_actions?.length) return null;
  return <section className="space-y-2 rounded-lg border p-3 mb-3" aria-label="Recorded wrestling scoring">
        {details.reported_actions?.length > 0 && <>
          <h3 className="text-sm font-semibold">Selected scoring actions</h3>
          <ol className="space-y-1 text-sm">
            {details.reported_actions.map(([side, action, context], index) => (
              <li key={index}>{names[side]} · {action}{context && ` · ${context}`}</li>
            ))}
          </ol>
        </>}
        {details.scorecard_actions?.length > 0 && <>
          <h3 className="text-sm font-semibold">Scoring sequence from the match sheet</h3>
          <ol className="space-y-1 text-sm">
            {details.scorecard_actions.map(([side, action, period], index) => (
              <li key={index}>{period} · {names[side]} · {action}</li>
            ))}
          </ol>
          {details.scorecard_source && details.scorecard_source !== details.source && <a href={details.scorecard_source}
            target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">Match sheet</a>}
        </>}
    {details.source && <a href={details.source} target="_blank" rel="noreferrer"
      className="text-sm text-primary underline">Scoring source</a>}
  </section>;
}

export default function WrestlingLiveTicker({ fight, names, discipline }) {
  const query = useQuery({
    queryKey: ['wrestling-live', fight],
    queryFn: ({ signal }) => fetchWrestlingLive(fight, signal),
    refetchInterval: query => query.state.data?.result?.official ? 5000 : 2000,
    retry: false,
  });
  const state = query.isError && !query.data?.result
    ? { connected: false } : query.data;
  return <WrestlingLivePanel state={state} names={names} discipline={discipline} />;
}

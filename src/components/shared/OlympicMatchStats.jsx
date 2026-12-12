import { Link } from 'react-router-dom';

export default function OlympicMatchStats({ fight, division, earlierMatches }) {
  const field = fight.statistics.wrestling;
  const details = field.score_details;
  const periods = field.score_format === 'periods';
  const names = [fight.fighter_a_name, fight.fighter_b_name];
  const scores = [fight.fighter_a_score, fight.fighter_b_score];
  const periodScores = scores.map(score => score?.split(' / ') ?? []);
  const columns = periods ? Math.max(...periodScores.map(scores => scores.length)) : 0;
  const margin = !periods && scores.every(score => /^\d+$/.test(score ?? ''))
    ? Math.abs(Number(scores[0]) - Number(scores[1])) : null;
  return <section className="space-y-3 rounded-xl border p-4" aria-label="Wrestling match statistics">
    <h2 className="font-semibold">Match statistics</h2>
    <p className="text-sm">{[division?.style ?? field.style, fight.weight_class, fight.card_section].filter(Boolean).join(' · ')}</p>
    <table className="w-full text-left text-sm">
      <thead><tr>
        <th scope="col">Wrestler</th>
        <th scope="col">Team</th>
        {periods ? Array.from({ length: columns }, (_, index) =>
          <th scope="col" key={index}>Period {index + 1}</th>) : <th scope="col">Points</th>}
      </tr></thead>
      <tbody>{names.map((name, index) => <tr className="border-t" key={name}>
        <th scope="row" className="py-2">{name}</th>
        <td>{index === 0 ? field.team_a : field.team_b}</td>
        {periods ? Array.from({ length: columns }, (_, period) =>
          <td key={period}>{periodScores[index][period] ?? '—'}</td>) : <td>{scores[index] ?? '—'}</td>}
      </tr>)}</tbody>
    </table>
    <p className="text-sm">{fight.method}{margin !== null && ` · ${margin}-point margin`}
      {fight.finish_round != null && ` · Period ${fight.finish_round}`}
      {fight.finish_time && ` · Recorded time ${fight.finish_time}`}
    </p>
    {details && (
      <div className="border-t pt-3">
        {details.period_end_scores?.length > 0 && <>
          <h3 className="text-sm font-semibold">Cumulative score at period end</h3>
          <table className="w-full text-left text-sm">
            <thead><tr><th scope="col">Period</th><th scope="col">{names[0]}</th><th scope="col">{names[1]}</th></tr></thead>
            <tbody>{details.period_end_scores.map(([period, a, b]) => (
              <tr key={period}><th scope="row">Period {period}</th><td>{a}</td><td>{b}</td></tr>
            ))}</tbody>
          </table>
        </>}
        {details.takedowns && <p className="text-sm">
          Takedowns · {names[0]} {details.takedowns[0]} · {names[1]} {details.takedowns[1]}
        </p>}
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
          {details.scorecard_source !== details.source && <a href={details.scorecard_source}
            target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline">Match sheet</a>}
        </>}
        {details.classification_points && <p className="text-sm">
          Classification points · {names[0]} {details.classification_points[0]} · {names[1]} {details.classification_points[1]}
        </p>}
        {details.result_code && <p className="text-sm">UWW result code · {details.result_code}</p>}
        <a href={details.source} target="_blank" rel="noopener noreferrer"
          className="text-sm text-primary underline underline-offset-4">Scoring source</a>
      </div>
    )}
    {earlierMatches.length > 0 && <div className="border-t pt-3">
      <h3 className="text-sm font-semibold">Other recorded meetings</h3>
      <ul className="mt-1 space-y-1 text-sm">
        {earlierMatches.map(match => <li key={match.id}>
          <Link className="text-primary hover:underline" to={`/fights/${match.id}`}>
            {match.fighter_a_name} vs. {match.fighter_b_name} · {match.winner_name} won
          </Link>
        </li>)}
      </ul>
    </div>}
  </section>;
}

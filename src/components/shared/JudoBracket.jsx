import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fightOutcome } from '@/lib/fightOutcome';

const knockoutRounds = ['Round of 128', 'Round of 64', 'Round of 32', 'Round of 16', 'Quarterfinal', 'Semifinal', 'Gold medal match'];
const medalRounds = ['Repechage', 'Bronze medal match'];
const columnWidth = 232;
const matchHeight = 96;

function BracketRounds({ groups }) {
  if (!groups.length) return null;
  const height = Math.max(...groups.map(([, bouts]) => Math.max(1, bouts.length))) * matchHeight;
  const centre = (index, count) => height * (index + 0.5) / count;
  const connectors = groups.flatMap(([, bouts], round) => {
    const next = groups[round + 1]?.[1] ?? [];
    return bouts.flatMap((fight, index) => {
      if (!fight.winner_id) return [];
      const nextIndex = next.findIndex(candidate =>
        [candidate.fighter_a_id, candidate.fighter_b_id].includes(fight.winner_id));
      if (nextIndex < 0) return [];
      const x = (round + 1) * columnWidth;
      const y = centre(index, bouts.length);
      const nextY = centre(nextIndex, next.length);
      return [<path key={fight.id} d={`M ${x - 24} ${y} H ${x - 12} V ${nextY} H ${x}`} />];
    });
  });
  return <div className="overflow-x-auto pb-2">
    <div style={{ width: groups.length * columnWidth }}>
      <div className="flex">
        {groups.map(([round]) => <h3 key={round} className="mb-2 shrink-0 text-xs font-semibold text-muted-foreground"
          style={{ width: columnWidth }}>{round}</h3>)}
      </div>
      <div className="relative flex" style={{ height }}>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 text-border"
          width={groups.length * columnWidth} height={height} stroke="currentColor" fill="none">
          {connectors}
        </svg>
        {groups.map(([round, bouts]) => <div key={round} className="relative flex shrink-0 flex-col justify-around pr-6"
          style={{ width: columnWidth }}>
          {bouts.length === 0 && <p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">No bouts recorded</p>}
          {bouts.map(fight => {
            const outcome = fightOutcome(fight);
            return <Link key={fight.id} to={`/fights/${fight.id}`}
              className="block rounded-md border bg-card px-2.5 py-2 text-xs hover:border-primary focus-visible:outline-primary">
              {['a', 'b'].map(corner => <div key={corner} className="flex justify-between gap-2">
                <span className={outcome?.corner === corner ? 'font-semibold text-primary' : ''}>{fight[`fighter_${corner}_name`]}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{fight[`fighter_${corner}_score`]}</span>
              </div>)}
              {fight.status === 'completed' && <p className="mt-1 line-clamp-1 text-muted-foreground">
                {[outcome?.label === 'Joint winners' ? outcome.label : fight.method, fight.finish_time].filter(Boolean).join(' · ')}
              </p>}
            </Link>;
          })}
        </div>)}
      </div>
    </div>
  </div>;
}

export default function JudoBracket({ fights }) {
  const [division, setDivision] = useState('');
  const allRounds = [...knockoutRounds, ...medalRounds];
  const eligible = fights.filter(fight => allRounds.includes(fight.card_section) && fight.weight_class);
  const divisions = [...new Set(eligible.map(fight => fight.weight_class))];
  if (!divisions.length) return null;
  const selected = divisions.includes(division) ? division : divisions[0];
  const bouts = eligible.filter(fight => fight.weight_class === selected);
  const group = rounds => rounds.map(round => [round, bouts.filter(fight => fight.card_section === round)]);
  const knockout = group(knockoutRounds);
  const firstRound = knockout.findIndex(([, rows]) => rows.length > 0);
  const medal = group(medalRounds).filter(([, rows]) => rows.length > 0);

  return <details className="rounded-xl border p-4" open>
    <summary className="cursor-pointer font-semibold">Tournament bracket</summary>
    {divisions.length > 1 && <label className="my-3 flex items-center gap-3 text-sm">
      Division
      <select value={selected} onChange={event => setDivision(event.target.value)} className="rounded border bg-card p-2">
        {divisions.map(weight => <option key={weight}>{weight}</option>)}
      </select>
    </label>}
    <p className="mb-3 text-xs text-muted-foreground">Recorded rounds and confirmed advancement from the available results.</p>
    <BracketRounds groups={firstRound < 0 ? [] : knockout.slice(firstRound)} />
    <BracketRounds groups={medal} />
  </details>;
}

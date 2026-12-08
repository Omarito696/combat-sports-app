import { Link } from 'react-router-dom';

export default function OlympicWrestlerProfile({ history, biography, worlds = false }) {
  return (
    <section className="space-y-4" aria-label={worlds ? 'World Championships history' : 'Olympic wrestling history'}>
      <div className="rounded-xl border p-4">
        <h2 className="font-semibold">{worlds ? 'World Championships' : 'Olympic'} record in this archive</h2>
        <p className="mt-2 text-sm">{history.games} {worlds ? 'editions' : 'Games'} · {history.wins} wins · {history.losses} losses</p>
        {history.medals.length > 0 && <p className="mt-2 text-sm">
          {['Gold', 'Silver', 'Bronze'].map(medal => [
            medal, history.medals.filter(value => value === medal).length,
          ]).filter(([, count]) => count).map(([medal, count]) => `${count} ${medal.toLowerCase()}`).join(' · ')}
        </p>}
        {(biography?.height || biography?.birth) && <p className="mt-2 text-sm">
          {[biography.height && `Height ${biography.height} cm`, biography.birth && `Born ${biography.birth}`]
            .filter(Boolean).join(' · ')}{' '}
          <a className="text-primary underline" href={`https://www.wikidata.org/wiki/${biography.qid}`}
            target="_blank" rel="noreferrer">Wikidata</a>
        </p>}
        {history.styles.map(style => <div key={style.name} className="mt-3 border-t pt-3 text-sm">
          <h3 className="font-medium">{style.name}</h3>
          <p>{style.wins} wins · {style.losses} losses{style.walkovers > 0 && ` · ${style.walkovers} walkovers`}</p>
          {(style.falls > 0 || style.technicalWins > 0) && <p>
            Recorded {style.falls} wins by fall · {style.technicalWins} by technical superiority
          </p>}
          {style.scored > 0 && <p>{style.pointsFor} points for · {style.pointsAgainst} against
            {' '}· {(style.pointsFor / style.scored).toFixed(1)} per bout across {style.scored} scored bouts</p>}
          {style.periodMatches > 0 && <p>{style.periodMatches} period-scored bouts in match history</p>}
        </div>)}
      </div>
      {history.appearances.map(appearance => (
        <details key={appearance.event.id} className="rounded-xl border p-4">
          <summary className="cursor-pointer font-semibold">
            {appearance.city} {appearance.year} · {appearance.style} · {appearance.weight}
          </summary>
          <p className="my-2 text-sm">
            {[appearance.team, appearance.standing?.medal ? `${appearance.standing.medal} medal`
              : appearance.standing?.rank && `Placement ${appearance.standing.rank}`].filter(Boolean).join(' · ')}
          </p>
          <Link to={`/events/${appearance.event.id}`} className="text-sm text-primary underline">Division bracket</Link>
          <ul className="mt-2 space-y-2 text-sm">
            {appearance.bouts.map(bout => <li key={bout.id}>
              <Link className="hover:underline" to={`/fights/${bout.id}`}>
                {bout.walkover ? 'Walkover' : bout.won ? 'Win' : 'Loss'} vs. {bout.opponent} · {bout.card_section} · {bout.method}
                {bout.ownScore != null && bout.opponentScore != null && ` · ${bout.ownScore} – ${bout.opponentScore}`}
              </Link>
            </li>)}
          </ul>
        </details>
      ))}
    </section>
  );
}

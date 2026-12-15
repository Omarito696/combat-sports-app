import JudoBracket from '@/components/shared/JudoBracket';
import FloWrestlingLinks from '@/components/shared/FloWrestlingLinks';
import { useParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { format } from 'date-fns';
import { ArrowLeft, MapPin, Clock, Building2, AlertTriangle } from 'lucide-react';
import FightCard from '@/components/shared/FightCard';
import DisciplineBadge from '@/components/shared/DisciplineBadge';
import StatusBadge from '@/components/shared/StatusBadge';
import EmptyState from '@/components/shared/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { categorizeFights } from '@/lib/dataGating';
import { olympicDivision, worldsDivision } from '@/lib/olympicWrestling';
import { useState } from 'react';

export default function EventDetail() {
  const { id } = useParams();
  const [selectedAthlete, setSelectedAthlete] = useState('');

  const { data: event, isLoading: eventLoading } = useQuery({
    queryKey: ['event', id],
    queryFn: async () => {
      const events = await base44.entities.Event.filter({ id });
      return events[0] ?? null;
    },
    refetchInterval: query => query.state.data?.status === 'live' ? 30000 : false,
  });
  const division = olympicDivision(event);
  const { data: olympicData } = useQuery({
    queryKey: ['olympic-wrestling-metadata'],
    enabled: Boolean(division),
    queryFn: () => import('../data/olympicWrestlingMetadata.json').then(module => module.default),
  });
  const { data: worldsStandings } = useQuery({
    queryKey: ['world-wrestling-standings'],
    enabled: Boolean(worldsDivision(event)),
    queryFn: () => import('../data/worldWrestlingStandings.json').then(module => module.default),
  });

  const { data: fights = [], isLoading: fightsLoading } = useQuery({
    queryKey: ['event-fights', id, event?.discipline],
    enabled: Boolean(event),
    queryFn: () => base44.entities.Fight.filter({ event_id: id }, 'order', event.discipline === 'Judo' ? null : 50),
    refetchInterval: event?.status === 'live' ? 30000 : false,
  });

  const fighterIds = [...new Set(fights.flatMap(fight => [fight.fighter_a_id, fight.fighter_b_id]).filter(Boolean))].sort();
  const legacyNames = [...new Set(fights.flatMap(fight => [
    !fight.fighter_a_id && fight.fighter_a_name, !fight.fighter_b_id && fight.fighter_b_name,
  ]).filter(Boolean))].sort();
  const { data: fighters = [], isLoading: fightersLoading } = useQuery({
    queryKey: ['fighters-event-detail', fighterIds, legacyNames],
    enabled: fighterIds.length > 0 || legacyNames.length > 0,
    queryFn: async () => (await Promise.all([
      base44.entities.Fighter.byIds(fighterIds),
      ...legacyNames.map(name => base44.entities.Fighter.filter({ name }, 'name', 1)),
    ])).flat(),
  });

  if (eventLoading || fightsLoading || fightersLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-48 rounded-xl" />
        <div className="space-y-3">
          {[1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
      </div>
    );
  }

  if (!event) {
    return <EmptyState message="Event not found" />;
  }

  // Categorize this event's fights through verification
  const { verified, needsReview } = categorizeFights(fights, [event], fighters);
  const displayableFights = [...verified, ...needsReview];
  const mainCard = displayableFights.filter(({ fight }) => fight.card_section === 'main' || fight.is_main_event);
  const earlyPrelims = displayableFights.filter(({ fight }) => fight.card_section === 'early_prelims');
  const prelimCard = displayableFights.filter(row => !mainCard.includes(row) && !earlyPrelims.includes(row));
  const quarantinedCount = fights.filter(fight => fight.status !== 'cancelled').length - displayableFights.length;
  const wrestlingStages = Boolean(division) || (event.discipline === 'Wrestling'
    && ['UWW', 'NCAA', 'RAF', 'Asian Games', 'USA Wrestling'].includes(event.organization));
  const standings = olympicData?.standings[id] ?? worldsStandings?.[id];
  const filterAthlete = fighters.some(fighter => fighter.id === selectedAthlete) ? selectedAthlete : '';
  const matchesByStage = new Map();
  if (wrestlingStages) {
    for (const match of displayableFights) {
      if (filterAthlete && ![match.fight.fighter_a_id, match.fight.fighter_b_id].includes(filterAthlete)) continue;
      const label = match.fight.card_section || 'Matches';
      if (!matchesByStage.has(label)) matchesByStage.set(label, []);
      matchesByStage.get(label).push(match);
    }
  }
  const sections = wrestlingStages ? [...matchesByStage].map(([label, bouts]) => ({ label, bouts })) : [
    { label: 'Main Card', startsAt: event.main_card_at, bouts: mainCard },
    { label: mainCard.length ? 'Preliminary Card' : 'Fight Card', startsAt: event.prelims_at, bouts: prelimCard },
    { label: 'Early Prelims', startsAt: event.early_prelims_at, bouts: earlyPrelims },
  ];

  const isPartial = quarantinedCount > 0 || needsReview.length > 0;

  return (
    <div className="space-y-6 pb-24 md:pb-8">
      <Link to="/events" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back to Events
      </Link>

      {/* Event Header */}
      <div className="relative rounded-2xl border border-border/60 bg-card/50 overflow-hidden">
        {event.image_url && (
          <div className="h-48 md:h-64 overflow-hidden">
            <img src={event.image_url} alt={event.name} className="w-full h-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-t from-card via-card/50 to-transparent" />
          </div>
        )}
        <div className={event.image_url ? "absolute bottom-0 left-0 right-0 p-6" : "p-6"}>
          <div className="flex items-center gap-2 mb-2">
            <DisciplineBadge discipline={event.discipline} />
            <StatusBadge status={event.status} />
            {isPartial && (
              <span className="text-[9px] font-semibold bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded-full border border-amber-500/20">
                Card incomplete
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl md:text-4xl font-bold uppercase tracking-tight">
            {event.name}
          </h1>
          {event.organization && (
            <p className="text-sm text-muted-foreground mt-1 flex items-center gap-1.5">
              <Building2 className="w-3 h-3" /> {event.organization}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4 mt-3 text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {format(new Date(wrestlingStages ? `${event.date.slice(0, 10)}T12:00:00` : event.date),
                wrestlingStages ? 'EEEE, MMMM d, yyyy' : 'EEEE, MMMM d, yyyy · h:mm a')}
            </span>
            {event.location && (
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                {event.venue ? `${event.venue}, ${event.location}` : event.location}
              </span>
            )}
          </div>
        </div>
      </div>

      {['Wrestling', 'Judo'].includes(event.discipline) && event.card_source_type === 'official_org'
        && event.card_source_url?.startsWith('https://') && (
        <a href={event.card_source_url} target="_blank" rel="noopener noreferrer"
          className="text-sm text-primary underline underline-offset-4">
          {event.status === 'completed' ? 'Official results' : 'Official schedule and draw'}
        </a>
      )}

      {event.discipline === 'Judo' && event.card_source_type === 'official_org'
        && /^https:\/\/(?:www\.)?ijf\.org\/events\/[a-z0-9_]+\/?$/i.test(event.card_source_url ?? '')
        && event.status !== 'completed' && (
        <nav className="flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-label="Official judo coverage">
          {[
            ['Published draw', `${event.card_source_url.replace(/\/$/, '')}/draw`],
            ['Official contests', `${event.card_source_url.replace(/\/$/, '')}/contests`],
            ['JudoTV live coverage', 'https://judotv.com/'],
            ['IJF announcements on Telegram', 'https://t.me/s/ijudo'],
          ].map(([label, url]) => (
            <a key={label} href={url} target="_blank" rel="noopener noreferrer"
              className="text-primary underline underline-offset-4">{label}</a>
          ))}
        </nav>
      )}

      {event.name === '2026 National Duals Invitational · Stanford vs. Ohio State'
        && event.status === 'upcoming' && Date.now() < Date.parse('2026-12-12T17:00:00Z') && (
        <section className="space-y-2 rounded-xl border p-4" aria-label="Probable starters">
          <h2 className="font-semibold">Probable starters</h2>
          <table className="w-full text-left text-sm">
            <thead><tr><th scope="col">Weight</th><th scope="col">Stanford</th><th scope="col">Ohio State</th></tr></thead>
            <tbody>{[
              [125, 'Nico Provo or Jarrett Smith', 'Dom Munaretto or Vinny Kilkeary'],
              [133, 'Tyler Knox or Siraj Sidhu', 'Ben Davino or Nic Bouzakis'],
              [141, 'Jack Consiglio', 'Brogan Fielding or Karson Brown'],
              [149, 'Aden Valencia', 'Maddox Shaw or Kade Brown'],
              [157, 'Daniel Cardenas or Jack De Sena', 'Brandon Cannon'],
              [165, 'Grigor Cholakyan or Zeno Moore', 'Ethan Stiles or T.J. Schierl'],
              [174, 'Hunter Garvin or Coltin Guffey', 'Jaxon Smith or Carter Chase'],
              [184, 'Slava Shahbazyan or Abraham Wojcikiewicz', 'Adam Wathers, Carson Mize or Caeyan Smith'],
              [197, 'Angelo Posada', 'Ryder Rogotzke or Seth Shumate'],
              [285, 'Brokton Borelli', 'Nick Feldman'],
            ].map(([weight, stanford, ohioState]) => (
              <tr key={weight} className="border-t">
                <th scope="row" className="py-1">{weight} lb</th><td>{stanford}</td><td>{ohioState}</td>
              </tr>
            ))}</tbody>
          </table>
          <a className="text-sm text-primary underline" target="_blank" rel="noopener noreferrer"
            href="https://ohiostatebuckeyes.com/news/2026/12/9/wrestling-no-12-ohio-state-opens-vs-no-7-stanford-at-2026-national-duals">
            Ohio State match notes
          </a>
        </section>
      )}

      <FloWrestlingLinks event={event} />
      {event.organization === 'UWW' && event.name.startsWith('2026 UWW Worlds · ') && (
        <a href="https://cdn.uww.org/2026-11/results_10_astana.pdf" target="_blank" rel="noopener noreferrer"
          className="text-sm text-primary underline underline-offset-4">
          Astana Worlds official results book
        </a>
      )}

      {/* Card incomplete warning */}
      {isPartial && (
        <div className="flex items-start gap-3 p-4 rounded-xl border border-amber-500/30 bg-amber-500/5">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-400">Card incomplete — additional data required</p>
            <p className="text-xs text-muted-foreground mt-1">
              {quarantinedCount > 0 && `${quarantinedCount} fights could not be verified. `}
              {needsReview.length > 0 && `${needsReview.length} fights under review.`}
            </p>
          </div>
        </div>
      )}

      {standings && <details className="rounded-xl border p-4" open>
        <summary className="cursor-pointer font-semibold">Final standings</summary>
        <table className="mt-3 w-full text-left text-sm">
          <thead><tr><th scope="col">Place</th><th scope="col">Wrestler</th><th scope="col">Team</th></tr></thead>
          <tbody>{standings.rows.map(row => <tr key={row.id} className="border-t">
            <td className="py-1.5">{row.medal ?? row.rank}</td>
            <td><Link className="hover:underline" to={`/fighters/${encodeURIComponent(row.name)}?id=${row.id}`}>
              {row.name}
            </Link></td>
            <td>{row.team}</td>
          </tr>)}</tbody>
        </table>
        <a className="mt-2 inline-block text-sm text-primary underline" href={standings.source}
          target="_blank" rel="noreferrer">Standings source</a>
      </details>}
      {wrestlingStages && fighters.length > 0 && <label className="flex items-center gap-3 text-sm">
        Wrestler’s path
        <select value={filterAthlete} onChange={event => setSelectedAthlete(event.target.value)}
          className="rounded border bg-card p-2">
          <option value="">All wrestlers</option>
          {[...fighters].sort((a, b) => a.name.localeCompare(b.name)).map(fighter =>
            <option key={fighter.id} value={fighter.id}>{fighter.name}</option>)}
        </select>
      </label>}

      {event.discipline === 'Judo' && <JudoBracket key={id} fights={displayableFights.map(({ fight }) => fight)} />}

      {/* Fight Card */}
      {displayableFights.length > 0 ? (
        <div className="space-y-6">
          {sections.filter(section => section.bouts.length).map(section => (
            <div key={section.label}>
              <h2 className="font-heading text-lg font-bold uppercase tracking-wide mb-3">
                {section.label}
              </h2>
              {section.startsAt && <p className="mb-3 text-sm text-muted-foreground">{format(new Date(section.startsAt), 'MMM d · h:mm a')}</p>}
              <div className="space-y-3">
                {section.bouts.map(f => (
                  <FightCard key={f.fight.id} fight={f.fight} event={event}
                    verificationTier={f.verification.tier} fighters={fighters} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState message={event.discipline === 'Judo' && event.status === 'upcoming'
          ? 'Matchups appear after the published draw is loaded.' : 'No fights announced yet'} />
      )}
    </div>
  );
}

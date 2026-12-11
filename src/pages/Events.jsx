import FloWrestlingLinks from '@/components/shared/FloWrestlingLinks';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import EventCard from '@/components/shared/EventCard';
import DisciplineFilter from '@/components/shared/DisciplineFilter';
import EmptyState from '@/components/shared/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { categorizeEvents } from '@/lib/dataGating';
import { fightAthleteKeys, loadEventFights, loadFightAthletes } from '@/lib/catalogRelations';
import { olympicDivision, olympicStyles, worldsDivision } from '@/lib/olympicWrestling';

const STATUS_TABS = ['all', 'upcoming', 'live', 'completed'];

export default function Events() {
  const [discipline, setDiscipline] = useState(null);
  const [statusTab, setStatusTab] = useState('all');
  const [competition, setCompetition] = useState('');
  const [gamesEdition, setGamesEdition] = useState('');
  const [wrestlingStyle, setWrestlingStyle] = useState('');
  const [weight, setWeight] = useState('');

  const { data: eventsRaw = [], isLoading: eventsLoading } = useQuery({
    queryKey: ['events-index', discipline, statusTab, competition],
    queryFn: () => base44.entities.Event.filter({
      ...(discipline && { discipline }),
      ...(discipline === 'Wrestling' && competition && { organization: competition }),
      ...(statusTab !== 'all' && { status: statusTab }),
    }, '-date', discipline === 'Wrestling' && competition === 'Olympics' ? 300 : 150),
  });

  const readDivision = competition === 'UWW' ? worldsDivision : olympicDivision;
  const olympicDivisions = eventsRaw.map(readDivision).filter(Boolean);
  const editions = [...new Set(olympicDivisions.map(division => division.year))].sort().reverse();
  const weights = [...new Set(olympicDivisions
    .filter(division => (!gamesEdition || division.year === gamesEdition)
      && (!wrestlingStyle || division.style === wrestlingStyle))
    .map(division => division.weight))].sort((a, b) => parseInt(a) - parseInt(b));
  const filteredEvents = discipline === 'Wrestling' && (gamesEdition || wrestlingStyle || weight)
    ? eventsRaw.filter(event => {
      const division = readDivision(event);
      return division && (!gamesEdition || division.year === gamesEdition)
        && (!wrestlingStyle || division.style === wrestlingStyle) && (!weight || division.weight === weight);
    }) : eventsRaw;
  const eventIds = filteredEvents.map(event => event.id);
  const { data: fights = [], isLoading: fightsLoading } = useQuery({
    queryKey: ['event-fights-index', eventIds],
    queryFn: () => loadEventFights(eventIds),
    enabled: eventIds.length > 0,
  });

  const athleteKeys = fightAthleteKeys(fights);
  const { data: fighters = [], isLoading: fightersLoading } = useQuery({
    queryKey: ['fighters-events-page', athleteKeys],
    enabled: athleteKeys.ids.length > 0 || athleteKeys.names.length > 0,
    queryFn: () => loadFightAthletes(athleteKeys),
  });

  const isLoading = eventsLoading || fightsLoading || fightersLoading;

  // Categorize all events through verification
  const { verified, partial, needsReview } = categorizeEvents(filteredEvents, fights, fighters);
  const allDisplayable = [...verified, ...partial, ...needsReview];

  // Build lookup for fast tier access
  const eventTiers = {};
  for (const e of allDisplayable) eventTiers[e.event.id] = e.verification.tier;

  const events = allDisplayable.map(e => e.event);

  const filtered = events.filter(e => {
    const dMatch = !discipline || e.discipline === discipline;
    const sMatch = statusTab === 'all' || e.status === statusTab;
    return dMatch && sMatch;
  });

  return (
    <div className="space-y-6 pb-24 md:pb-8">
      <div>
        <h1 className="font-heading text-3xl font-bold uppercase tracking-wide">Events</h1>
        <p className="text-sm text-muted-foreground mt-1">Browse all combat sports events</p>
      </div>

      <DisciplineFilter selected={discipline} onSelect={setDiscipline} />
      {discipline === 'Wrestling' && <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Wrestling competition" className="rounded border bg-card p-2 text-sm"
          value={competition} onChange={event => {
            setCompetition(event.target.value);
            setGamesEdition('');
            setWrestlingStyle('');
            setWeight('');
          }}>
          <option value="">All wrestling competitions</option>
          <option value="Olympics">Olympic Games</option>
          <option value="UWW">UWW World Championships</option>
          <option value="Pan-American Championships">Pan-American Championships</option>
          <option value="European Championships">European Championships</option>
          <option value="Bill Farrell Memorial">Bill Farrell Memorial</option>
          <option value="Asian Games">Asian Games</option>
          <option value="USA Wrestling">USA Wrestling</option>
          <option value="NCAA">NCAA Division I</option>
          <option value="RAF">Real American Freestyle</option>
        </select>
        {(!competition || competition === 'Olympics') && (statusTab === 'all' || statusTab === 'upcoming') &&
          <a className="text-sm text-primary underline"
            href="https://la28.org/content/dam/latwentyeight/competition-schedule-imagery/uploaded-june-9th-oly-3-1/LA28OlympicGamesCompetitionScheduleByEventV3.1.pdf#page=34"
            target="_blank" rel="noreferrer">LA28 wrestling schedule</a>}
        {(!competition || competition === 'NCAA') && statusTab !== 'completed' &&
          <a className="text-sm text-primary underline" href="https://www.levelchanger.com/takedown-live"
            target="_blank" rel="noreferrer">College team scores · Takedown LIVE</a>}
      </div>}
      {discipline === 'Wrestling' && (!competition || competition === 'NCAA') && <FloWrestlingLinks overview />}
      {discipline === 'Wrestling' && editions.length > 0 && <div className="flex flex-wrap gap-2">
        <select aria-label="Olympic edition" className="rounded border bg-card p-2 text-sm"
          value={gamesEdition} onChange={event => { setGamesEdition(event.target.value); setWeight(''); }}>
          <option value="">{competition === 'UWW' ? 'All Worlds editions' : 'All Games'}</option>
          {editions.map(year => <option key={year}>{year}</option>)}
        </select>
        <select aria-label="Wrestling style" className="rounded border bg-card p-2 text-sm"
          value={wrestlingStyle} onChange={event => { setWrestlingStyle(event.target.value); setWeight(''); }}>
          <option value="">All styles</option>
          {olympicStyles.map(style => <option key={style}>{style}</option>)}
        </select>
        <select aria-label="Wrestling weight class" className="rounded border bg-card p-2 text-sm"
          value={weight} onChange={event => setWeight(event.target.value)}>
          <option value="">All weights</option>
          {weights.map(value => <option key={value}>{value}</option>)}
        </select>
      </div>}

      <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-1 w-fit">
        {STATUS_TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setStatusTab(tab)}
            className={cn(
              "px-4 py-1.5 rounded-md text-xs font-semibold uppercase tracking-wider transition-all",
              statusTab === tab
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab === 'all' ? 'All' : tab}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="h-52 rounded-xl" />)}
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map(e => {
            const tier = eventTiers[e.id];
            return <EventCard key={e.id} event={e} verificationTier={tier} />;
          })}
        </div>
      ) : (
        <EmptyState message="No events match your filters" />
      )}
    </div>
  );
}

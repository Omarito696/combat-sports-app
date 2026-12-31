import judoRecordLinks from '@/data/judoRecordLinks.json';
import judoPortraits from '@/data/judoPortraits.json';
import { useState, useEffect } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { getFighterProfile, getRecentNews, getRecentVideos } from '@/lib/dataService';
import { ArrowLeft, Globe, Video, ExternalLink, AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import DisciplineBadge from '@/components/shared/DisciplineBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { resolveFighterImage, fetchWikipediaPortrait, requiresUfcHeadshot } from '@/lib/fighterImage';
import { format } from 'date-fns';
import OlympicWrestlerProfile from '@/components/shared/OlympicWrestlerProfile';
import { olympicAppearances, worldsDivision } from '@/lib/olympicWrestling';

function SourceLabel({ source }) {
  if (!source) return null;
  const colors = {
    wikipedia: 'bg-blue-500/10 text-blue-400 border-blue-500/20',
    wikimedia: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
    thesportsdb: 'bg-green-500/10 text-green-400 border-green-500/20',
    database: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
    web_search: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  };
  return (
    <span className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded-full border uppercase tracking-wider', colors[source] || 'bg-muted text-muted-foreground border-border')}>
      {source}
    </span>
  );
}

function NoLiveData({ message = 'No live data available' }) {
  return (
    <div className="flex flex-col items-center justify-center py-10 gap-2 rounded-xl border border-border/40 bg-card/20">
      <AlertCircle className="w-6 h-6 text-muted-foreground/40" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  );
}

function NewsCard({ article }) {
  return (
    <a href={article.url} target="_blank" rel="noopener noreferrer"
      className="flex items-start gap-3 p-3 rounded-xl border border-border/40 bg-card/40 hover:border-primary/30 transition-all group">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold leading-snug group-hover:text-primary transition-colors line-clamp-2">{article.title}</p>
        {article.summary && <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{article.summary}</p>}
        <div className="flex items-center gap-2 mt-1.5 flex-wrap">
          {article.source_name && <span className="text-[10px] text-muted-foreground font-medium">{article.source_name}</span>}
          {article.published_at && (
            <span className="text-[10px] text-muted-foreground">
              · {format(new Date(article.published_at), 'MMM d, yyyy')}
            </span>
          )}
          <SourceLabel source={article.data_source} />
        </div>
      </div>
      <ExternalLink className="w-3.5 h-3.5 text-muted-foreground shrink-0 mt-1" />
    </a>
  );
}

function VideoCard({ video }) {
  return (
    <a href={video.url} target="_blank" rel="noopener noreferrer"
      className="rounded-xl border border-border/40 bg-card/40 hover:border-primary/30 transition-all group overflow-hidden">
      <div className="relative aspect-video bg-muted">
        <img
          src={video.thumbnail_url}
          alt={video.title}
          className="w-full h-full object-cover"
          onError={e => { e.target.style.display = 'none'; }}
        />
        <div className="absolute inset-0 flex items-center justify-center bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="w-10 h-10 rounded-full bg-red-600 flex items-center justify-center">
            <Video className="w-5 h-5 text-white ml-0.5" />
          </div>
        </div>
      </div>
      <div className="p-3">
        <p className="text-xs font-semibold line-clamp-2 group-hover:text-primary transition-colors">{video.title}</p>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <p className="text-[10px] text-muted-foreground">{video.channel_name}</p>
          {video.published_at && <span className="text-[10px] text-muted-foreground">· {format(new Date(video.published_at), 'MMM d, yyyy')}</span>}
          <SourceLabel source={video.data_source} />
        </div>
      </div>
    </a>
  );
}

// Large portrait for the profile header — rectangular, face-biased crop
function FighterHeroImage({ fighter }) {
  const name = fighter?.name || '';
  const strict = requiresUfcHeadshot(fighter);
  const { url: staticUrl } = resolveFighterImage(fighter);
  const [imgUrl, setImgUrl] = useState(staticUrl);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
    const { url } = resolveFighterImage(fighter);
    if (url) {
      setImgUrl(url);
    } else if (!strict && fighter?.organization !== 'Olympics' && name) {
      fetchWikipediaPortrait(name).then(wikiUrl => setImgUrl(wikiUrl));
    }
  }, [fighter?.preferred_profile_image_url, fighter?.image_url, name, strict]);

  const displayUrl = imgError ? null : strict ? staticUrl : imgUrl;
  const initials = name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div className="w-28 h-36 md:w-36 md:h-44 shrink-0 rounded-xl overflow-hidden border-2 border-border/40 bg-muted">
      {displayUrl ? (
        <img
          src={displayUrl}
          alt={name}
          className="w-full h-full object-cover object-top"
          onError={() => setImgError(true)}
        />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-muted to-muted/60">
          <span className="text-2xl font-bold text-muted-foreground font-heading">{initials}</span>
        </div>
      )}
    </div>
  );
}

export default function FighterProfile() {
  const { name } = useParams();
  const [searchParams] = useSearchParams();
  const requestedId = searchParams.get('id');
  const fighterId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestedId ?? '') ? requestedId : null;
  const decodedName = decodeURIComponent(name);
  const [activeTab, setActiveTab] = useState('overview');

  const { data: profile, isLoading: profileLoading, error: profileError } = useQuery({
    queryKey: ['fighter-profile', decodedName, fighterId],
    queryFn: () => getFighterProfile(decodedName, fighterId),
    retry: 1,
  });

  const { data: news = [], isLoading: newsLoading, isFetched: newsFetched } = useQuery({
    queryKey: ['fighter-news', decodedName],
    queryFn: () => getRecentNews({ fighterName: decodedName }),
    enabled: activeTab === 'news',
    retry: 1,
  });

  const { data: videos = [], isLoading: videosLoading, isFetched: videosFetched } = useQuery({
    queryKey: ['fighter-videos', decodedName],
    queryFn: () => getRecentVideos({ fighterName: decodedName }),
    enabled: activeTab === 'videos',
    retry: 1,
  });

  const judoka = profile?.discipline === 'Judo';
  const { data: fights = [], isLoading: fightsLoading } = useQuery({
    queryKey: ['fighter-fights', profile?.id, decodedName, judoka],
    queryFn: async () => {
      const groups = await Promise.all(['a', 'b'].flatMap(corner => judoka && profile?.id
        ? [base44.entities.Fight.filter({ [`fighter_${corner}_id`]: profile.id, discipline: 'Judo' }, '-created_date', null)]
        : [
        base44.entities.Fight.filter({ [`fighter_${corner}_name`]: decodedName }, '-created_date', 100),
        ...(profile?.id ? [base44.entities.Fight.filter({ [`fighter_${corner}_id`]: profile.id }, '-created_date', 100)] : []),
      ]));
      return [...new Map(groups.flat().map(fight => [fight.id, fight])).values()]
        .sort((a, b) => String(b.created_date).localeCompare(String(a.created_date)));
    },
  });
  const { data: judoMeasurements } = useQuery({
    queryKey: ['judo-measurements'],
    enabled: judoka && Boolean(profile?.wikipedia_url),
    queryFn: async () => {
      const [weights, heights] = await Promise.all([
        import('../data/judoWeighIns.json'),
        import('../data/judoRecordedHeights.json'),
      ]);
      return { weights: weights.default, heights: heights.default };
    },
  });
  const olympicWrestler = profile?.discipline === 'Wrestling' && profile.organization === 'Olympics';
  const archiveWrestler = profile?.discipline === 'Wrestling' && ['Olympics', 'UWW', 'NCAA', 'RAF'].includes(profile.organization);
  const olympicEventIds = [...new Set(fights.map(fight => fight.event_id).filter(Boolean))].sort();
  const { data: olympicEvents = [], isLoading: olympicEventsLoading } = useQuery({
    queryKey: ['olympic-appearances', olympicEventIds],
    enabled: (archiveWrestler || judoka) && olympicEventIds.length > 0,
    queryFn: () => base44.entities.Event.byIds(olympicEventIds),
  });
  const { data: olympicData } = useQuery({
    queryKey: ['olympic-wrestling-metadata'],
    enabled: olympicWrestler,
    queryFn: () => import('../data/olympicWrestlingMetadata.json').then(module => module.default),
  });
  const olympicHistory = olympicWrestler
    ? olympicAppearances(profile.id, fights, olympicEvents, olympicData?.standings) : null;
  const hasWorlds = archiveWrestler && olympicEvents.some(worldsDivision);
  const { data: worldsStandings } = useQuery({
    queryKey: ['world-wrestling-standings'],
    enabled: hasWorlds,
    queryFn: () => import('../data/worldWrestlingStandings.json').then(module => module.default),
  });
  const worldsHistory = hasWorlds
    ? olympicAppearances(profile.id, fights, olympicEvents, worldsStandings, worldsDivision) : null;
  const titleFightWins = fights.filter(fight => fight.is_title_fight && fight.status === 'completed'
    && (fight.winner_id ? fight.winner_id === profile?.id : fight.winner_name === decodedName));

  const judoBouts = judoka ? fights.filter(fight =>
    fight.discipline === 'Judo' && fight.status === 'completed'
    && [fight.fighter_a_id, fight.fighter_b_id].includes(profile.id)) : [];
  const judoEvents = new Map(judoka ? olympicEvents.map(event => [event.id, event]) : []);
  const judoCareer = judoBouts.map(fight => ({
    fight,
    event: judoEvents.get(fight.event_id),
    opponent: fight.fighter_a_id === profile.id ? fight.fighter_b_name : fight.fighter_a_name,
    medal: fight.card_section === 'Gold medal match' && fight.statistics?.judo?.no_winner ? 'Silver' : fight.card_section === 'Gold medal match' && (fight.winner_id || fight.statistics?.judo?.shared_win) ? (fight.statistics?.judo?.shared_win || fight.winner_id === profile.id ? 'Gold' : 'Silver')
      : fight.card_section === 'Bronze medal match' && fight.winner_id === profile.id ? 'Bronze' : null,
  })).sort((a, b) => String(b.event?.date ?? '').localeCompare(String(a.event?.date ?? '')));
  const judoDivisions = [...new Set(judoBouts.map(fight => fight.weight_class?.replace(/^(Men|Women)'s\s+/i, ''))
    .filter(weight => /^[+-]?\d+\s*kg$/i.test(weight ?? '')))];
  const judoCategories = new Set(judoCareer.flatMap(({ fight, event }) => [fight.weight_class, event?.name])
    .map(value => value?.match(/\b(Women|Men)'s\s/i)?.[1]?.toLowerCase()).filter(Boolean));
  const judoGender = judoCategories.size === 1 ? (judoCategories.has('women') ? 'Women' : 'Men') : null;
  const contestedJudoBouts = judoBouts.filter(fight => !/walkover|fusen.gachi/i.test(fight.method ?? ''));
  const judoWins = contestedJudoBouts.filter(fight => fight.winner_id === profile.id).length;
  const judoLosses = contestedJudoBouts.filter(fight => fight.winner_id && fight.winner_id !== profile.id).length;
  const judoIpponWins = contestedJudoBouts.filter(fight => {
    if (fight.winner_id !== profile.id) return false;
    const wonAsA = fight.fighter_a_id === profile.id;
    const winningScore = wonAsA ? fight.fighter_a_score : fight.fighter_b_score;
    const opponentPenalty = fight.statistics?.judo?.penalties?.[wonAsA ? 1 : 0];
    return (/\bippon\b/i.test(winningScore ?? '') || /^Ippon|awasete ippon/i.test(fight.method ?? '')) && !/hansoku.make/i.test(opponentPenalty ?? '')
      && !/hansoku.make|disqualif/i.test(fight.method ?? '');
  }).length;
  const judoJointWins = contestedJudoBouts.filter(fight => fight.statistics?.judo?.shared_win).length;
  const judoPodiums = judoCareer.filter(({ medal }) => medal);
  const judoMedals = judoCareer.filter(({ medal, event }) => medal && event?.organization === 'Olympics')
    .map(({ medal }) => medal);

  const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'fights', label: `${olympicWrestler ? 'Matches' : 'Fights'} (${fights.length})` },
    { id: 'news', label: 'News' },
    { id: 'videos', label: 'Videos' },
  ];

  if (profileLoading) return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-48 rounded-2xl" />
    </div>
  );

  if (profileError || !profile) return (
    <div className="flex flex-col items-center py-24 gap-4">
      <p className="text-muted-foreground">Fighter not found: {decodedName}</p>
      <Link to="/fighters" className="text-primary text-sm hover:underline">← Back to fighters</Link>
    </div>
  );

  const ijfRecord = profile.discipline === 'Judo' ? judoRecordLinks[profile.wikidata_id] : null;
  const ijfRecords = Array.isArray(ijfRecord) ? ijfRecord : ijfRecord ? [{ id: ijfRecord }] : [];
  const portrait = profile.discipline === 'Judo' ? judoPortraits[profile.wikidata_id] : null;
  let weighIn;
  let recordedHeight;
  if (judoka && profile.wikipedia_url) {
    try {
      const article = new URL(profile.wikipedia_url);
      if (article.hostname === 'en.wikipedia.org' && article.pathname.startsWith('/wiki/')) {
        const key = decodeURIComponent(article.pathname.slice('/wiki/'.length)).replaceAll(' ', '_');
        weighIn = judoMeasurements?.weights[key];
        recordedHeight = judoMeasurements?.heights[key];
      }
    } catch {
      // Old profiles may have an invalid article link.
    }
  }

  return (
    <div className="space-y-6 pb-24 md:pb-8 max-w-2xl mx-auto">
      <Link to="/fighters" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Fighters
      </Link>

      {/* Profile Header */}
      <div className="rounded-2xl border border-border/60 bg-card/50 p-6 flex items-start gap-5">
        {portrait ? <figure className="w-28 shrink-0">
          <img src={portrait.url} alt={profile.name} className="w-28 rounded-lg" loading="lazy" />
          <figcaption className="mt-1 text-[10px] text-muted-foreground">
            <a href={portrait.source} target="_blank" rel="noreferrer" className="underline">{portrait.credit} / Commons</a>
            {' · '}<a href={portrait.licenseUrl} target="_blank" rel="noreferrer" className="underline">{portrait.license}</a>
          </figcaption>
        </figure> : <FighterHeroImage fighter={profile} />}
        <div className="flex-1 min-w-0">
          <h1 className="font-heading text-2xl md:text-3xl font-bold uppercase tracking-wide">{profile.name}</h1>
          {profile.nickname && <p className="text-sm text-muted-foreground italic mt-0.5">"{profile.nickname}"</p>}
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <DisciplineBadge discipline={profile.discipline} />
            {profile.weight_class && <span className="text-xs text-muted-foreground">{profile.weight_class}</span>}
            {profile.nationality && <span className="text-xs text-muted-foreground">· {profile.nationality}</span>}
          </div>
          {!judoka && [profile.height_cm, profile.reach_cm, profile.profile_weight_lbs].some(value => value != null) && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {profile.height_cm != null && <span>Height {profile.height_cm} cm</span>}
              {profile.reach_cm != null && <span>Reach {profile.reach_cm} cm</span>}
              {profile.profile_weight_lbs != null && <span>Listed weight {profile.profile_weight_lbs} lb</span>}
            </div>
          )}
          {(profile.wins || profile.losses || profile.draws || profile.record_source_url) ? (
            <div className="flex items-center gap-4 mt-3">
              <div className="text-center">
                <p className="text-xl font-bold text-green-400">{profile.wins ?? '—'}</p>
                <p className="text-[10px] text-muted-foreground uppercase">W</p>
              </div>
              <div className="text-center">
                <p className="text-xl font-bold text-red-400">{profile.losses ?? '—'}</p>
                <p className="text-[10px] text-muted-foreground uppercase">L</p>
              </div>
              <div className="text-center">
                <p className="text-xl font-bold text-muted-foreground">{profile.draws ?? '—'}</p>
                <p className="text-[10px] text-muted-foreground uppercase">D</p>
              </div>
              {profile.ranking && (
                <div className="text-center">
                  <p className="text-xl font-bold text-amber-400">#{profile.ranking}</p>
                  <p className="text-[10px] text-muted-foreground uppercase">Rank</p>
                </div>
              )}
            </div>
          ) : !olympicWrestler && <p className="mt-3 text-xs text-muted-foreground">Career record unavailable</p>}
          {judoBouts.length > 0 && <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            <p>Recorded judo bouts · {judoWins} wins · {judoLosses} losses{judoJointWins > 0 && ` · ${judoJointWins} joint wins`}</p>
            {judoIpponWins > 0 && <p>{judoIpponWins} recorded ippon wins excluding known disqualifications</p>}
            {judoMedals.length > 0 && <p>Individual Olympic medals · {judoMedals.join(' · ')}</p>}
          </div>}
          {profile.discipline === 'Judo' && profile.wikidata_id && <a
            href={`https://www.wikidata.org/wiki/${encodeURIComponent(profile.wikidata_id)}`}
            target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-primary underline">Profile data source</a>}
          {ijfRecords.map(({ id, country }) => <div key={id} className="mt-2 flex flex-wrap gap-3 text-xs text-primary">
            {country && <span className="text-muted-foreground">{country}</span>}
            <a href={`https://ijf.org/judoka/${id}/results`} target="_blank" rel="noreferrer"
              className="underline">IJF career results</a>
            <a href={`https://ijf.org/judoka/${id}/contests`} target="_blank" rel="noreferrer"
              className="underline">IJF contest history</a>
          </div>)}
          {/* Data source badges */}
          <div className="flex items-center gap-1.5 mt-3 flex-wrap">
            <span className="text-[10px] text-muted-foreground">Sources:</span>
            {profile.sources?.database && <SourceLabel source="database" />}
            {profile.sources?.wikipedia && <SourceLabel source="wikipedia" />}
            {profile.sources?.thesportsdb && <SourceLabel source="thesportsdb" />}
            {!profile.sources?.database && !profile.sources?.wikipedia && !profile.sources?.thesportsdb && (
              <span className="text-[10px] text-muted-foreground">No verified data</span>
            )}
          </div>
        </div>
      </div>

      {/* External Links */}
      <div className="flex flex-wrap gap-2">
        {profile.wikipedia_url && (
          <a href={profile.wikipedia_url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/40 text-xs text-muted-foreground hover:text-foreground transition-all">
            <Globe className="w-3.5 h-3.5" /> Wikipedia
          </a>
        )}
        {profile.tapology_url && (
          <a href={profile.tapology_url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/40 text-xs text-muted-foreground hover:text-foreground transition-all">
            <ExternalLink className="w-3.5 h-3.5" /> Tapology
          </a>
        )}
        {profile.sherdog_url && (
          <a href={profile.sherdog_url} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/40 text-xs text-muted-foreground hover:text-foreground transition-all">
            <ExternalLink className="w-3.5 h-3.5" /> Sherdog
          </a>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 bg-muted/40 rounded-xl p-1 overflow-x-auto">
        {TABS.map(({ id, label }) => (
          <button key={id} onClick={() => setActiveTab(id)}
            className={cn("flex-1 px-3 py-2 rounded-lg text-xs font-semibold uppercase tracking-wider whitespace-nowrap transition-all",
              activeTab === id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {activeTab === 'overview' && (
        <div className="space-y-4">
          {olympicHistory && ((fightsLoading || olympicEventsLoading) ? <Skeleton className="h-40 rounded-xl" />
            : <OlympicWrestlerProfile history={olympicHistory} biography={olympicData?.athletes[profile.id]} />)}
          {worldsHistory && <OlympicWrestlerProfile history={worldsHistory} worlds />}
          {judoka && (
            <section className="rounded-xl border border-border/40 bg-card/40 p-4">
              <h2 className="text-sm font-semibold">Athlete details</h2>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                {[
                  ['Gender division', judoGender],
                  ['Represented country or team', profile.nationality],
                  ['Competition weight classes', judoDivisions.join(', ') || profile.weight_class],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd>{value ?? 'Unavailable'}</dd>
                  </div>
                ))}
                <div>
                  <dt className="text-xs text-muted-foreground">Latest dated height on file</dt>
                  <dd>{recordedHeight ? <>{recordedHeight.cm} cm · <a
                    className="text-primary underline" href={recordedHeight.source} target="_blank"
                    rel="noreferrer">{recordedHeight.event} entry list</a> · {recordedHeight.date}</>
                    : 'Unavailable'}</dd>
                  {!recordedHeight && profile.height_cm != null && (
                    <dd className="text-xs text-muted-foreground">Undated listed height · {profile.height_cm} cm</dd>
                  )}
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Latest dated body weight on file</dt>
                  <dd>{weighIn ? <>{weighIn.kg} kg · <a className="text-primary underline"
                    href={weighIn.source} target="_blank" rel="noreferrer">{weighIn.event} {weighIn.type}</a>
                    {' · '}{weighIn.date}</> : 'Unavailable'}</dd>
                  {weighIn && judoCareer[0]?.event?.date &&
                    Date.parse(judoCareer[0].event.date) - Date.parse(weighIn.date) > 2 * 86400000 && (
                    <dd className="text-xs text-muted-foreground">Recorded before the latest bout in this catalog.</dd>
                  )}
                </div>
              </dl>
            </section>
          )}
          {judoka && (
            <section className="rounded-xl border border-border/40 bg-card/40 p-4">
              <h2 className="text-sm font-semibold">Recorded career history</h2>
              {judoPodiums.length > 0 && <details className="mt-3 rounded-md border p-3" open>
                <summary className="cursor-pointer text-sm font-medium">Recorded titles and medals ({judoPodiums.length})</summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {judoPodiums.map(({ fight, event, medal }) => <li key={fight.id}>
                    <Link className="text-primary hover:underline" to={`/fights/${fight.id}`}>
                      {[event?.name, fight.weight_class, fight.statistics?.judo?.shared_win ? 'Joint gold' : medal].filter(Boolean).join(' · ')}
                    </Link>
                  </li>)}
                </ul>
              </details>}
              {fightsLoading || olympicEventsLoading ? <Skeleton className="mt-3 h-24 rounded-lg" />
                : judoCareer.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No verified bouts available.</p>
                : <ul className="mt-2 divide-y divide-border/40">
                  {judoCareer.map(({ fight, event, opponent, medal }) => (
                    <li key={fight.id} className="py-2 text-sm">
                      <Link className="font-medium text-primary hover:underline" to={`/fights/${fight.id}`}>
                        {fight.statistics?.judo?.no_winner ? 'Double disqualification' : fight.statistics?.judo?.shared_win ? 'Joint win' : /walkover|fusen.gachi/i.test(fight.method ?? '') ? 'Walkover' : fight.winner_id === profile.id ? 'Won' : fight.winner_id ? 'Lost' : 'Outcome unlisted'} vs. {opponent}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {[event?.date?.slice(0, 10), event?.name, medal ?? fight.card_section, fight.weight_class, fight.method, fight.finish_time]
                          .filter(Boolean).join(' · ')}
                      </p>
                      {(fight.fighter_a_score != null || fight.fighter_b_score != null) && <p className="text-xs">
                        {fight.fighter_a_name} {fight.fighter_a_score ?? '—'} · {fight.fighter_b_name} {fight.fighter_b_score ?? '—'}
                      </p>}
                      {fight.statistics?.judo?.penalties?.some(Boolean) && <p className="text-xs text-muted-foreground">
                        {fight.statistics.judo.penalties.map((penalty, side) =>
                          penalty && `${side ? fight.fighter_b_name : fight.fighter_a_name} · ${penalty}`).filter(Boolean).join(' · ')}
                      </p>}
                      {fight.statistics?.judo?.actions?.length > 0 && <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-primary">Scoring and techniques</summary>
                        <ol className="mt-1 space-y-1">
                          {fight.statistics.judo.actions.map((action, index) => <li key={index}>
                            {[action.elapsed, action.side === 0 ? fight.fighter_a_name : fight.fighter_b_name,
                              action.call, action.technique, action.holdDuration != null && `${action.holdDuration}s hold`]
                              .filter(Boolean).join(' · ')}
                          </li>)}
                        </ol>
                      </details>}
                    </li>
                  ))}
                </ul>}
            </section>
          )}
          {titleFightWins.length > 0 && (
            <section className="rounded-xl border border-border/40 bg-card/40 p-4">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Recorded Title Fight Wins</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {titleFightWins.map(fight => (
                  <li key={fight.id}><Link className="text-primary hover:underline" to={`/fights/${fight.id}`}>
                    {fight.weight_class ? `${fight.weight_class} · ` : ''}
                    {fight.fighter_a_name} vs. {fight.fighter_b_name}
                  </Link></li>
                ))}
              </ul>
            </section>
          )}
          {profile.biography ? (
            <div className="rounded-xl border border-border/40 bg-card/40 p-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Biography</p>
                {profile.sources?.wikipedia && <SourceLabel source="wikipedia" />}
              </div>
              <p className="text-sm leading-relaxed text-foreground/80">{profile.biography}</p>
            </div>
          ) : !olympicWrestler && (
            <NoLiveData message="Biography not available from any connected source." />
          )}
        </div>
      )}

      {/* Fights */}
      {activeTab === 'fights' && (
        <div className="space-y-2">
          {fights.length === 0 ? (
            <NoLiveData message="No fight records in database for this fighter." />
          ) : fights.map(fight => {
            const isA = fight.fighter_a_id ? fight.fighter_a_id === profile.id : fight.fighter_a_name === decodedName;
            const opponent = isA ? fight.fighter_b_name : fight.fighter_a_name;
            const sharedWin = Boolean(fight.statistics?.judo?.shared_win);
            const won = sharedWin || (fight.winner_id ? fight.winner_id === profile.id : fight.winner_name === decodedName);
            const lost = Boolean(fight.winner_id || fight.winner_name) && !won;
            return (
              <Link key={fight.id} to={`/fights/${fight.id}`}
                className="flex items-center gap-3 p-3 rounded-xl border border-border/40 bg-card/40 hover:border-primary/30 transition-all">
                <span className={cn('text-xs font-bold uppercase w-6 text-center',
                  won && 'text-green-400', lost && 'text-red-400', !fight.winner_name && 'text-muted-foreground')}>
                  {fight.statistics?.judo?.no_winner ? 'DQ' : sharedWin ? 'Joint W' : won ? 'W' : lost ? 'L' : fight.status === 'scheduled' ? 'vs' : '—'}
                </span>
                <div className="flex-1">
                  <p className="text-sm font-semibold">{opponent}</p>
                  {judoka && judoEvents.has(fight.event_id) && <p className="text-xs text-muted-foreground">
                    {[judoEvents.get(fight.event_id).date?.slice(0, 10), judoEvents.get(fight.event_id).name, fight.weight_class].filter(Boolean).join(' · ')}
                  </p>}
                  {fight.method && <p className="text-xs text-muted-foreground">
                    {fight.method}{fight.finish_round != null && ` · R${fight.finish_round}`}
                  </p>}
                </div>
                <DisciplineBadge discipline={fight.discipline} />
              </Link>
            );
          })}
        </div>
      )}

      {/* News */}
      {activeTab === 'news' && (
        <div className="space-y-3">
          {newsLoading ? (
            [...Array(4)].map((_, i) => <Skeleton key={i} className="h-20 rounded-xl" />)
          ) : news.length > 0 ? (
            news.map((a, i) => <NewsCard key={i} article={a} />)
          ) : newsFetched ? (
            <NoLiveData message="No live data available. News search returned no results." />
          ) : null}
        </div>
      )}

      {/* Videos */}
      {activeTab === 'videos' && (
        <div className="grid grid-cols-2 gap-3">
          {videosLoading ? (
            [...Array(4)].map((_, i) => <Skeleton key={i} className="aspect-video rounded-xl" />)
          ) : videos.length > 0 ? (
            videos.map((v, i) => <VideoCard key={i} video={v} />)
          ) : videosFetched ? (
            <div className="col-span-2">
              <NoLiveData message="No live data available. Video search returned no results." />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

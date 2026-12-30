import FloWrestlingLinks from '@/components/shared/FloWrestlingLinks';
import { useState, useEffect, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { ArrowLeft, Zap, Shield, Target, Crown, Radio, Send, Clock, Swords } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import FighterAvatar from '@/components/shared/FighterAvatar';
import DisciplineBadge from '@/components/shared/DisciplineBadge';
import StatusBadge from '@/components/shared/StatusBadge';
import BoutStatistics from '@/components/shared/BoutStatistics';
import UfcLiveTicker from '@/components/shared/UfcLiveTicker';
import WrestlingLiveTicker, { WrestlingPostBoutTicker } from '@/components/shared/WrestlingLiveTicker';
import OlympicMatchStats from '@/components/shared/OlympicMatchStats';
import { olympicDivision } from '@/lib/olympicWrestling';
import { fightOutcome } from '@/lib/fightOutcome';
import { motion, AnimatePresence } from 'framer-motion';

const EVENT_TYPE_STYLES = {
  strike: { color: 'text-orange-400', bg: 'bg-orange-500/10 border-orange-500/20', icon: Zap },
  takedown: { color: 'text-blue-400', bg: 'bg-blue-500/10 border-blue-500/20', icon: Shield },
  submission_attempt: { color: 'text-purple-400', bg: 'bg-purple-500/10 border-purple-500/20', icon: Target },
  knockdown: { color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/20', icon: Zap },
  cut: { color: 'text-red-300', bg: 'bg-red-500/5 border-red-500/15', icon: Zap },
  point_deduction: { color: 'text-yellow-400', bg: 'bg-yellow-500/10 border-yellow-500/20', icon: Shield },
  round_start: { color: 'text-muted-foreground', bg: 'bg-muted/30 border-border/40', icon: Clock },
  round_end: { color: 'text-muted-foreground', bg: 'bg-muted/30 border-border/40', icon: Clock },
  fight_end: { color: 'text-primary', bg: 'bg-primary/10 border-primary/20', icon: Crown },
  other: { color: 'text-foreground/70', bg: 'bg-card/50 border-border/40', icon: Radio },
};

function CommentaryTicker({ events }) {
  const bottomRef = useRef(null);
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [events.length]);

  return (
    <div role="log" aria-label="Fight updates" className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
      <AnimatePresence initial={false}>
        {events.map((ev) => {
          const style = EVENT_TYPE_STYLES[ev.type] || EVENT_TYPE_STYLES.other;
          const Icon = style.icon;
          return (
            <motion.div
              key={ev.id}
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              className={cn('flex items-start gap-3 p-3 rounded-xl border', style.bg)}
            >
              <div className={cn('mt-0.5 shrink-0 w-7 h-7 rounded-lg flex items-center justify-center', style.bg)}>
                <Icon className={cn('w-3.5 h-3.5', style.color)} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5">
                  {ev.round && <span className="text-[10px] font-bold text-muted-foreground uppercase">R{ev.round}{ev.time && ` · ${ev.time}`}</span>}
                  {ev.fighter_name && <span className={cn('text-[10px] font-bold uppercase tracking-wide', style.color)}>{ev.fighter_name}</span>}
                </div>
                <p className="text-sm leading-snug text-foreground/90">{ev.description}</p>
              </div>
              <span className="text-[9px] text-muted-foreground shrink-0 mt-1">
                {format(parseISO(ev.created_date), 'HH:mm')}
              </span>
            </motion.div>
          );
        })}
      </AnimatePresence>
      <div ref={bottomRef} />
    </div>
  );
}

function AddCommentaryForm({ fight }) {
  const fightId = fight.id;
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [round, setRound] = useState(1);
  const [time, setTime] = useState('');
  const [type, setType] = useState('other');
  const [fighter, setFighter] = useState('');

  const createMutation = useMutation({
    mutationFn: (data) => base44.entities.FightEvent.create(data),
    onSuccess: () => { qc.invalidateQueries(['fight-events', fightId]); setText(''); setTime(''); },
  });
  const maxRounds = fight.rounds || 5;
  const canPost = text.trim() && text.trim().length <= 500
    && Number.isInteger(round) && round >= 1 && round <= maxRounds && !createMutation.isPending;

  return (
    <form onSubmit={e => {
      e.preventDefault();
      if (canPost) createMutation.mutate({ fight_id: fightId, round, time: time.trim() || null, type, fighter_name: fighter || null, description: text.trim() });
    }} className="rounded-xl border border-border/60 bg-card/60 p-4 space-y-3">
      <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Post an Observed Fight Update</p>
      <div className="flex gap-2">
        <select aria-label="Update type" value={type} onChange={e => setType(e.target.value)} className="flex-1 bg-background border border-border/60 rounded-lg px-3 py-2 text-sm">
          {Object.keys(EVENT_TYPE_STYLES).map(t => <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>)}
        </select>
        <input aria-label="Round" value={round} onChange={e => setRound(Number(e.target.value))} type="number" min={1} max={maxRounds} placeholder="Rnd" className="w-16 bg-background border border-border/60 rounded-lg px-3 py-2 text-sm" />
        <input aria-label="Round clock, minutes and seconds" value={time} onChange={e => setTime(e.target.value)} placeholder="2:34" className="w-20 bg-background border border-border/60 rounded-lg px-3 py-2 text-sm" />
      </div>
      <select aria-label="Fighter" value={fighter} onChange={e => setFighter(e.target.value)} className="w-full bg-background border border-border/60 rounded-lg px-3 py-2 text-sm">
        <option value="">Fighter optional</option>
        <option>{fight.fighter_a_name}</option>
        <option>{fight.fighter_b_name}</option>
      </select>
      <div className="flex gap-2">
        <textarea aria-label="Update text" maxLength={500} value={text} onChange={e => setText(e.target.value)} placeholder="Describe what just happened..." rows={2} className="flex-1 bg-background border border-border/60 rounded-lg px-3 py-2 text-sm resize-none" />

      </div>
      {createMutation.isError && <p role="alert" className="text-sm text-red-400">The update couldn’t be posted. Check access and try again.</p>}
      <button type="submit"
        disabled={!canPost}
        className="w-full py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2"
      >
        <Send className="w-4 h-4" /> {createMutation.isPending ? 'Posting…' : 'Post update'}
      </button>
    </form>
  );
}

export default function FightDetail() {
  const { id } = useParams();
  const [isAdmin, setIsAdmin] = useState(false);

  const { data: fight, dataUpdatedAt: fightUpdatedAt, isPending: fightLoading } = useQuery({
    queryKey: ['fight', id],
    queryFn: () => base44.entities.Fight.filter({ id }, 'order', 1).then(([row]) => row ?? null),
    refetchInterval: query => ['scheduled', 'live'].includes(query.state.data?.status) ? 30000 : false,
  });

  const { data: event } = useQuery({
    queryKey: ['event', fight?.event_id],
    enabled: Boolean(fight?.event_id),
    queryFn: () => base44.entities.Event.filter({ id: fight.event_id }, '-date', 1).then(([row]) => row ?? null),
  });
  const { data: fighters = [] } = useQuery({
    queryKey: ['fight-fighters', fight?.fighter_a_id, fight?.fighter_b_id, fight?.fighter_a_name, fight?.fighter_b_name],
    enabled: Boolean(fight),
    queryFn: () => Promise.all(['a', 'b'].map(async corner => {
      const id = fight[`fighter_${corner}_id`];
      const name = fight[`fighter_${corner}_name`];
      const [row] = await base44.entities.Fighter.filter(id ? { id } : { name }, 'name', 1);
      return row;
    })),
  });
  const cardTime = Date.parse(event?.early_prelims_at || event?.prelims_at || event?.date);
  const isEventWindow = () => {
    const sinceCardStart = Math.max(Date.now(), fightUpdatedAt) - cardTime;
    return sinceCardStart >= -15 * 60000 && sinceCardStart < 8 * 3600000;
  };
  const watchUpdates = fight?.status === 'live'
    || (fight?.status === 'scheduled' && isEventWindow());
  const { data: fightEvents = [], isError: tickerError } = useQuery({
    queryKey: ['fight-events', id],
    queryFn: () => base44.entities.FightEvent.filter({ fight_id: id }, '-created_date', 200),
    refetchInterval: query => {
      if (fight?.status === 'live') return 5000;
      if (fight?.status === 'scheduled') return isEventWindow() ? 5000 : 30000;
      return fight?.status === 'completed' && isEventWindow()
        && !query.state.data?.some(entry => entry.type === 'fight_end') ? 5000 : false;
    },
  });
  const wrestlingMatch = Boolean(fight?.statistics?.wrestling);
  const { data: olympicMeetings = [] } = useQuery({
    queryKey: ['olympic-meetings', fight?.fighter_a_id, fight?.fighter_b_id],
    enabled: wrestlingMatch && Boolean(fight?.fighter_a_id && fight?.fighter_b_id),
    queryFn: async () => (await Promise.all([
      base44.entities.Fight.filter({ fighter_a_id: fight.fighter_a_id, fighter_b_id: fight.fighter_b_id }),
      base44.entities.Fight.filter({ fighter_a_id: fight.fighter_b_id, fighter_b_id: fight.fighter_a_id }),
    ])).flat().filter(match => match.statistics?.wrestling && match.status === 'completed'),
  });

  useEffect(() => {
    base44.auth.me().then(u => setIsAdmin(u?.role === 'admin')).catch(() => {});
  }, []);

  if (fightLoading) return <p className="text-muted-foreground">Loading fight…</p>;

  if (!fight) return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <Swords className="w-12 h-12 text-muted-foreground/30" />
      <p className="text-muted-foreground">Fight not found</p>
      <Link to="/" className="text-primary text-sm hover:underline">← Back to schedule</Link>
    </div>
  );

  if (fight.statistics?.judo?.pairing_correction_source) return (
    <div className="flex flex-col items-center justify-center gap-4 py-24">
      <p className="text-muted-foreground">This pairing was entered in error.</p>
      <a href={fight.statistics.judo.pairing_correction_source} target="_blank" rel="noreferrer"
        className="text-sm text-primary underline">View the archived bracket</a>
    </div>
  );

  const [fighterA, fighterB] = fighters;
  const isCompleted = fight.status === 'completed';
  const isLive = fight.status === 'live';
  const isResultsFeed = fight.card_source_url?.startsWith('https://www.ufcalendar.com/events/');
  const isUfc = event?.organization?.toUpperCase() === 'UFC'
    || fight.card_source_url?.startsWith('https://www.ufcalendar.com/events/ufc-');
  const liveEvent = /^https:\/\/www\.ufcalendar\.com\/events\/(ufc-[a-z0-9-]+)$/.exec(fight.card_source_url ?? '')?.[1];
  const showLiveTicker = import.meta.env.VITE_UFC_LIVE_ENABLED === 'true' && liveEvent && watchUpdates
    && !isCompleted && !fightEvents.some(entry => entry.type === 'fight_end');
  const showWrestlingLive = import.meta.env.VITE_WRESTLING_LIVE_ENABLED === 'true' && fight.discipline === 'Wrestling'
    && (isLive || fight.status === 'scheduled' && Math.abs(Date.now() - cardTime) < 36 * 3600000)
    && !fightEvents.some(entry => entry.type === 'fight_end');
  const judoEventSource = fight.discipline === 'Judo'
    ? /^(https:\/\/ijf\.org\/events\/[a-z0-9_]+)(?:\/draw)?$/.exec(fight.card_source_url ?? '')?.[1]
    : null;
  const showJudoLive = import.meta.env.VITE_JUDO_LIVE_ENABLED === 'true' && fight.discipline === 'Judo'
    && !isCompleted && (isLive || watchUpdates)
    && !fightEvents.some(entry => entry.type === 'fight_end');
  const outcome = fightOutcome(fight);
  const postBoutDetails = isCompleted ? fight.statistics?.wrestling?.score_details : null;
  const hasRecordedActions = Boolean(postBoutDetails?.reported_actions?.length || postBoutDetails?.scorecard_actions?.length);
  const aWon = outcome?.corner === 'a';
  const bWon = outcome?.corner === 'b';
  const sectionStartsAt = ({
    main: event?.main_card_at, prelims: event?.prelims_at, early_prelims: event?.early_prelims_at,
  })[fight.card_section];

  return (
    <div className="space-y-6 pb-24 md:pb-8 max-w-2xl mx-auto">
      {/* Back */}
      <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors">
        <ArrowLeft className="w-4 h-4" /> Back
      </Link>

      {/* Event badge */}
      {event && (
        <div className="flex items-center gap-2 flex-wrap">
          <DisciplineBadge discipline={fight.discipline} />
          <span className="text-sm text-muted-foreground">{event.organization ? `${event.organization} · ` : ''}{event.name}</span>
          {event.date && <span className="text-xs text-muted-foreground">· {format(parseISO(event.date), 'MMM d, yyyy')}</span>}
          <StatusBadge status={fight.status} />
        </div>
      )}
      <FloWrestlingLinks event={event} />
      {fight.status === 'scheduled' && sectionStartsAt && (
        <p className="text-sm text-muted-foreground">
          Card section starts {format(parseISO(sectionStartsAt), 'MMM d · h:mm a')}
        </p>
      )}

      {/* Title fight / main event banners */}
      {fight.is_title_fight && (
        <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
          <Crown className="w-4 h-4 text-amber-400" />
          <span className="text-sm font-bold text-amber-400">TITLE FIGHT — {fight.weight_class}</span>
        </div>
      )}

      {/* Matchup Hero */}
      <div className={cn(
        "rounded-2xl border p-6 md:p-8",
        isLive ? "border-red-500/30 bg-red-500/5" : "border-border/60 bg-card/50"
      )}>
        {isLive && (
          <div className="flex items-center justify-center gap-2 mb-4">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            <span className="text-xs font-bold text-red-400 uppercase tracking-widest">Live Now</span>
          </div>
        )}
        <div className="flex items-center gap-4">
          {/* Fighter A */}
          <div className={cn("flex-1 flex flex-col items-center gap-3 text-center", bWon && "opacity-40")}>
            <FighterAvatar fighter={fighterA || { name: fight.fighter_a_name }} size="xl" officialUfc={isUfc} />
            {aWon && <Crown className="w-5 h-5 text-amber-400" />}
            <div>
              <p className={cn("font-heading text-lg md:text-2xl font-bold uppercase tracking-wide leading-tight", aWon && "text-primary")}>
                {fighterA ? <Link className="hover:underline" to={`/fighters/${encodeURIComponent(fighterA.name)}?id=${encodeURIComponent(fighterA.id)}`}>{fighterA.name}</Link> : fight.fighter_a_name}
              </p>
              {fighterA && <p className="text-sm text-muted-foreground mt-0.5">{fighterA.wins}-{fighterA.losses}{fighterA.draws ? `-${fighterA.draws}` : ''}</p>}
              {fighterA?.nationality && <p className="text-xs text-muted-foreground">{fighterA.nationality}</p>}
            </div>
          </div>

          {/* VS / Result */}
          <div className="flex flex-col items-center shrink-0 gap-2">
            {outcome ? (
              <div className="text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wider mb-1">{outcome.label}</p>
                {outcome.corner && <p className="font-heading text-sm font-bold text-primary uppercase">{fight[`fighter_${outcome.corner}_name`]?.split(' ').pop()}</p>}
                {fight.method && fight.method.toLowerCase() !== outcome.label.toLowerCase() && <p className="text-xs text-muted-foreground mt-1">{fight.method}</p>}
                {(fight.finish_round || fight.finish_time) && (
                  <p className="text-xs text-muted-foreground">
                    {[fight.finish_round && `R${fight.finish_round}`, fight.finish_time].filter(Boolean).join(' · ')}
                    {fight.statistics?.judo?.regulation_time_source && ' (end of regulation)'}
                    {fight.statistics?.judo?.duration_basis && ' (calculated)'}
                  </p>
                )}
              </div>
            ) : (
              <span className="font-heading text-2xl font-bold text-muted-foreground/50">VS</span>
            )}
            <span className="text-xs text-muted-foreground">{fight.rounds}R · {fight.weight_class}</span>
          </div>

          {/* Fighter B */}
          <div className={cn("flex-1 flex flex-col items-center gap-3 text-center", aWon && "opacity-40")}>
            <FighterAvatar fighter={fighterB || { name: fight.fighter_b_name }} size="xl" officialUfc={isUfc} />
            {bWon && <Crown className="w-5 h-5 text-amber-400" />}
            <div>
              <p className={cn("font-heading text-lg md:text-2xl font-bold uppercase tracking-wide leading-tight", bWon && "text-primary")}>
                {fighterB ? <Link className="hover:underline" to={`/fighters/${encodeURIComponent(fighterB.name)}?id=${encodeURIComponent(fighterB.id)}`}>{fighterB.name}</Link> : fight.fighter_b_name}
              </p>
              {fighterB && <p className="text-sm text-muted-foreground mt-0.5">{fighterB.wins}-{fighterB.losses}{fighterB.draws ? `-${fighterB.draws}` : ''}</p>}
              {fighterB?.nationality && <p className="text-xs text-muted-foreground">{fighterB.nationality}</p>}
            </div>
          </div>
        </div>

        {/* Scorecards */}
        {isCompleted && !wrestlingMatch && (fight.fighter_a_score || fight.fighter_b_score) && (
          <div className="mt-4 pt-4 border-t border-border/40">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground text-center mb-2">
              {fight.statistics?.wrestling?.score_format === 'periods' ? 'Points by period'
                : (fight.statistics?.wrestling || fight.discipline === 'Judo') ? 'Match score' : "Judges' Scorecards"}
            </p>
            <div className="flex justify-center gap-8 text-center">
              <div>
                <p className="text-lg font-bold">{fight.fighter_a_score}</p>
                <p className="text-xs text-muted-foreground">{fight.fighter_a_name}</p>
              </div>
              <div>
                <p className="text-lg font-bold">{fight.fighter_b_score}</p>
                <p className="text-xs text-muted-foreground">{fight.fighter_b_name}</p>
              </div>
            </div>
            {fight.statistics?.judo?.scorecard_source && (
              <a href={fight.statistics.judo.scorecard_source} target="_blank" rel="noreferrer"
                className="mt-2 block text-center text-xs text-primary underline">Scorecard source</a>
            )}
          </div>
        )}
      </div>

      {/* Fighter Stats Comparison */}
      {(fighterA || fighterB) && (
        <div className="rounded-xl border border-border/60 bg-card/50 p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">Stats Comparison</p>
          <div className="space-y-3">
            {[
              { label: 'Wins', a: fighterA?.wins, b: fighterB?.wins },
              { label: 'Losses', a: fighterA?.losses, b: fighterB?.losses },
              { label: 'Ranking', a: fighterA?.ranking, b: fighterB?.ranking },
              { label: 'Height (cm)', a: fighterA?.height_cm, b: fighterB?.height_cm },
              { label: 'Reach (cm)', a: fighterA?.reach_cm, b: fighterB?.reach_cm },
              { label: 'Listed weight (lb)', a: fighterA?.profile_weight_lbs, b: fighterB?.profile_weight_lbs },
            ].filter(s => s.a != null || s.b != null).map(({ label, a, b }) => (
              <div key={label} className="flex items-center gap-3">
                <span className="text-sm font-bold w-14 text-right">{a ?? '—'}</span>
                <div className="flex-1 text-center text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
                <span className="text-sm font-bold w-14">{b ?? '—'}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {isCompleted && fight.statistics?.judo?.finish_method && fight.statistics.judo.finish_method !== fight.method && (
        <p className="text-sm text-muted-foreground">
          {fight.statistics.judo.finish_method}
        </p>
      )}

      {isCompleted && fight.statistics?.judo?.penalties?.some(Boolean) && (
        <section className="rounded-xl border border-border/60 p-4" aria-label="Judo penalties">
          <h2 className="text-sm font-semibold">Recorded penalties</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {[fight.fighter_a_name, fight.fighter_b_name].map((name, i) => (
              <li key={name}>{name} · {fight.statistics.judo.penalties[i] ?? '—'}</li>
            ))}
          </ul>
          <a href={fight.statistics.judo.penalties_source ?? fight.statistics.judo.source} target="_blank" rel="noreferrer"
            className="mt-2 inline-block text-xs text-primary underline">Penalty source</a>
        </section>
      )}
      {isCompleted && Boolean(fight.statistics?.judo?.actions?.length) && (
        <section className="rounded-xl border border-border/60 p-4" aria-label="Judo bout timeline">
          <h2 className="text-sm font-semibold">Recorded bout actions</h2>
          <ol className="mt-2 space-y-2 text-sm">
            {fight.statistics.judo.actions.map(({ elapsed, side, call, technique, holdDuration }, index) => (
              <li key={index} className="flex gap-3">
                {elapsed && <span className="tabular-nums text-muted-foreground">{elapsed}</span>}
                <span>{side === 0 ? fight.fighter_a_name : fight.fighter_b_name} · {call}{technique && ` · ${technique}`}{holdDuration != null && ` · ${holdDuration}s hold`}</span>
              </li>
            ))}
          </ol>
          <a href={fight.statistics.judo.contest_report} target="_blank" rel="noreferrer"
            className="mt-2 inline-block text-xs text-primary underline">Bout action source</a>
        </section>
      )}
      {isCompleted && fight.statistics?.judo?.statistics_source && (
        !fight.statistics.judo.actions?.length ||
        fight.statistics.judo.statistics_source !== fight.statistics.judo.contest_report
      ) && (
        <a href={fight.statistics.judo.statistics_source} target="_blank" rel="noreferrer"
          className="text-xs text-muted-foreground hover:underline">Score and timing source</a>
      )}
      {fight.statistics?.judo?.pairing_review_source && (
        <p className="text-xs text-muted-foreground">
          This pairing conflicts with the archived results.{' '}
          <a href={fight.statistics.judo.pairing_review_source} target="_blank" rel="noreferrer"
            className="underline">View archive</a>
        </p>
      )}
      {isCompleted && fight.statistics?.judo?.regulation_time_source && (
        <a href={fight.statistics.judo.regulation_time_source} target="_blank" rel="noreferrer"
          className="text-xs text-muted-foreground hover:underline">Historical bout duration rules</a>
      )}
      {isCompleted && <BoutStatistics statistics={fight.statistics} names={[fight.fighter_a_name, fight.fighter_b_name]} />}
      {isResultsFeed && <a className="text-xs text-muted-foreground hover:underline"
        href={fight.card_source_url} target="_blank" rel="noreferrer">Card and result source · UFCalendar</a>}
      {['wikipedia', 'official_org', 'sports_db'].includes(fight.result_source_type) && fight.result_source_url && <a
        className="text-xs text-muted-foreground hover:underline" href={fight.result_source_url}
        target="_blank" rel="noreferrer">Result source</a>}
      {!fight.result_source_url && fight.card_source_type === 'wikipedia' && fight.card_source_url && <a
        className="text-xs text-muted-foreground hover:underline" href={fight.card_source_url}
        target="_blank" rel="noreferrer">Matchup source · Wikipedia</a>}

      {/* Live Commentary Section */}
      <section>
        <div className="flex items-center gap-2 mb-3">
          <Radio className={cn("w-4 h-4", isLive ? "text-red-400" : "text-muted-foreground")} />
          <h2 className="font-heading text-lg font-bold uppercase tracking-wide">
            {(showWrestlingLive || showJudoLive || wrestlingMatch || judoEventSource) ? 'Match Updates' : isResultsFeed ? 'Fight Updates' : isLive ? 'Live Commentary' : 'Fight Commentary'}
          </h2>
          {isLive && <span className="text-[10px] font-bold bg-red-500/20 text-red-400 px-2 py-0.5 rounded-full border border-red-500/30 animate-pulse">LIVE</span>}
        </div>

        {tickerError && <p role="status" className="mb-2 text-sm text-muted-foreground">Fight updates are temporarily unavailable.</p>}
        {showLiveTicker && <UfcLiveTicker event={liveEvent} fight={fight.id}
          names={[fight.fighter_a_name, fight.fighter_b_name]} />}
        {!isCompleted && judoEventSource && <a href={`${judoEventSource}/contests`} target="_blank" rel="noreferrer"
          className="mb-3 inline-block text-sm text-primary underline">Official IJF contest centre</a>}
        {showJudoLive && <WrestlingLiveTicker fight={fight.id} discipline="judo"
          names={[fight.fighter_a_name, fight.fighter_b_name]} />}
        {showWrestlingLive && <WrestlingLiveTicker fight={fight.id}
          names={[fight.fighter_a_name, fight.fighter_b_name]} />}
        {wrestlingMatch && isCompleted && <OlympicMatchStats fight={fight} division={olympicDivision(event)}
          earlierMatches={olympicMeetings.filter(match => match.id !== fight.id)} />}
        {hasRecordedActions && <WrestlingPostBoutTicker details={postBoutDetails}
          names={[fight.fighter_a_name, fight.fighter_b_name]} />}
        {fightEvents.length > 0 ? (
          <CommentaryTicker events={[...fightEvents].reverse()} />
        ) : !(wrestlingMatch && isCompleted) && !showLiveTicker && !showWrestlingLive && !showJudoLive && (
          <div className="flex flex-col items-center justify-center py-10 gap-2 rounded-xl border border-border/40 bg-card/30">
            <Radio className="w-8 h-8 text-muted-foreground/20" />
            <p className="text-sm text-muted-foreground">{isResultsFeed
              ? 'Confirmed results appear after the next catalog refresh.'
              : judoEventSource && !isCompleted ? 'Check the official contest centre for updates.'
                : watchUpdates ? 'Waiting for fight updates.' : 'No commentary recorded for this fight.'}</p>
          </div>
        )}

        {/* Admin commentary input */}
        {isAdmin && event && !isUfc && !isResultsFeed && (
          <div className="mt-4">
            <AddCommentaryForm key={id} fight={fight} />
          </div>
        )}
      </section>
    </div>
  );
}

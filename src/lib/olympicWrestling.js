export const olympicStyles = ["Men's freestyle", "Women's freestyle", "Men's Greco-Roman"];

export function olympicDivision(event) {
  if (event?.organization !== 'Olympics' || event.discipline !== 'Wrestling') return null;
  const match = /^(.*?) (\d{4}) · (.+?) (\+?\d+ kg)(?: Medal Bouts)?$/i.exec(event.name);
  if (!match) return null;
  const [, city, year, label, weight] = match;
  const style = olympicStyles.find(value => value.toLowerCase() === label.toLowerCase());
  return style ? { city, year, style, weight } : null;
}

export function worldsDivision(event) {
  if (event?.organization !== 'UWW' || event.discipline !== 'Wrestling') return null;
  const match = /^(\d{4}) UWW Worlds · (.+?) (\d+ kg)$/i.exec(event.name);
  if (!match) return null;
  const [, year, label, weight] = match;
  const style = olympicStyles.find(value => value.toLowerCase() === label.toLowerCase());
  return style ? { city: event.location?.split(',')[0] ?? 'World Championships', year, style, weight } : null;
}

export function olympicAppearances(athleteId, fights, events, standings = {}, readDivision = olympicDivision) {
  const eventMap = new Map(events.map(event => [event.id, event]));
  const entries = new Map();
  const byStyle = new Map();
  let wins = 0;
  let losses = 0;
  for (const fight of fights) {
    const event = eventMap.get(fight.event_id);
    const division = readDivision(event);
    if (!division || fight.status !== 'completed') continue;
    const side = fight.fighter_a_id === athleteId ? 'a' : fight.fighter_b_id === athleteId ? 'b' : null;
    if (!side || !fight.winner_id) continue;
    const other = side === 'a' ? 'b' : 'a';
    const won = fight.winner_id === athleteId;
    const match = fight.statistics?.wrestling;
    const walkover = /walkover|forfeit/i.test(fight.method ?? '');
    const entry = entries.get(event.id) ?? {
      event, ...division, team: match?.[`team_${side}`],
      standing: standings[event.id]?.rows.find(row => row.id === athleteId),
      bouts: [],
    };
    entry.bouts.push({ ...fight, won, walkover, opponent: fight[`fighter_${other}_name`],
      ownScore: fight[`fighter_${side}_score`], opponentScore: fight[`fighter_${other}_score`] });
    entries.set(event.id, entry);
    const style = byStyle.get(division.style) ?? {
      name: division.style, wins: 0, losses: 0, walkovers: 0, falls: 0, technicalWins: 0,
      scored: 0, pointsFor: 0, pointsAgainst: 0, periodMatches: 0,
    };
    if (walkover) style.walkovers++;
    else {
      if (won) { wins++; style.wins++; } else { losses++; style.losses++; }
      if (won && /by fall/i.test(fight.method ?? '')) style.falls++;
      if (won && /technical superiority/i.test(fight.method ?? '')) style.technicalWins++;
      if (match?.score_format === 'periods') style.periodMatches++;
      const a = fight[`fighter_${side}_score`];
      const b = fight[`fighter_${other}_score`];
      if (match?.score_format === 'total' && /^\d+$/.test(a ?? '') && /^\d+$/.test(b ?? '')) {
        style.scored++;
        style.pointsFor += Number(a);
        style.pointsAgainst += Number(b);
      }
    }
    byStyle.set(division.style, style);
  }
  const appearances = [...entries.values()].sort((a, b) => b.event.date.localeCompare(a.event.date));
  for (const entry of appearances) entry.bouts.sort((a, b) => b.order - a.order);
  return { appearances, styles: [...byStyle.values()], wins, losses, games: new Set(appearances.map(a => a.year)).size,
    medals: appearances.map(appearance => appearance.standing?.medal).filter(Boolean) };
}

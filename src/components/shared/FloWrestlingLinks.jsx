const invitationalPrefix = '2026 National Duals Invitational · ';
const invitational = 'https://www.flowrestling.org/events/2LBNVQBXGnl0QFbl';
const openingDuals = {
  'Rutgers vs. Oklahoma': '33DvzmgAP0ZmWYUwEB',
  'Minnesota vs. Iowa State': '33DmAoinZnpAY4Na7Q',
  'Virginia Tech vs. Wyoming': '33Dhx7qrUpuOQdsWS5',
  'Arizona State vs. Little Rock': '33DalepH0W0wGCwJMO',
  'NC State vs. Maryland': '33Df98ALrWypugYIRI',
  'Oklahoma State vs. Pitt': '33D09byi9MHnAfuDEV',
  'Missouri vs. North Carolina': '33DkmcfYN4aJPfyG4d',
  'Stanford vs. Ohio State': '33DyGXNketRODmdDmP',
};
const dualResults = {
  'NCAA Wrestling · Penn State 35–6 Lehigh': [
    ['Dual Tracker results', 'https://www.flowrestling.org/events/2AGmflbN2YrMHPZv/dual-tracker'],
    ['Bout-by-bout recap', 'https://www.flowrestling.org/articles/16540158-penn-state-wrestling-lehigh-live-updates-results-news'],
  ],
  'NCAA Wrestling · Minnesota 31–10 SIUE': [
    ['Dual results', 'https://www.flowrestling.org/events/16463504-siue-minnesota/results'],
  ],
};

export default function FloWrestlingLinks({ event, overview = false }) {
  const name = event?.name ?? '';
  const dual = name.startsWith(invitationalPrefix) ? openingDuals[name.slice(invitationalPrefix.length)] : null;
  const links = overview ? [
    ['College wrestling scores', 'https://www.flowrestling.org/college/results'],
  ] : event?.organization !== 'NCAA' ? [] : dual ? [
    ['Dual Tracker scores', `${invitational}/dual-tracker?dual=${dual}`],
    ['Tournament brackets', `${invitational}/brackets`],
  ] : Object.hasOwn(dualResults, name) ? dualResults[name] : [];

  if (!links.length) return null;
  return <nav aria-label="FloWrestling scores and results" className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
    {links.map(([label, url]) => <a key={url} href={url} target="_blank" rel="noopener noreferrer"
      className="text-primary underline underline-offset-4">
      FloWrestling · {label}
    </a>)}
  </nav>;
}

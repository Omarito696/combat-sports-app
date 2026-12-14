const actions = [
  [/^throw attempt(?:\s*[:–-]\s*(.+))?$/i, 'throw_attempt'],
  [/^submission attempt(?:\s*[:–-]\s*(.+))?$/i, 'submission_attempt'],
  [/^osae[- ]?komi attempt(?:\s*[:–-]\s*(.+))?$/i, 'osaekomi_attempt'],
  [/^osae[- ]?komi called(?:\s*[:–-]\s*(.+))?$/i, 'osaekomi_start'],
  [/^toketa(?:\s*[:–-]\s*(.+))?$/i, 'toketa'],
  [/^scoring throw\s*[:–-]\s*(.+)$/i, 'throw_scored'],
  [/^scoring hold\s*[:–-]\s*(.+)$/i, 'osaekomi_scored'],
  [/^submission finish\s*[:–-]\s*(.+)$/i, 'submission_finished'],
  [/^(ippon|waza-ari|yuko|shido|hansoku-make)$/i, null],
];

function isAllowed(url, prefixes) {
  const source = URL.parse(url ?? '');
  return source?.protocol === 'https:' && !source.username && !source.password && prefixes.some(prefix =>
    source.origin === prefix.origin &&
    (source.pathname === prefix.pathname || source.pathname.startsWith(prefix.pathname.replace(/\/$/, '') + '/')));
}

export function normalizeJudoTextSnapshot(snapshot, trustedSources) {
  if (!Array.isArray(snapshot?.bouts) || !Array.isArray(trustedSources) || !trustedSources.length) {
    throw new Error('Judo text commentary requires a trusted source list and a bout snapshot.');
  }
  const prefixes = trustedSources.map(source => {
    const url = URL.parse(source);
    if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error('Expected an HTTPS publisher or account path.');
    }
    return url;
  });
  return { bouts: snapshot.bouts.flatMap(bout => {
    if (!isAllowed(bout.source, prefixes) || !Array.isArray(bout.judoka) || bout.judoka.length !== 2 ||
        !bout.judoka.every(name => typeof name === 'string' && name.trim()) ||
        bout.judoka[0] === bout.judoka[1]) return [];
    const updates = Array.isArray(bout.updates) ? bout.updates : [];
    const sequence = new Map();
    for (const update of updates) {
      if (!Number.isInteger(update?.sequence) || update.sequence < 0 || !isAllowed(update.source, prefixes)) continue;
      const sideIndex = bout.judoka.indexOf(update.judoka);
      if (sideIndex === -1 || typeof update.text !== 'string') continue;
      for (const [pattern, kind] of actions) {
        const match = pattern.exec(update.text.trim());
        if (!match) continue;
        sequence.set(update.sequence, {
          side: sideIndex === 0 ? 'a' : 'b',
          kind,
          label: kind ? match[1] : match[0],
          clockRemaining: update.clockRemaining,
          holdDuration: update.holdDuration,
          source: update.source,
        });
        break;
      }
    }
    const result = isAllowed(bout.result?.source, prefixes) ? bout.result : null;
    if (bout.phase === 'finished' && !result) return [];
    return [{
      id: bout.id,
      updatedAt: bout.updatedAt,
      phase: bout.phase,
      clockRemaining: bout.clockRemaining,
      running: bout.running === true,
      goldenScore: bout.goldenScore === true,
      judoScore: bout.judoScore ?? {},
      result,
      actions: [...sequence].sort(([a], [b]) => a - b).map(([, action]) => action),
    }];
  }) };
}

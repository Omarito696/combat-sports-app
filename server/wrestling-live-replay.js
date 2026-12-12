import { readFileSync } from 'node:fs';

export function createWrestlingReplay(frames, now = Date.now) {
  if (!Array.isArray(frames) || frames.length === 0 || frames[0]?.atMs !== 0 ||
      frames.some((frame, index) => !Number.isSafeInteger(frame?.atMs) ||
        (index > 0 && frame.atMs <= frames[index - 1].atMs) ||
        (frame.bouts !== null && !Array.isArray(frame.bouts)))) {
    throw new Error('Replay requires ordered frames starting at 0 with bout snapshots or a null outage.');
  }
  const start = now();
  let index = 0;
  return async () => {
    const elapsed = now() - start;
    while (frames[index + 1]?.atMs <= elapsed) index++;
    const { atMs, bouts } = frames[index];
    if (bouts === null) throw new Error('Recorded feed outage.');
    return { bouts: bouts.map(bout => ({ ...bout, updatedAt: new Date(start + atMs).toISOString() })) };
  };
}

export function loadWrestlingReplay(path) {
  return createWrestlingReplay(JSON.parse(readFileSync(path, 'utf8')));
}

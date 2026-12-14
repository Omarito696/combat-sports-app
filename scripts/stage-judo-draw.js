import { readFileSync, writeFileSync } from 'node:fs';

const input = process.argv[2];
if (!input) throw new Error('Usage: node scripts/stage-judo-draw.js <draw.json> [--write]');
const archivePath = new URL('./data/judo.json', import.meta.url);
const archiveText = readFileSync(archivePath, 'utf8');
const archive = JSON.parse(archiveText);
const { eventSource, source, publishedAt, pairings } = JSON.parse(readFileSync(input, 'utf8'));
const event = archive.find(row => row.officialSource === eventSource && row.status === 'upcoming');
const drawUrl = URL.parse(source ?? '');
if (!event || !/^https:\/\/ijf\.org\/events\/[a-z0-9_]+$/.test(eventSource) ||
    drawUrl?.origin !== 'https://ijf.org' || drawUrl.pathname !== new URL(eventSource).pathname + '/draw') {
  throw new Error('The source must be the published IJF draw for a catalogued upcoming event.');
}
const published = Date.parse(publishedAt);
if (!Number.isFinite(published) || published > Date.now() ||
    (event.drawAt && published < Date.parse(event.drawAt)) ||
    (event.drawPublishedAt && published < Date.parse(event.drawPublishedAt))) {
  throw new Error('The draw timestamp is outside the valid publication window.');
}
if (!Array.isArray(pairings) || !pairings.length || event.bouts.some(bout => bout[5] != null || bout[11]?.shared_win)) {
  throw new Error('Expected a nonempty official draw for an event with no published results.');
}

const stages = new Set(['Round of 64', 'Round of 32', 'Round of 16', 'Quarterfinal', 'Semifinal', 'Gold medal match']);
const validAthlete = athlete => athlete && ['key', 'name', 'country', 'code'].every(field =>
  typeof athlete[field] === 'string' && athlete[field].trim().length > 0) && /^[A-Z]{3}$/.test(athlete.code);
const byKey = new Set();
const divisions = new Set();
const bouts = pairings.map(({ stage, weight, white, blue }) => {
  if (!stages.has(stage) || !/^(Men|Women)'s [+-]\d+ kg$/.test(weight ?? '') ||
      !validAthlete(white) || !validAthlete(blue)) {
    throw new Error('Each pairing needs a bracket round, division and two identified judoka.');
  }
  for (const athlete of [white, blue]) {
    const key = athlete.key;
    if (byKey.has(key)) throw new Error(`Duplicate draw assignment for ${athlete.name} in ${weight}`);
    byKey.add(key);
  }
  // Different pools in the same division can start on either side of a bye.
  divisions.add(weight);
  return [stage, white, blue, null, null, null, null, weight, null, null, false, { draw_source: source }];
});
if (!process.argv.includes('--write')) {
  console.log(`Validated ${bouts.length} pairings in ${divisions.size} divisions for ${event.name}.`);
} else {
  event.officialDraw = source;
  event.drawPublishedAt = publishedAt;
  event.bouts = bouts;
  const lines = archiveText.split('\n');
  const index = lines.findIndex(line => line.startsWith('{') &&
    JSON.parse(line.replace(/,$/, '')).officialSource === eventSource);
  if (index < 0) throw new Error('Cannot locate matching event in the judo archive.');
  lines[index] = JSON.stringify(event) + (lines[index].endsWith(',') ? ',' : '');
  writeFileSync(archivePath, lines.join('\n'));
  console.log(`Staged ${bouts.length} official pairings for ${event.name}.`);
}

import { readFileSync, writeFileSync } from 'node:fs';

const input = process.argv[2];
if (!input) throw new Error('Usage: node scripts/stage-judo-draw.js <draw-or-results.json> [--write]');
const archivePath = new URL('./data/judo.json', import.meta.url);
const archiveText = readFileSync(archivePath, 'utf8');
const archive = JSON.parse(archiveText);
const { eventSource, source, publishedAt, pairings, results } = JSON.parse(readFileSync(input, 'utf8'));
const event = archive.find(row => row.officialSource === eventSource && row.status === 'upcoming');
const isResults = Array.isArray(results);
const sourceUrl = URL.parse(source ?? '');
if (!event || !/^https:\/\/ijf\.org\/events\/[a-z0-9_]+$/.test(eventSource) ||
    sourceUrl?.origin !== 'https://ijf.org' || sourceUrl.username || sourceUrl.password ||
    sourceUrl.pathname !== new URL(eventSource).pathname + (isResults ? '/contests' : '/draw')) {
  throw new Error('The source must be the published IJF draw or contest results for a catalogued upcoming event.');
}
const published = Date.parse(publishedAt);
if (!Number.isFinite(published) || published > Date.now() ||
    (event.drawAt && published < Date.parse(event.drawAt)) ||
    (isResults && published < Date.parse(event.date + 'T00:00:00+14:00')) ||
    (isResults && event.resultsPublishedAt && published < Date.parse(event.resultsPublishedAt)) ||
    (!isResults && event.drawPublishedAt && published < Date.parse(event.drawPublishedAt))) {
  throw new Error('The source timestamp is outside the valid publication window.');
}
if (isResults ? !results.length || pairings !== undefined : !Array.isArray(pairings) || !pairings.length ||
    event.bouts.some(bout => bout[5] != null || bout[11]?.shared_win)) {
  throw new Error('Expected a nonempty verified contest batch or a draw before results are published.');
}

const stages = new Set(['Round of 64', 'Round of 32', 'Round of 16', 'Quarterfinal', 'Semifinal', 'Gold medal match']);
const validAthlete = athlete => athlete && ['key', 'name', 'country', 'code'].every(field =>
  typeof athlete[field] === 'string' && athlete[field].trim().length > 0) && /^[A-Z]{3}$/.test(athlete.code);
if (isResults) {
  stages.add('Repechage');
  stages.add('Bronze medal match');
}
const boutKey = ([stage, white, blue, , , , , weight]) =>
  JSON.stringify([stage, weight, ...[white.key, blue.key].sort()]);
const knownBouts = new Map(event.bouts.map(bout => [boutKey(bout), bout]));
const byKey = new Set();
const divisions = new Set();
const bouts = (isResults ? results : pairings).map(({ stage, weight, white, blue, winner, scores, method, finishTime }) => {
  if (!stages.has(stage) || !/^(Men|Women)'s [+-]\d+ kg$/.test(weight ?? '') ||
      !validAthlete(white) || !validAthlete(blue)) {
    throw new Error('Each pairing needs a bracket round, division and two identified judoka.');
  }
  if (white.key === blue.key) throw new Error('A judoka cannot face themselves.');
  divisions.add(weight);
  if (isResults) {
    if (![0, 1].includes(winner) || typeof method !== 'string' || !method.trim() ||
        (scores !== undefined && (!Array.isArray(scores) || scores.length !== 2 ||
          scores.some(score => score != null && typeof score !== 'string'))) ||
        (finishTime != null && !/^\d{1,3}:[0-5]\d$/.test(finishTime))) {
      throw new Error('Each result needs a winning corner and reported method. Check any scores and elapsed time.');
    }
    const row = [stage, white, blue, scores?.[0] ?? null, scores?.[1] ?? null, winner,
      method, weight, finishTime ?? null, null, stage === 'Gold medal match',
      { source, result_code: 'Verified IJF contest' }];
    const key = boutKey(row);
    const previous = knownBouts.get(key);
    if (byKey.has(key)) throw new Error('Duplicate result in the batch.');
    byKey.add(key);
    if (previous && (previous[1].key !== white.key || previous[2].key !== blue.key)) {
      throw new Error('Result corners must match the catalogued bout.');
    }
    if (previous?.[11]?.shared_win || (previous?.[5] != null && previous[5] !== winner)) {
      throw new Error('A conflicting published winner requires a separate correction.');
    }
    return previous ? row.map((value, index) => index === 11 ?
      { ...previous[11], ...value } : value ?? previous[index] ?? null) : row;
  }
  for (const athlete of [white, blue]) {
    const key = athlete.key;
    if (byKey.has(key)) throw new Error(`Duplicate draw assignment for ${athlete.name} in ${weight}`);
    byKey.add(key);
  }
  return [stage, white, blue, null, null, null, null, weight, null, null, false, { draw_source: source }];
});
if (!process.argv.includes('--write')) {
  console.log(`Validated ${bouts.length} ${isResults ? 'results' : 'pairings'} in ${divisions.size} divisions for ${event.name}.`);
} else {
  if (isResults) {
    for (const bout of bouts) knownBouts.set(boutKey(bout), bout);
    event.bouts = [...knownBouts.values()];
    event.resultsPublishedAt = publishedAt;
  } else {
    event.officialDraw = source;
    event.drawPublishedAt = publishedAt;
    event.bouts = bouts;
  }
  const lines = archiveText.split('\n');
  const index = lines.findIndex(line => line.startsWith('{') &&
    JSON.parse(line.replace(/,$/, '')).officialSource === eventSource);
  if (index < 0) throw new Error('Cannot locate matching event in the judo archive.');
  lines[index] = JSON.stringify(event) + (lines[index].endsWith(',') ? ',' : '');
  writeFileSync(archivePath, lines.join('\n'));
  console.log(`Staged ${bouts.length} official ${isResults ? 'results' : 'pairings'} for ${event.name}.`);
}

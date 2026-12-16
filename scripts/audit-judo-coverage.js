import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const archive = read('./data/judo.json');
const profiles = read('./data/judo-profiles.json');
const careerLinks = read('../src/data/judoRecordLinks.json');
const portraits = read('../src/data/judoPortraits.json');
const weighIns = read('../src/data/judoWeighIns.json');
const recordedHeights = read('../src/data/judoRecordedHeights.json');
const historical = { activeBouts: 0, complete: 0, walkoversOrWithdrawals: 0, correctedPairings: 0, byYear: {}, missing: [] };
for (const event of archive.filter(event => event.year < 2000)) {
  const year = historical.byYear[event.year] ??= {
    bouts: 0, withScores: 0, withPenalties: 0, withNamedFinish: 0, fields: [0, 0, 0, 0, 0, 0],
  };
  for (const [, left, right, leftScore, rightScore, winner, method, , time, , , details] of event.bouts) {
    if (details?.pairing_correction_source) {
      historical.correctedPairings++;
      continue;
    }
    historical.activeBouts++;
    year.bouts++;
    const hasWinner = winner === 0 || winner === 1;
    const noContest = hasWinner && /walkover|fusen.gachi|withdrawal|kiken.gachi/i.test(method ?? '');
    const hasScores = leftScore != null && rightScore != null;
    const hasNamedFinish = Boolean(time && details?.actions?.some(action =>
      action.side === winner && action.technique && action.elapsed === time &&
      (/^(Finish|Winning technique|Ippon)$/i.test(action.call) ||
        (/waza-ari.*ippon/i.test(method ?? '') && /waza-ari/i.test(action.call)))
    ));
    const fields = [hasWinner, method && method !== 'Victory', hasScores, time, hasNamedFinish].filter(Boolean).length;
    if (hasScores) year.withScores++;
    if (details?.penalties?.some(Boolean)) year.withPenalties++;
    if (hasNamedFinish) year.withNamedFinish++;
    if (!noContest) year.fields[fields]++;
    if (noContest) historical.walkoversOrWithdrawals++;
    const coverageFields = [hasWinner, method && method !== 'Victory', hasScores, time,
      details?.actions?.some(action => action.technique),
    ].filter(Boolean).length;
    if (noContest || coverageFields >= 3) historical.complete++;
    else historical.missing.push({ event: event.name, athletes: [left.name, right.name], fields: coverageFields });
  }
}
const athletes = new Set();
const titleHolders = new Set();
const events = archive.map(event => {
  const coverage = {
    bouts: 0, completed: 0, withScores: 0, withFinishTimes: 0,
    withReportedPenalties: 0, withRecordedActions: 0, withTimedFinishTechnique: 0,
  };
  for (const [stage, left, right, leftScore, rightScore, winner, , , finishTime, , , details] of event.bouts) {
    if (details?.pairing_correction_source) continue;
    coverage.bouts++;
    athletes.add(left.key);
    athletes.add(right.key);
    if (winner !== 0 && winner !== 1 && !details?.shared_win) continue;
    coverage.completed++;
    if (stage === 'Gold medal match') {
      if (winner === 0 || details?.shared_win) titleHolders.add(left.key);
      if (winner === 1 || details?.shared_win) titleHolders.add(right.key);
    }
    if (leftScore != null && rightScore != null) coverage.withScores++;
    if (finishTime != null) coverage.withFinishTimes++;
    if (details?.penalties?.some(Boolean)) coverage.withReportedPenalties++;
    if (details?.actions?.length) coverage.withRecordedActions++;
    const finalAction = details?.actions?.at(-1);
    if (finishTime && finalAction?.technique && finalAction.side === winner &&
      finalAction.elapsed?.replace(/ GS$/, '') === finishTime &&
      /^(Ippon|Waza-ari)/i.test(finalAction.call)) coverage.withTimedFinishTechnique++;
  }
  return { name: event.name ?? event.title, date: event.date, ...coverage };
});
const linkedProfiles = [...athletes].map(key => profiles[key]);
const profileCoverage = {
  athletes: athletes.size,
  withDatedBodyWeight: [...athletes].filter(key => Object.hasOwn(weighIns, key)).length,
  withPublishedWeighIn: [...athletes].filter(key => weighIns[key]?.type === 'weigh-in').length,
  withDatedHeight: [...athletes].filter(key => Object.hasOwn(recordedHeights, key)).length,
  withWeighInAndListedHeight: [...athletes].filter(key => weighIns[key]?.type === 'weigh-in' &&
    (profiles[key]?.height != null || Object.hasOwn(recordedHeights, key))).length,
  withCataloguedTitle: titleHolders.size,
  withWikidata: linkedProfiles.filter(profile => profile?.qid).length,
  withBirthDate: linkedProfiles.filter(profile => profile?.birth).length,
  withHeight: linkedProfiles.filter(profile => profile?.height != null).length,
  withCareerLink: linkedProfiles.filter(profile => careerLinks[profile?.qid]).length,
  withLicensedPortrait: linkedProfiles.filter(profile => portraits[profile?.qid]).length,
};
const boutCoverage = Object.fromEntries(
  ['bouts', 'completed', 'withScores', 'withFinishTimes', 'withReportedPenalties', 'withRecordedActions', 'withTimedFinishTechnique']
    .map(field => [field, events.reduce((total, event) => total + event[field], 0)]),
);
console.log(JSON.stringify({ profileCoverage, boutCoverage, historical, events }, null, 2));

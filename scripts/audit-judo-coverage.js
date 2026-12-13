import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const archive = read('./data/judo.json');
const profiles = read('./data/judo-profiles.json');
const careerLinks = read('../src/data/judoRecordLinks.json');
const portraits = read('../src/data/judoPortraits.json');
const weighIns = read('../src/data/judoWeighIns.json');
const athletes = new Set();
const events = archive.map(event => {
  const coverage = {
    bouts: event.bouts.length, completed: 0, withScores: 0, withFinishTimes: 0,
    withReportedPenalties: 0, withRecordedActions: 0,
  };
  for (const [, left, right, leftScore, rightScore, winner, , , finishTime, , , details] of event.bouts) {
    athletes.add(left.key);
    athletes.add(right.key);
    if (winner !== 0 && winner !== 1) continue;
    coverage.completed++;
    if (leftScore != null && rightScore != null) coverage.withScores++;
    if (finishTime != null) coverage.withFinishTimes++;
    if (details?.penalties?.some(Boolean)) coverage.withReportedPenalties++;
    if (details?.actions?.length) coverage.withRecordedActions++;
  }
  return { name: event.name ?? event.title, date: event.date, ...coverage };
});
const linkedProfiles = [...athletes].map(key => profiles[key]);
const profileCoverage = {
  athletes: athletes.size,
  withPublishedWeighIn: [...athletes].filter(key => Object.hasOwn(weighIns, key)).length,
  withWikidata: linkedProfiles.filter(profile => profile?.qid).length,
  withBirthDate: linkedProfiles.filter(profile => profile?.birth).length,
  withHeight: linkedProfiles.filter(profile => profile?.height != null).length,
  withCareerLink: linkedProfiles.filter(profile => careerLinks[profile?.qid]).length,
  withLicensedPortrait: linkedProfiles.filter(profile => portraits[profile?.qid]).length,
};
console.log(JSON.stringify({ profileCoverage, events }, null, 2));

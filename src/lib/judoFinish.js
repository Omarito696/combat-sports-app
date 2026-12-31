// A scoring action can decide the result without ending the contest.
export function judoFinishMethod({ method, time, year, division, details }) {
  if (!method) return null;
  if (/walkover|fusen|withdrawal|kiken|injury/i.test(method)) return method;
  if (method === 'Double disqualification') return method;
  if (/hansoku|disqualification/i.test(method)) return 'Disqualification';
  if (/decision|victory by penalty|victory by third shido/i.test(method)) return method;
  if (/^waza-ari at regulation$/i.test(method)) return 'Won on points';
  if (!/^(?:yuko|koka|waza-ari)(?: recorded)?$/i.test(method)) return null;
  if (details?.regulation_time_source) return 'Won on points';
  if (year < 2000 || year > 2012) return null;
  const regulation = year === 2000 && division?.startsWith("Women's") ? '4:00' : '5:00';
  if (time === regulation && !details?.golden_score_time) return 'Won on points';
  const fullOvertime = year >= 2009 ? '3:00' : '5:00';
  if (year >= 2004 && details?.golden_score_time === fullOvertime &&
      time === (year >= 2009 ? '8:00' : '10:00')) return 'Won on points';
  return null;
}

import { base44 } from '@/api/base44Client';

async function batches(ids, size, fetch) {
  const requests = [];
  for (let offset = 0; offset < ids.length; offset += size) requests.push(fetch(ids.slice(offset, offset + size)));
  return (await Promise.all(requests)).flat();
}

export const loadEventFights = eventIds => batches(eventIds, 25,
  ids => base44.entities.Fight.filter({ event_id: ids }, 'order', 1000));

export function fightAthleteKeys(fights) {
  return {
    ids: [...new Set(fights.flatMap(fight => [fight.fighter_a_id, fight.fighter_b_id]).filter(Boolean))].sort(),
    names: [...new Set(fights.flatMap(fight => [
      !fight.fighter_a_id && fight.fighter_a_name, !fight.fighter_b_id && fight.fighter_b_name,
    ]).filter(Boolean))].sort(),
  };
}

export async function loadFightAthletes({ ids, names }) {
  return (await Promise.all([
    batches(ids, 75, batch => base44.entities.Fighter.byIds(batch)),
    batches(names, 25, batch => base44.entities.Fighter.filter({ name: batch }, 'name', 100)),
  ])).flat();
}

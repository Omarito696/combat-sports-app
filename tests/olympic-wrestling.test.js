import assert from 'node:assert/strict';
import test from 'node:test';
import { DISPLAY_TIER, verifyHistoricalFight } from '../src/lib/verification.js';

test('the historical result keeps the bracket spelling while verifying linked athlete identities', () => {
  const match = {
    status: 'completed',
    fighter_a_id: 'athlete-a',
    fighter_b_id: 'athlete-b',
    fighter_a_name: 'Valeria Zholobova',
    fighter_b_name: 'Opponent',
    winner_id: 'athlete-a',
    winner_name: 'Valeria Zholobova',
    method: 'Victory by periods',
    result_source_url: 'https://en.wikipedia.org/wiki/Olympic_wrestling',
  };
  const athletes = [{ id: 'athlete-a', name: 'Valeria Koblova' }, { id: 'athlete-b', name: 'Opponent' }];
  assert.equal(verifyHistoricalFight(match, { status: 'completed' }, athletes).tier, DISPLAY_TIER.VERIFIED_HISTORICAL);
});

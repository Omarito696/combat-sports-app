import assert from 'node:assert/strict';
import test from 'node:test';
import { applyLiveFrame, elapsedRoundSeconds, subscribeToUfcCard } from '../server/ufc-live.js';

const slug = 'ufc-sample-card';
const event = { slug, status: 'live' };
const current = { fight_id: 42, phase: 'round', round: 2, clock_sec: 67, clock_observed_at: 10_000 };
const last = { fight_id: 42, winner: 'b', method: 'Decision - Unanimous', round: 3, time: '5:00' };
const initial = { connected: false, current: null, last: null, complete: false };

test('round clock advances only from a known observation and never exceeds five minutes', () => {
  assert.equal(elapsedRoundSeconds(current, 15_999), 72);
  assert.equal(elapsedRoundSeconds(current, 10_000_000), 300);
  assert.equal(elapsedRoundSeconds(current, 100_000, false), 67);
  assert.equal(elapsedRoundSeconds({ ...current, phase: 'break' }, 100_000), 67);
  assert.equal(elapsedRoundSeconds({ ...current, clock_sec: null }, 100_000), null);
});

test('a final frame clears the finished fight without clearing a new active fight', () => {
  const active = applyLiveFrame(initial, { type: 'snapshot', data: { event, current } }, slug);
  const final = applyLiveFrame(active, { type: 'fight.final', event, last }, slug);
  assert.equal(final.current, null);
  assert.deepEqual(final.last, last);
  const next = { ...current, fight_id: 43 };
  assert.equal(applyLiveFrame(active, { type: 'fight.final', data: { event, current: next, last } }, slug).current, next);
  assert.equal(applyLiveFrame(active, { type: 'update', data: { event: { slug: 'ufc-other' } } }, slug), active);
});

test('disconnect removes the live clock, resubscribes, and stops after the event completes', () => {
  const sockets = [];
  const states = [];
  const retries = [];
  class SampleSocket extends EventTarget {
    send(value) { this.sent = JSON.parse(value); }
    close() { this.dispatchEvent(new Event('close')); }
    frame(frame) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) })); }
  }
  const stop = subscribeToUfcCard({
    slug, key: 'sample-key', onState: state => states.push(state),
    openSocket: () => {
      const socket = new SampleSocket();
      sockets.push(socket);
      return socket;
    },
    retry: (run, delay) => retries.push({ run, delay }),
    cancelRetry: () => {},
  });
  sockets[0].dispatchEvent(new Event('open'));
  assert.deepEqual(sockets[0].sent, { action: 'subscribe', event: slug });
  sockets[0].frame({ type: 'snapshot', data: { event, current } });
  sockets[0].close();
  assert.equal(states.at(-1).connected, false);
  assert.equal(states.at(-1).current, null);
  assert.equal(retries[0].delay, 1000);
  retries[0].run();
  sockets[1].dispatchEvent(new Event('open'));
  assert.deepEqual(sockets[1].sent, sockets[0].sent);
  sockets[1].frame({ type: 'snapshot', data: { event, current } });
  assert.deepEqual(states.at(-1).current, current);
  sockets[1].frame({ type: 'event.completed', data: { event, current, last } });
  assert.deepEqual(states.at(-1), { connected: true, current: null, last, complete: true });
  assert.equal(retries.length, 1);
  stop();
});

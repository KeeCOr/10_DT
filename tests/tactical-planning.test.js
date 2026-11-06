import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as planning from '../js/planning.js';
import { createInitialState, startMatch } from '../js/state.js';
import { rollTurnOrder } from '../js/engine.js';

test('ally intent projection is deterministic, conditional and does not mutate the game', () => {
  const s = rollTurnOrder(startMatch(createInitialState({ seed: 7, players: [
    { id: 'P0', name: 'You' }, { id: 'P1', name: 'Ally', isAI: true },
    { id: 'P2', name: 'Other', isAI: true },
  ] })));
  const saved = structuredClone(s);
  const intents = planning.getAllyIntents(s);
  assert.ok(intents.length > 0);
  assert.ok(intents.every((i) => i.actorId !== 'P0' && i.kind));
  assert.deepEqual(planning.getAllyIntents(s), intents);
  assert.deepEqual(s, saved);
});

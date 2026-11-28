import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInputController } from '../js/input.js';

function setup(t) {
  const original = globalThis.document;
  const listeners = {};
  globalThis.document = { addEventListener: (name, fn) => { listeners[name] = fn; } };
  t.after(() => { globalThis.document = original; });
  const state = { turnOrder: ['P0', 'dragon'], currentTurnIndex: 0,
    board: [['P0', null, null, null, null], [null, null, null, null, null], [null, null, null, null, null]],
    players: [{ id: 'P0', race: 'human', isAI: false, position: { r: 0, c: 0 }, hand: [
      { id: 'm', type: 'move', range: 2 }, { id: 'h', type: 'hide' },
    ] }] };
  const actions = [];
  const input = createInputController({ getState: () => state, render() {}, onAction: (a) => actions.push(a) });
  input.attach();
  function event(selectors, dataset = {}) {
    const target = { dataset, closest: (selector) => selectors.includes(selector) ? target : null };
    return { target };
  }
  return { input, actions, state, listeners, event };
}

test('input: touch target selection previews without spending an action; confirmation uses one action', (t) => {
  const { input, actions, listeners, event } = setup(t);
  listeners.click(event(['[data-card-id]'], { cardId: 'm' }));
  listeners.click(event(['.cell'], { r: '1', c: '0' }));
  assert.equal(actions.length, 0);
  assert.deepEqual(input.ui.previewAction.target, { r: 1, c: 0 });
  listeners.click(event(['#btn-confirm-card']));
  assert.equal(actions.length, 1);
  assert.equal(input.ui.selectedCardId, null);
});

test('input: instant cards can be inspected and cancelled without use', (t) => {
  const { input, actions, listeners, event } = setup(t);
  listeners.click(event(['[data-card-id]'], { cardId: 'h' }));
  assert.equal(actions.length, 0);
  assert.equal(input.ui.previewAction.cardId, 'h');
  listeners.click(event(['#btn-cancel-card']));
  assert.equal(input.ui.previewAction, null);
  assert.equal(actions.length, 0);
});

test('input: ignores confirmation of invalid preview and nonhuman turns', (t) => {
  const { input, actions, state, listeners, event } = setup(t);
  listeners.click(event(['[data-card-id]'], { cardId: 'h' }));
  input.ui.previewError = 'invalid action';
  listeners.click(event(['#btn-confirm-card']));
  assert.equal(actions.length, 0);
  state.currentTurnIndex = 1;
  listeners.click(event(['[data-card-id]'], { cardId: 'm' }));
  assert.equal(input.ui.selectedCardId, 'h');
});

test('input: dragon board tile uses card range for targeting and a dragon action for hover', (t) => {
  const { input, actions, state, listeners, event } = setup(t);
  state.dragon = { position: { r: 1, c: 0 } };
  state.board[1][0] = 'dragon';
  state.players[0].hand.push({ id: 'a', type: 'attack', range: 1 });
  listeners.click(event(['[data-card-id]'], { cardId: 'a' }));
  assert.equal(input.ui.canAttackDragon, true);
  assert.ok(input.ui.validTargets.some((p) => p.r === 1 && p.c === 0));
  listeners.pointerover(event(['.cell'], { r: '1', c: '0' }));
  assert.deepEqual(input.ui.previewAction.target, { type: 'dragon' });
  assert.equal(actions.length, 0);
  listeners.click(event(['#btn-confirm-card']));
  assert.equal(actions.length, 1);
  assert.deepEqual(actions[0].target, { type: 'dragon' });
});

test('input: move targets never include the dragon cell', (t) => {
  const { input, state, listeners, event } = setup(t);
  state.dragon = { position: { r: 1, c: 0 } };
  state.board[1][0] = 'dragon';
  listeners.click(event(['[data-card-id]'], { cardId: 'm' }));
  assert.ok(!input.ui.validTargets.some((p) => p.r === 1 && p.c === 0));
});

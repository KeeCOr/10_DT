import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, startMatch } from '../js/state.js';
import { rollTurnOrder, executePlayerAction, executeDragonTurn, endRound, previewPlayerAction } from '../js/engine.js';
import { decideAllyAction } from '../js/ally-ai.js';

function fixture() {
  const s = startMatch(createInitialState({ seed: 61, players: [
    { id: 'P0', name: 'You' }, { id: 'P1', name: 'Ally', isAI: true }, { id: 'P2', name: 'Other', isAI: true },
  ] }));
  s.board = [[null, null, null, null, null], [null, null, 'dragon', null, null], ['P1', null, 'P0', null, 'P2']];
  s.players[0].position = { r: 2, c: 2 };
  s.players[1].position = { r: 2, c: 0 };
  s.players[2].position = { r: 2, c: 4 };
  s.players[0].hand = [{ id: 'attack', type: 'attack', range: 1 }, { id: 'move', type: 'move', range: 2 },
    { id: 'cloak', type: 'treasure', treasure: 'cloak' }];
  s.dragon = { ...s.dragon, type: 'ice', position: { r: 1, c: 2 }, nextPosition: { r: 1, c: 3 },
    revealed: [{ id: 'rest', type: 'rest' }], activationCount: 1, lastActivationRound: null };
  s.turnOrder = ['P0', 'P1', 'P2', 'dragon'];
  s.currentTurnIndex = 0;
  return s;
}
const attack = { type: 'playCard', playerId: 'P0', cardId: 'attack', target: { type: 'dragon' } };

test('roaming: dragon starts in a unique occupied center cell for every party size', () => {
  for (const count of [3, 4, 5]) {
    const s = startMatch(createInitialState({ seed: 1, players: Array.from({ length: count }, (_, i) => ({ id: `P${i}` })) }));
    assert.deepEqual(s.dragon.position, { r: 1, c: 2 });
    assert.equal(s.board[1][2], 'dragon');
    assert.ok(s.players.every((p) => s.board[p.position.r][p.position.c] === p.id));
  }
});

test('roaming: dragon moves exactly one announced orthogonal step after its attack', () => {
  const s = fixture();
  s.dragon.revealed = [{ id: 'row', type: 'row-attack', rowIndex: 2 }];
  const before = structuredClone(s);
  const next = executeDragonTurn({ ...s, currentTurnIndex: 3 }, () => ({}));
  assert.equal(next.players[0].hp, s.players[0].hp - 2);
  assert.deepEqual(next.dragon.position, { r: 1, c: 3 });
  assert.equal(next.board[1][2], null);
  assert.equal(next.board[1][3], 'dragon');
  assert.equal(next.dragon.lastMove.blocked, false);
  assert.equal(next.currentTurnIndex, 4);
  assert.deepEqual(s, before);
});

test('roaming: occupying announced destination blocks movement without displacing a player', () => {
  const s = fixture();
  s.board[2][0] = null;
  s.board[1][3] = 'P1';
  s.players[1].position = { r: 1, c: 3 };
  const next = executeDragonTurn(s, () => ({}));
  assert.deepEqual(next.dragon.position, s.dragon.position);
  assert.deepEqual(next.players[1].position, s.players[1].position);
  assert.equal(next.board[1][3], 'P1');
  assert.equal(next.dragon.lastMove.blocked, true);
});

test('roaming: each round announces a legal destination and movement stays in bounds', () => {
  let s = fixture();
  const visited = new Set();
  for (let round = 0; round < 20; round++) {
    s = rollTurnOrder(s);
    const { position: p, nextPosition: n } = s.dragon;
    assert.ok(n && n.r >= 0 && n.r < 3 && n.c >= 0 && n.c < 5);
    assert.ok(Math.abs(p.r - n.r) + Math.abs(p.c - n.c) <= 1);
    assert.ok(s.board[n.r][n.c] === null || s.board[n.r][n.c] === 'dragon');
    s.dragon.revealed = [{ id: `rest-${round}`, type: 'rest' }];
    s.dragon.activationCount = 1;
    s = executeDragonTurn({ ...s, currentTurnIndex: s.turnOrder.length - 1 }, () => ({}));
    assert.equal(s.board.flat().filter((v) => v === 'dragon').length, 1);
    visited.add(`${s.dragon.position.r},${s.dragon.position.c}`);
    s = endRound(s);
  }
  assert.ok(visited.size > 1);
});

test('roaming: adjacent players can attack from bottom row; distant top-row players cannot', () => {
  const s = fixture();
  assert.equal(executePlayerAction(s, attack).dragon.hp, s.dragon.hp - 1);
  s.board[2][2] = null;
  s.board[0][0] = 'P0';
  s.players[0].position = { r: 0, c: 0 };
  assert.throws(() => executePlayerAction(s, attack), /range/i);
});

test('roaming: elf range bonus and action preview use actual dragon distance', () => {
  const s = fixture();
  s.board[2][2] = null;
  s.board[2][3] = 'P0';
  s.players[0].position = { r: 2, c: 3 };
  assert.throws(() => executePlayerAction(s, attack), /range/i);
  s.players[0].race = 'elf';
  assert.equal(previewPlayerAction(s, attack).dragonDamage, 1);
});

test('roaming: move and cloak cannot land on dragon cell', () => {
  const s = fixture();
  for (const cardId of ['move', 'cloak']) {
    assert.throws(() => executePlayerAction(s, { type: 'playCard', playerId: 'P0', cardId,
      target: { r: 1, c: 2 } }), /dragon/i);
  }
});

test('roaming: ally attacks adjacent dragon without needing the top row', () => {
  const s = fixture();
  s.players[0].hp = 5;
  const action = decideAllyAction(s, 'P0');
  assert.equal(action.cardId, 'attack');
  assert.deepEqual(action.target, { type: 'dragon' });
});

test('roaming: dead dragon never moves or deals damage', () => {
  const s = fixture();
  s.dragon.hp = 0;
  s.dragon.revealed = [{ id: 'all', type: 'all' }];
  const next = executeDragonTurn(s, () => ({}));
  assert.deepEqual(next.dragon.position, s.dragon.position);
  assert.deepEqual(next.players, s.players);
});

test('roaming: an occupied destination cancels this turn movement even if the blocker dies in the volley', () => {
  const s = fixture();
  s.board[2][0] = null;
  s.board[1][3] = 'P1';
  s.players[1].position = { r: 1, c: 3 };
  s.players[1].hp = 1;
  s.dragon.revealed = [{ id: 'row', type: 'row-attack', rowIndex: 1 }];
  const next = executeDragonTurn(s, () => ({}));
  assert.ok(next.players[1].isEliminated);
  assert.equal(next.dragon.lastMove.blocked, true);
  assert.deepEqual(next.dragon.position, s.dragon.position);
});

test('roaming: surrounded dragon stays and never overwrites a player', () => {
  const s = fixture();
  s.board = [[null, null, 'P0', null, null], [null, 'P1', 'dragon', 'P2', null], [null, null, 'P3', null, null]];
  s.players = [{ id: 'P0', position: { r: 0, c: 2 } }, { id: 'P1', position: { r: 1, c: 1 } },
    { id: 'P2', position: { r: 1, c: 3 } }, { id: 'P3', position: { r: 2, c: 2 } }];
  const announced = rollTurnOrder(s);
  assert.deepEqual(announced.dragon.nextPosition, s.dragon.position);
});

test('roaming: hypothetical lethal attack cancels the movement preview without changing the live plan', () => {
  const s = fixture();
  s.dragon.hp = 1;
  const original = structuredClone(s);
  const preview = previewPlayerAction(s, attack);
  assert.equal(preview.dragonMovement, null);
  assert.deepEqual(s, original);
});

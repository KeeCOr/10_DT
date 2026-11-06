import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, startMatch } from '../js/state.js';
import { rollTurnOrder, maybeTransitionPhase, clearRoundStatus, resolveMarkedCells, refillRevealed, executeDragonTurn, endRound, checkMatchEnd } from '../js/engine.js';

const playerCfg = (count) => Array.from({ length: count }, (_, i) => ({
  id: `P${i}`, name: `P${i}`, isAI: i > 0,
}));

test('engine.flow: rollTurnOrder produces N+1 entries (players + dragon)', () => {
  const s0 = startMatch(createInitialState({ seed: 1, players: playerCfg(3) }));
  const s = rollTurnOrder(s0);
  assert.equal(s.turnOrder.length, 4);
  assert.ok(s.turnOrder.includes('dragon'));
  for (const p of s0.players) assert.ok(s.turnOrder.includes(p.id));
});

test('engine.flow: rollTurnOrder excludes eliminated players', () => {
  const s0 = startMatch(createInitialState({ seed: 2, players: playerCfg(4) }));
  const withDead = { ...s0, players: s0.players.map((p, i) => i === 1 ? { ...p, isEliminated: true } : p) };
  const s = rollTurnOrder(withDead);
  assert.equal(s.turnOrder.length, 4); // 3 alive + dragon
  assert.ok(!s.turnOrder.includes(withDead.players[1].id));
});

test('engine.flow: rollTurnOrder sets currentTurnIndex 0 and phase "acting"', () => {
  const s0 = startMatch(createInitialState({ seed: 3, players: playerCfg(3) }));
  const s = rollTurnOrder(s0);
  assert.equal(s.currentTurnIndex, 0);
  assert.equal(s.phase, 'acting');
});

test('engine.flow: rollTurnOrder output is deterministic given same seed', () => {
  const make = () => rollTurnOrder(startMatch(createInitialState({ seed: 7, players: playerCfg(4) })));
  assert.deepEqual(make().turnOrder, make().turnOrder);
});

test('phase: HP 8 ??phase 2', () => {
  const s = { dragon: { hp: 8, phase: 1, deck: [], discard: [], revealed: [] } };
  const next = maybeTransitionPhase(s);
  assert.equal(next.dragon.phase, 2);
});

test('phase: HP 4 ??phase 3', () => {
  const s = { dragon: { hp: 4, phase: 2, deck: [], discard: [], revealed: [] } };
  const next = maybeTransitionPhase(s);
  assert.equal(next.dragon.phase, 3);
});

test('phase: HP 9 stays phase 1', () => {
  const s = { dragon: { hp: 9, phase: 1, deck: [], discard: [], revealed: [] } };
  const next = maybeTransitionPhase(s);
  assert.equal(next.dragon.phase, 1);
});

test('clearRoundStatus resets hidden and taunt flags', () => {
  const s = { players: [
    { id: 'A', statusEffects: { hiddenThisRound: true, tauntThisRound: true, shieldActive: true } },
  ] };
  const next = clearRoundStatus(s);
  assert.equal(next.players[0].statusEffects.hiddenThisRound, false);
  assert.equal(next.players[0].statusEffects.tauntThisRound, false);
  assert.equal(next.players[0].statusEffects.shieldActive, true);
});

test('resolveMarkedCells: damages cell + 4-adjacent on scheduled round and removes mark', () => {
  const s = { round: 2,
    board: [[null,null,null,null,null],[null,'A','dragon',null,null],[null,null,null,null,null]],
    dragon: { position: { r: 1, c: 2 }, markedCells: [{ r: 1, c: 1, resolvesOnRound: 2 }] },
    players: [{ id: 'A', hp: 3, maxHp: 3, position: { r: 1, c: 1 }, isEliminated: false,
      missionProgress: {}, statusEffects: {}, race: 'human' }], log: [] };
  const next = resolveMarkedCells(s);
  assert.equal(next.dragon.markedCells.length, 0);
  assert.equal(next.players[0].hp, 1);
});

test('refillRevealed: reveals up to phase count of cards', () => {
  const s = { dragon: { phase: 2, deck: [
    { id: 'x1', type: 'bite', phaseGate: 1 },
    { id: 'x2', type: 'bite', phaseGate: 1 },
  ], discard: [], revealed: [] } };
  const next = refillRevealed(s);
  assert.equal(next.dragon.revealed.length, 2);
  assert.equal(next.dragon.deck.length, 0);
});

test('endRound increments round, clears status, reshuffles reveals', () => {
  const s0 = startMatch(createInitialState({ seed: 5, players: [
    { id: 'P0', name: 'P0', isAI: false },
    { id: 'P1', name: 'P1', isAI: true },
    { id: 'P2', name: 'P2', isAI: true },
  ] }));
  const s1 = { ...s0, players: s0.players.map((p) => ({ ...p,
    statusEffects: { ...p.statusEffects, hiddenThisRound: true } })) };
  const next = endRound(s1);
  assert.equal(next.round, s0.round + 1);
  assert.equal(next.players[0].statusEffects.hiddenThisRound, false);
});

test('endRound: venom poison deals 1 and then clears', () => {
  const s0 = startMatch(createInitialState({ seed: 5, players: [
    { id: 'P0', name: 'P0', isAI: false },
    { id: 'P1', name: 'P1', isAI: true },
  ] }));
  const poisoned = { ...s0, players: s0.players.map((p, i) => i === 0
    ? { ...p, hp: 5, statusEffects: { ...p.statusEffects, poisoned: true } }
    : p) };
  const next = endRound(poisoned);
  assert.equal(next.players[0].hp, 4);
  assert.equal(next.players[0].statusEffects.poisoned, false);
});

test('checkMatchEnd: dragon HP 0 returns "dragon-dead"', () => {
  const s = { dragon: { hp: 0 }, players: [
    { isEliminated: false }, { isEliminated: true },
  ], round: 10 };
  assert.equal(checkMatchEnd(s), 'dragon-dead');
});

test('checkMatchEnd: all players eliminated returns "party-wipe"', () => {
  const s = { dragon: { hp: 5 }, players: [
    { isEliminated: true }, { isEliminated: true },
  ], round: 3 };
  assert.equal(checkMatchEnd(s), 'party-wipe');
});

test('checkMatchEnd: round > 30 returns "timeout"', () => {
  const s = { dragon: { hp: 5 }, players: [{ isEliminated: false }], round: 31 };
  assert.equal(checkMatchEnd(s), 'timeout');
});

test('checkMatchEnd: none returns null', () => {
  const s = { dragon: { hp: 5 }, players: [{ isEliminated: false }], round: 10 };
  assert.equal(checkMatchEnd(s), null);
});

test('rollTurnOrder: roar never removes a response turn; its damage effect is forecast separately', () => {
  const s0 = startMatch(createInitialState({ seed: 11, players: [
    { id: 'P0', name: 'P0', isAI: false },
    { id: 'P1', name: 'P1', isAI: true },
  ] }));
  // Force specific round and roar state so that next roll dice can be compared
  const normal = rollTurnOrder({ ...s0, round: 5,
    dragon: { ...s0.dragon, roarDebuffActiveForRound: null } });
  const debuffed = rollTurnOrder({ ...s0, round: 5,
    dragon: { ...s0.dragon, roarDebuffActiveForRound: 5 } });
  // Roar now increases announced damage, not initiative, so every hero still responds.
  assert.equal(debuffed.turnOrder.length, 3);
  assert.deepEqual(debuffed.turnOrder, normal.turnOrder);
  assert.equal(debuffed.turnOrder.at(-1), 'dragon');
  // And that when debuff is inactive on the current round, no change to the roll distribution seed:
  // (we can at minimum verify the debuff is NOT applied when it's for a future round)
  const futureDebuff = rollTurnOrder({ ...s0, round: 5,
    dragon: { ...s0.dragon, roarDebuffActiveForRound: 10 } });
  assert.deepEqual(futureDebuff.turnOrder, normal.turnOrder);
});

test('executeDragonTurn: storm dragon resolves one extra card', () => {
  const s0 = startMatch(createInitialState({ seed: 12, players: playerCfg(2) }));
  const s = {
    ...s0,
    turnOrder: ['dragon'],
    currentTurnIndex: 0,
    dragon: {
      ...s0.dragon,
      type: 'storm',
      phase: 1,
      revealed: [{ id: 'r1', type: 'rest' }, { id: 'r2', type: 'rest' }],
      deck: [],
      discard: [],
    },
  };
  const next = executeDragonTurn(s, () => ({}));
  assert.equal(next.dragon.lastResolvedCount, 2);
});

test('executeDragonTurn: stores actual activation summary after dragon use', () => {
  const s0 = startMatch(createInitialState({ seed: 31, players: playerCfg(3) }));
  const s = {
    ...s0,
    turnOrder: ['dragon'],
    currentTurnIndex: 0,
    board: [
      [null, 'P0', null, 'P1', null],
      [null, null, null, null, null],
      [null, null, 'P2', null, null],
    ],
    players: s0.players.map((p) =>
      p.id === 'P0' ? { ...p, hp: 5, maxHp: 5, position: { r: 0, c: 1 } } :
      p.id === 'P1' ? { ...p, hp: 5, maxHp: 5, position: { r: 0, c: 3 } } :
      { ...p, hp: 5, maxHp: 5, position: { r: 2, c: 2 } }),
    dragon: {
      ...s0.dragon,
      phase: 1,
      revealed: [{ id: 'r0', type: 'row-attack', rowIndex: 0 }],
      deck: [],
      discard: [],
    },
  };
  const next = executeDragonTurn(s, () => ({}));
  assert.equal(next.dragon.lastActivationSummary.resolvedCards.length, 1);
  assert.equal(next.dragon.lastActivationSummary.totalDamageDealt, 4);
  assert.equal(next.dragon.lastActivationSummary.forecastDamage, 4);
  assert.equal(next.dragon.lastActivationSummary.damageDelta, 0);
  assert.deepEqual(next.dragon.lastActivationSummary.affectedPlayers.map((p) => [p.id, p.damageTaken]), [
    ['P0', 2],
    ['P1', 2],
  ]);
});

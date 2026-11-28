import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, startMatch } from '../js/state.js';
import * as engine from '../js/engine.js';
import { getDragonActivationPreview } from '../js/dragon.js';

function fixture() {
  const s = startMatch(createInitialState({ seed: 51, players: [
    { id: 'P0', name: 'You', isAI: false }, { id: 'P1', name: 'Ally', isAI: true },
    { id: 'P2', name: 'Ally2', isAI: true },
  ] }));
  s.turnOrder = ['P0', 'P1', 'P2', 'dragon'];
  s.currentTurnIndex = 0;
  s.board = [['P0', 'dragon', null, null, null], [null, null, null, null, null],
    [null, null, 'P1', null, 'P2']];
  s.players[0] = { ...s.players[0], position: { r: 0, c: 0 }, hand: [
    { id: 'move', type: 'move', range: 2 }, { id: 'attack', type: 'attack', range: 1 },
    { id: 'hide', type: 'hide' },
  ] };
  s.players[1].position = { r: 2, c: 2 };
  s.players[2].position = { r: 2, c: 4 };
  s.dragon = { ...s.dragon, position: { r: 0, c: 1 }, nextPosition: null, type: 'ice', hp: 9, shield: 0, activationCount: 1,
    revealed: [{ id: 'row', type: 'row-attack', rowIndex: 0 }],
    deck: [{ id: 'next', type: 'col-attack', colIndex: 4 }], discard: [] };
  return s;
}
const move = { type: 'playCard', playerId: 'P0', cardId: 'move', target: { r: 1, c: 0 } };

test('timing: every living player responds before the dragon across seeds', () => {
  for (let seed = 0; seed < 50; seed++) {
    const s = engine.rollTurnOrder({ ...fixture(), seed });
    assert.equal(s.turnOrder.at(-1), 'dragon');
    assert.equal(s.dragon.activationCount, 1);
  }
});

test('timing: phase increase does not add an unannounced attack to this volley', () => {
  let s = fixture();
  s.dragon.hp = 8;
  s = engine.maybeTransitionPhase(s);
  s.dragon.revealed.push({ id: 'future', type: 'all' });
  assert.equal(getDragonActivationPreview(s).cards.length, 1);
  const resolved = engine.executeDragonTurn({ ...s, currentTurnIndex: 3 }, () => ({}));
  assert.equal(resolved.dragon.lastResolvedCount, 1);
  const next = engine.rollTurnOrder(engine.endRound(resolved));
  assert.equal(next.dragon.activationCount, 2);
  assert.equal(getDragonActivationPreview(next).cards.length, 2);
});

test('timing: storm announces its extra card before player actions', () => {
  const s = fixture();
  s.dragon.type = 'storm';
  const next = engine.rollTurnOrder(s);
  assert.equal(next.dragon.activationCount, 2);
  assert.equal(getDragonActivationPreview(next).cards.length, 2);
});

test('preview: simulates an action without consuming cards, turns, drops, or RNG', () => {
  const s = fixture();
  const saved = structuredClone(s);
  assert.equal(typeof engine.previewPlayerAction, 'function');
  const preview = engine.previewPlayerAction(s, move);
  assert.equal(preview.before.totalExpectedDamage, 2);
  assert.equal(preview.after.totalExpectedDamage, 0);
  assert.equal(preview.counterReady, true);
  assert.deepEqual(s, saved);
  assert.deepEqual(engine.previewPlayerAction(s, move), preview);
});

test('response: moving out of a damaging preview grants nonstacking preparation', () => {
  const s = fixture();
  const next = engine.executePlayerAction(s, move);
  assert.equal(next.players[0].statusEffects.counterReady, true);
  assert.equal(next.currentTurnIndex, 1);
  assert.equal(next.players[0].hand.length, 2);
  assert.throws(() => engine.executePlayerAction(next, {
    type: 'drawTwo', playerId: 'P0',
  }), /turn/i);
});

test('response: harmless movement does not grant preparation', () => {
  const s = fixture();
  s.dragon.revealed = [{ id: 'rest', type: 'rest' }];
  assert.ok(!engine.executePlayerAction(s, move).players[0].statusEffects.counterReady);
});

test('response: next attack gets exactly +1 then consumes preparation', () => {
  const s = fixture();
  s.players[0].statusEffects.counterReady = true;
  const next = engine.executePlayerAction(s, {
    type: 'playCard', playerId: 'P0', cardId: 'attack', target: { type: 'dragon' },
  });
  assert.equal(next.dragon.hp, 7);
  assert.equal(next.players[0].statusEffects.counterReady, false);
  assert.equal(next.currentTurnIndex, 1);
});

test('result: records response contribution against the pre-action baseline', () => {
  const s = fixture();
  const next = engine.executePlayerAction(s, move);
  const resolved = engine.executeDragonTurn({ ...next, currentTurnIndex: 3 }, () => ({}));
  const summary = resolved.dragon.lastActivationSummary;
  assert.equal(summary.baselineDamage, 2);
  assert.equal(summary.totalDamageDealt, 0);
  assert.equal(summary.responses[0].avoidedDamage, 2);
  assert.equal(summary.responses[0].actorId, 'P0');
});

test('upgrade: choices validate a kill and reserve exactly one personal card next match', () => {
  const s = fixture();
  s.dragon.hp = 0;
  s.dragonKills = 1;
  assert.equal(typeof engine.chooseCardUpgrade, 'function');
  const next = engine.chooseCardUpgrade(s, 'P0', 'move', 'stride');
  assert.equal(next.players[0].personalCard.upgrade, 'stride');
  const started = startMatch({ ...next, matchIndex: 1 });
  assert.equal(started.players[0].hand.length, 3);
  const upgraded = started.players[0].hand.find((c) => c.upgrade === 'stride');
  assert.ok(upgraded);
  assert.equal(upgraded.range, 3);
  const all = [...started.commonDeck, ...started.players.flatMap((p) => p.hand)];
  assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  assert.equal(s.players[0].personalCard, undefined);
  assert.throws(() => engine.chooseCardUpgrade(fixture(), 'P0', 'move', 'stride'), /kill|defeat/i);
  assert.throws(() => engine.chooseCardUpgrade(s, 'P0', 'attack', 'stride'), /upgrade|card/i);
});

test('upgrade: rescue movement protects the swapped ally within one action', () => {
  const s = fixture();
  s.players[0].hand[0].upgrade = 'rescue';
  s.players[1].position = { r: 1, c: 0 };
  s.board[2][2] = null;
  s.board[1][0] = 'P1';
  const next = engine.executePlayerAction(s, move);
  assert.equal(next.players[1].statusEffects.hiddenThisRound, true);
  assert.equal(next.players[1].position.r, 0);
  assert.equal(next.currentTurnIndex, 1);
});

test('upgrade: guard hide reduces 2 damage; share hide also protects one adjacent ally', () => {
  for (const upgrade of ['guard', 'share']) {
    const s = fixture();
    s.players[0].hand[2].upgrade = upgrade;
    s.players[1].position = { r: 1, c: 0 };
    s.board[2][2] = null;
    s.board[1][0] = 'P1';
    const next = engine.executePlayerAction(s, { type: 'playCard', playerId: 'P0',
      cardId: 'hide', target: { type: 'player', id: 'P1' } });
    assert.equal(getDragonActivationPreview(next).affectedPlayers[0].expectedDamage, upgrade === 'guard' ? 0 : 1);
    if (upgrade === 'share') assert.equal(next.players[1].statusEffects.hiddenThisRound, true);
    const after = engine.executeDragonTurn({ ...next, currentTurnIndex: 3 }, () => ({}));
    assert.equal(after.players[0].hp, s.players[0].hp - (upgrade === 'guard' ? 0 : 1));
    assert.equal(next.currentTurnIndex, 1);
  }
});

test('preview: caps lethal damage and ignores hits after elimination', () => {
  const s = fixture();
  s.players[0].hp = 1;
  s.dragon.activationCount = 2;
  s.dragon.revealed.push({ id: 'again', type: 'row-attack', rowIndex: 0 });
  const preview = getDragonActivationPreview(s);
  assert.equal(preview.totalExpectedDamage, 1);
  const next = engine.executeDragonTurn(s, () => ({}));
  assert.equal(next.dragon.lastActivationSummary.totalDamageDealt, 1);
});

test('upgrade: personal card replaces a common card and cannot be drawn by allies', async () => {
  const { drawFromDeck } = await import('../js/cards.js');
  const { createRng } = await import('../js/rng.js');
  const s = fixture();
  s.dragon.hp = 0;
  s.dragonKills = 1;
  const next = startMatch(engine.chooseCardUpgrade(s, 'P0', 'hide', 'share'));
  assert.equal(next.commonDeck.length + next.players.flatMap((p) => p.hand).length, 52);
  const personal = next.players[0].hand.find((c) => c.upgrade);
  const draw = drawFromDeck([personal, { id: 'normal', type: 'move', range: 2 }], [], createRng(1), 'P1');
  assert.equal(draw.drawn.id, 'normal');
  assert.equal(draw.deck[0].id, personal.id);
});

test('response: preparation persists across rounds, but cloak does not earn it', () => {
  const s = fixture();
  s.players[0].hand = [{ id: 'cloak', type: 'treasure', treasure: 'cloak' }];
  const cloak = engine.executePlayerAction(s, { ...move, cardId: 'cloak' });
  assert.ok(!cloak.players[0].statusEffects.counterReady);
  const moved = engine.executePlayerAction(fixture(), move);
  assert.equal(engine.clearRoundStatus(moved).players[0].statusEffects.counterReady, true);
});

test('timing: scout resolves random targets now but never expands the current volley', () => {
  const s = fixture();
  s.players[0].hand = [{ id: 'scout', type: 'scout' }];
  s.dragon.deck = [{ id: 'scouted', type: 'row-attack' }];
  const next = engine.executePlayerAction(s, { type: 'playCard', playerId: 'P0', cardId: 'scout' });
  assert.ok(Number.isInteger(next.dragon.revealed[1].rowIndex));
  assert.equal(getDragonActivationPreview(next).cards.length, 1);
});

test('timing: newly queued cards after a volley wait for the next response window', () => {
  const s = fixture();
  const resolved = engine.executeDragonTurn({ ...s, currentTurnIndex: 3 }, () => ({}));
  assert.equal(getDragonActivationPreview(resolved).cards.length, 0);
  const nextRound = engine.rollTurnOrder(engine.endRound(resolved));
  assert.equal(getDragonActivationPreview(nextRound).cards.length, 1);
});

test('timing: roar has a visible next-round damage effect without taking away response actions', () => {
  const s = fixture();
  s.dragon.roarDebuffActiveForRound = s.round;
  const announced = engine.rollTurnOrder(s);
  assert.equal(announced.turnOrder.at(-1), 'dragon');
  assert.equal(getDragonActivationPreview(announced).totalExpectedDamage, 3);
  const resolved = engine.executeDragonTurn(announced, () => ({}));
  assert.equal(resolved.dragon.lastActivationSummary.totalDamageDealt, 3);
  const expired = { ...s, round: s.round + 1 };
  assert.equal(getDragonActivationPreview(expired).totalExpectedDamage, 2);
});

test('one action: all four action choices advance exactly once and block a second action', () => {
  for (const type of ['playCard', 'drawTwo', 'discardAndRedraw', 'discardAndSwapMissions']) {
    const s = fixture();
    if (type === 'discardAndSwapMissions') s.players[0].hand.push({ id: 'extra', type: 'hide' });
    const next = engine.executePlayerAction(s, { type, playerId: 'P0', cardId: 'hide' });
    assert.equal(next.currentTurnIndex, 1);
    assert.throws(() => engine.executePlayerAction(next, { type: 'drawTwo', playerId: 'P0' }), /turn/i);
  }
});

test('preview: repeatedly previewing an HP-threshold attack does not change drop identity or game state', () => {
  const s = fixture();
  s.dragon.hp = 11;
  const saved = structuredClone(s);
  const action = { type: 'playCard', playerId: 'P0', cardId: 'attack', target: { type: 'dragon' } };
  const expected = engine.executePlayerAction(structuredClone(s), action);
  for (let i = 0; i < 5; i++) engine.previewPlayerAction(s, action);
  assert.deepEqual(s, saved);
  assert.deepEqual(engine.executePlayerAction(s, action), expected);
});

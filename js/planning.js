import { decideAllyAction } from './ally-ai.js';
import { applyTurnStartPassives, executePlayerAction, checkMatchEnd } from './engine.js';

export function getAllyIntents(state, proposedAction = null) {
  let projected = structuredClone(state);
  if (proposedAction) projected = executePlayerAction(projected, proposedAction);
  const intents = [];
  while (projected.currentTurnIndex < projected.turnOrder.length && !checkMatchEnd(projected)) {
    const actorId = projected.turnOrder[projected.currentTurnIndex];
    if (actorId === 'dragon') break;
    const actor = projected.players.find((p) => p.id === actorId);
    if (!actor?.isAI || actor.isEliminated) {
      projected.currentTurnIndex++;
      continue;
    }
    projected = applyTurnStartPassives(projected, actorId);
    let action = { ...decideAllyAction(projected, actorId), playerId: actorId };
    const before = projected;
    try {
      projected = executePlayerAction(before, action);
    } catch {
      action = { type: 'drawTwo', playerId: actorId };
      try { projected = executePlayerAction(before, action); }
      catch { projected = { ...before, currentTurnIndex: before.currentTurnIndex + 1 }; }
    }
    const card = before.players.find((p) => p.id === actorId).hand.find((c) => c.id === action.cardId);
    intents.push({ actorId, name: actor.name, kind: card?.type ?? action.type,
      target: action.target ?? null, treasure: card?.treasure ?? null });
  }
  return intents;
}

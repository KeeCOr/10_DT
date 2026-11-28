import { canAttackDragonFrom } from './dragon-movement.js';

export function createInputController({ getState, setState, render, onAction }) {
  const ui = { selectedCardId: null, validTargets: [], validTargetClass: 'move-target', previewAction: null };

  const getHuman = () => getState().players.find((p) => !p.isAI);

  function isHumanTurn() {
    const s = getState();
    const actorId = s.turnOrder?.[s.currentTurnIndex];
    const human = getHuman();
    return !!human && actorId === human.id && !human.isEliminated;
  }

  function clearSelection() {
    ui.selectedCardId = null;
    ui.validTargets = [];
    ui.canAttackDragon = false;
    ui.previewAction = null;
    ui.previewError = null;
  }

  function updateValidTargets() {
    const s = getState();
    const p = getHuman();
    if (!p || !ui.selectedCardId) { ui.validTargets = []; return; }
    const card = p.hand.find((c) => c.id === ui.selectedCardId);
    if (!card) { ui.validTargets = []; ui.canAttackDragon = false; return; }
    ui.canAttackDragon = false;
    const targets = [];
    if (card.type === 'move') {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
        if (r !== p.position.r && c !== p.position.c) continue; // orthogonal only
        const d = Math.abs(p.position.r - r) + Math.abs(p.position.c - c);
        if (d >= 1 && d <= card.range && s.board[r][c] !== 'dragon') targets.push({ r, c });
      }
      ui.validTargetClass = 'move-target';
    } else if (card.type === 'attack') {
      const range = card.range + (p.race === 'elf' ? 1 : 0);
      const cells = [];
      for (const other of s.players) {
        if (other.id === p.id || other.isEliminated) continue;
        if (Math.abs(p.position.r - other.position.r) + Math.abs(p.position.c - other.position.c) <= range) {
          cells.push({ r: other.position.r, c: other.position.c });
        }
      }
      ui.canAttackDragon = canAttackDragonFrom(p.position, s.dragon?.position, range);
      if (ui.canAttackDragon) cells.push({ ...s.dragon.position });
      ui.validTargets = cells;
      ui.validTargetClass = 'attack-target';
      return;
    } else if (card.type === 'heal' || (card.type === 'hide' && card.upgrade === 'share')) {
      targets.push({ r: p.position.r, c: p.position.c });
      for (const other of s.players) {
        if (other.id === p.id || other.isEliminated) continue;
        const d = Math.abs(p.position.r - other.position.r) + Math.abs(p.position.c - other.position.c);
        if (d === 1) targets.push({ r: other.position.r, c: other.position.c });
      }
      ui.validTargetClass = 'move-target';
    } else if (card.type === 'treasure' && card.treasure === 'cloak') {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
        const d = Math.abs(p.position.r - r) + Math.abs(p.position.c - c);
        if (d >= 1 && d <= 2 && s.board[r][c] !== 'dragon') targets.push({ r, c });
      }
      ui.validTargetClass = 'move-target';
    }
    ui.validTargets = targets;
  }

  function handleClick(ev) {
    if (!isHumanTurn()) return; // ignore all clicks when it's not our turn

    if (ev.target.closest('#btn-confirm-card') && ui.previewAction && !ui.previewError) {
      const action = ui.previewAction;
      clearSelection();
      onAction(action);
      return;
    }
    if (ev.target.closest('#btn-cancel-card')) {
      clearSelection();
      render(getState(), ui);
      return;
    }

    const cardEl = ev.target.closest('[data-card-id]');
    if (cardEl) {
      const id = cardEl.dataset.cardId;
      const human = getHuman();
      const card = human.hand.find((c) => c.id === id);
      if (!card) return;
      const selected = ui.selectedCardId === id;
      clearSelection();
      ui.selectedCardId = selected ? null : id;
      if (selected) { render(getState(), ui); return; }
      if (card && (card.type === 'hide' || card.type === 'scout' || card.type === 'taunt'
        || (card.type === 'treasure' && ['sword','potion','shield','rune','tome'].includes(card.treasure)))) {
        const action = card.type === 'treasure' && card.treasure === 'sword'
          ? { type: 'playCard', playerId: human.id, cardId: id, target: { type: 'dragon' } }
          : { type: 'playCard', playerId: human.id, cardId: id };
        ui.previewAction = action;
      }
      updateValidTargets();
      render(getState(), ui);
      return;
    }

    // Click on dragon strip (top) to attack when an attack card is selected.
    const dragonHit = ev.target.closest('#dragon-strip');
    if (dragonHit && ui.selectedCardId && ui.canAttackDragon) {
      const human = getHuman();
      const card = human.hand.find((x) => x.id === ui.selectedCardId);
      if (card?.type === 'attack') {
        const action = { type: 'playCard', playerId: human.id, cardId: card.id, target: { type: 'dragon' } };
        ui.previewAction = action;
        render(getState(), ui);
        return;
      }
    }

    const cell = ev.target.closest('.cell');
    if (cell && ui.selectedCardId) {
      const r = Number(cell.dataset.r), c = Number(cell.dataset.c);
      if (!ui.validTargets.some((t) => t.r === r && t.c === c)) {
        clearSelection();
        render(getState(), ui);
        return;
      }
      const human = getHuman();
      const card = human.hand.find((x) => x.id === ui.selectedCardId);
      let action;
      if (card.type === 'attack') {
        const s = getState();
        const occ = s.board[r][c];
        action = { type: 'playCard', playerId: human.id, cardId: card.id,
          target: occ === 'dragon' ? { type: 'dragon' } : { type: 'player', id: occ } };
      } else if (card.type === 'heal' || (card.type === 'hide' && card.upgrade === 'share')) {
        const s = getState();
        const occ = s.board[r][c];
        action = { type: 'playCard', playerId: human.id, cardId: card.id,
          target: occ === human.id ? { type: 'self' } : { type: 'player', id: occ } };
      } else {
        action = { type: 'playCard', playerId: human.id, cardId: card.id, target: { r, c } };
      }
      ui.previewAction = action;
      render(getState(), ui);
      return;
    }

    const command = ev.target.closest('button')?.id;
    if (command === 'btn-draw-two') {
      if (ui.selectedCardId) { clearSelection(); render(getState(), ui); return; }
      onAction({ type: 'drawTwo', playerId: getHuman().id });
    } else if (command === 'btn-redraw') {
      if (ui.selectedCardId) { clearSelection(); render(getState(), ui); return; }
      onAction({ type: 'discardAndRedraw', playerId: getHuman().id });
    } else if (command === 'btn-swap-missions') {
      if (ui.selectedCardId) { clearSelection(); render(getState(), ui); return; }
      onAction({ type: 'discardAndSwapMissions', playerId: getHuman().id });
    }
  }

  function handlePreview(ev) {
    if (!isHumanTurn()) return;
    const human = getHuman();
    let action = null;
    const cell = ev.target.closest('.cell');
    const card = human.hand.find((c) => c.id === ui.selectedCardId);
    if (card && cell) {
      const r = Number(cell.dataset.r), c = Number(cell.dataset.c);
      if (!ui.validTargets.some((t) => t.r === r && t.c === c)) return;
      const occ = getState().board[r][c];
      const target = card.type === 'attack' ? (occ === 'dragon' ? { type: 'dragon' } : { type: 'player', id: occ })
        : (card.type === 'heal' || card.type === 'hide')
          ? (occ === human.id ? { type: 'self' } : { type: 'player', id: occ }) : { r, c };
      action = { type: 'playCard', playerId: human.id, cardId: card.id, target };
    } else if (card?.type === 'attack' && ui.canAttackDragon && ev.target.closest('#dragon-strip')) {
      action = { type: 'playCard', playerId: human.id, cardId: card.id, target: { type: 'dragon' } };
    } else if (!card) {
      const type = { 'btn-draw-two': 'drawTwo', 'btn-redraw': 'discardAndRedraw',
        'btn-swap-missions': 'discardAndSwapMissions' }[ev.target.closest('button')?.id];
      if (type) action = { type, playerId: human.id };
    }
    if (action && JSON.stringify(action) !== JSON.stringify(ui.previewAction)) {
      ui.previewAction = action;
      render(getState(), ui);
    }
  }

  function attach() {
    document.addEventListener('click', handleClick);
    document.addEventListener('pointerover', handlePreview);
    document.addEventListener('focusin', handlePreview);
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { clearSelection(); render(getState(), ui); }
      if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.cell, [data-card-id], #dragon-strip')) {
        ev.preventDefault();
        handleClick(ev);
      }
    });
  }

  return { attach, ui, clearSelection };
}

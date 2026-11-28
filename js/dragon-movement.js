export const boardDistance = (a, b) => a && b
  ? Math.abs(a.r - b.r) + Math.abs(a.c - b.c) : Infinity;

const inBounds = (p) => p && Number.isInteger(p.r) && Number.isInteger(p.c)
  && p.r >= 0 && p.r < 3 && p.c >= 0 && p.c < 5;

export function canAttackDragonFrom(position, dragonPosition, range = 1) {
  const distance = boardDistance(position, dragonPosition);
  return inBounds(position) && inBounds(dragonPosition) && distance > 0 && distance <= range;
}

export function planDragonMove(state) {
  const from = state.dragon.position;
  if (!inBounds(from) || state.dragon.hp <= 0) return from ? { ...from } : null;
  const alive = state.players.filter((p) => !p.isEliminated);
  const offsets = [[-1, 0], [0, 1], [1, 0], [0, -1]];
  const rotation = Math.abs((state.seed ?? 0) + (state.round ?? 0)) % offsets.length;
  const options = offsets.map((_, i) => offsets[(i + rotation) % offsets.length])
    .map(([dr, dc]) => ({ r: from.r + dr, c: from.c + dc }))
    .filter((p) => inBounds(p) && state.board[p.r][p.c] == null);
  const score = (p) => alive.length ? Math.min(...alive.map((a) => boardDistance(p, a.position))) : 0;
  options.sort((a, b) => score(a) - score(b)
    || Number(boardDistance(a, state.dragon.previousPosition) === 0) - Number(boardDistance(b, state.dragon.previousPosition) === 0));
  return { ...(options[0] ?? from) };
}

export function getDragonMovementPreview(state) {
  const from = state.dragon.position;
  const planned = state.dragon.nextPosition;
  if (!inBounds(from) || !inBounds(planned) || state.dragon.hp <= 0) return null;
  const staying = boardDistance(from, planned) === 0;
  const blocked = !staying && (boardDistance(from, planned) !== 1 || state.board[planned.r][planned.c] != null);
  return { from: { ...from }, planned: { ...planned }, to: { ...(blocked ? from : planned) }, blocked, staying };
}

export function moveDragon(state, announcedMove = null) {
  // A blocked move is cancelled at activation, not silently revived by a lethal hit.
  const move = announcedMove?.blocked ? announcedMove : getDragonMovementPreview(state);
  if (!move) return state;
  const board = state.board.map((row) => row.slice());
  if (board[move.from.r][move.from.c] === 'dragon') board[move.from.r][move.from.c] = null;
  board[move.to.r][move.to.c] = 'dragon';
  return { ...state, board, dragon: { ...state.dragon, position: move.to,
    previousPosition: move.from, nextPosition: null, lastMove: move },
    log: [...state.log, { round: state.round, turn: state.currentTurnIndex, actor: 'dragon',
      message: move.blocked ? 'Dragon movement blocked; stays in place.'
        : move.staying ? 'Dragon stays in place.' : `Dragon moves to (${move.to.r},${move.to.c}).` }] };
}

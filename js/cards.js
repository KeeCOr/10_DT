export const TREASURES = ['sword', 'potion', 'cloak', 'shield', 'rune', 'tome'];

let _id = 0;
const mk = (type, extras = {}) => ({ id: `${type}-${extras.range ?? extras.treasure ?? ''}${_id++}`, type, ...extras });

export function buildPlayerDeck() {
  _id = 0;
  const deck = [];
  // Move cards: more copies + one-step range buff across the board.
  for (let i = 0; i < 8; i++) deck.push(mk('move', { range: 2 }));
  for (let i = 0; i < 7; i++) deck.push(mk('move', { range: 3 }));
  for (let i = 0; i < 5; i++) deck.push(mk('move', { range: 4 }));
  for (let i = 0; i < 8; i++) deck.push(mk('attack', { range: 1 }));
  for (let i = 0; i < 5; i++) deck.push(mk('attack', { range: 2 }));
  for (let i = 0; i < 2; i++) deck.push(mk('attack', { range: 3 }));
  for (let i = 0; i < 4; i++) deck.push(mk('hide'));
  for (let i = 0; i < 3; i++) deck.push(mk('heal'));
  for (let i = 0; i < 2; i++) deck.push(mk('scout'));
  for (let i = 0; i < 2; i++) deck.push(mk('taunt'));
  for (const t of TREASURES) deck.push(mk('treasure', { treasure: t }));
  return deck;
}

export function drawFromDeck(deck, discard, rng, playerId) {
  if (deck.length === 0 && discard.length === 0) {
    return { drawn: null, deck, discard };
  }
  if (deck.length === 0) {
    deck = rng.shuffle(discard);
    discard = [];
  }
  let index = deck.findIndex((card) => !card.ownerId || card.ownerId === playerId);
  if (index < 0 && discard.length > 0) {
    deck = [...deck, ...rng.shuffle(discard)];
    discard = [];
    index = deck.findIndex((card) => !card.ownerId || card.ownerId === playerId);
  }
  if (index < 0) return { drawn: null, deck, discard };
  return { drawn: deck[index], deck: [...deck.slice(0, index), ...deck.slice(index + 1)], discard };
}

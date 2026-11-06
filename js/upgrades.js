import { chooseCardUpgrade } from './engine.js';

const OPTIONS = [
  { type: 'move', upgrade: 'stride', name: 'Long stride', effect: 'Move up to 3 cells' },
  { type: 'move', upgrade: 'rescue', name: 'Rescue', effect: 'Move 2; swapped ally reduces next hit by 1 this round' },
  { type: 'hide', upgrade: 'guard', name: 'Fortify', effect: 'Reduce your next hit by 2 this round' },
  { type: 'hide', upgrade: 'share', name: 'Cover ally', effect: 'Reduce next hit by 1 for you and one adjacent ally this round' },
];

export function showCardUpgrade(state) {
  return new Promise((resolve) => {
    const human = state.players.find((p) => !p.isAI);
    const overlay = document.createElement('div');
    overlay.className = 'upgrade-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'upgrade-title');
    overlay.innerHTML = `<section class="upgrade-content">
      <h2 id="upgrade-title">Choose a card for the next battle</h2>
      <div class="upgrade-options">${OPTIONS.map((o) => `<button class="upgrade-option" data-upgrade="${o.upgrade}" data-type="${o.type}">
        <span class="upgrade-type">${o.type.toUpperCase()}</span><strong>${o.name}</strong><span>${o.effect}</span>
      </button>`).join('')}</div>
      <button id="upgrade-skip">Keep current cards</button>
    </section>`;
    document.body.appendChild(overlay);
    overlay.querySelector('button').focus();
    overlay.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const buttons = [...overlay.querySelectorAll('button')];
      const next = (buttons.indexOf(document.activeElement) + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length;
      event.preventDefault();
      buttons[next].focus();
    });
    overlay.addEventListener('click', (event) => {
      const option = event.target.closest('[data-upgrade]');
      if (!option && !event.target.closest('#upgrade-skip')) return;
      const next = option ? chooseCardUpgrade(state, human.id, option.dataset.type, option.dataset.upgrade) : state;
      overlay.remove();
      resolve(next);
    });
  });
}

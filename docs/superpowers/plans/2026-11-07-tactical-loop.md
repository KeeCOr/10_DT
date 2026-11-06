# Tactical loop implementation

Approved in chat on 2026-11-07: response timing, before/after forecast,
evasion into counterattack, then a small post-kill card upgrade choice.

Constraints: one action ends a player's turn; preserve all existing deleted
assets and executable; no publishing, packaging or Git push in this task.
Current working source explicitly specified by user: C:/Users/bada/10_DT,
origin KeeCOr/10_DT, main. No Dragon Tactics entry in the source registry;
docs/CODEX-NAVIGATION-GUIDE.md does not exist in this repository.

1. Dragon acts last, player order remains seeded. Lock volley count at round
   start, including storm; phase escalation and scout extras wait for next round.
2. Pure action simulation for card/target preview. Round-start baseline plus
   per-action marginal changes; do not present these as independent causal credit.
3. Moving from positive expected damage to zero grants one nonstacking +1 next
   attack. Normal movement, cloak and defended harmless moves do not grant it.
4. Between nonfinal victorious fights, choose one personal move/hide card and
   one of two upgrades: stride/rescue or guard/share. It replaces one of the
   three starting cards, not an extra card or action. One personal slot per hero,
   replacing the previous choice; no permanent account progress or large deck editor.

Verification: failing behavioral tests first, full node test suite, browser
selection/preview/confirm and upgrade flow, original deletion list unchanged.
Product validation remains a human playtest: 3-round timing comprehension,
multiple meaningful alternatives, predictable outcomes and a single-boss session.

## Completed locally

All four steps implemented. Integration correction: roar now increases next-round
announced damage by 1, since its old initiative penalty has no effect with dragon
last. Personal cards are owner-bound and replace a common card, preserving 52 cards.
Target selection stages a preview on touch as well as pointer/keyboard input.

Fresh verification: 215/215 tests, JS syntax checks, diff whitespace check;
seed51/3-player/2-kill browser run through upgrade and final ranking, no JS errors.
Desktop 1440x900 and mobile 390x844 reviewed with temporary captures. Existing
23 deleted paths preserved, no commit/push/package. Product balance and human
session-length testing remain unverified. See the existing update log for details.

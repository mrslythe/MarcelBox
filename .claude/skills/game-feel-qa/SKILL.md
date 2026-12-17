---
name: game-feel-qa
description: >
  WHAMJAM's definition of done. Enforces vertical-slice builds, a deterministic server-side
  game state, party-game feel (fair timers, instant "answer received" feedback, reconnects)
  and automated multi-phone playtests before any feature is called finished. Use whenever
  building, changing or reviewing a WHAMJAM game, the lobby, or the TV/phone screens.
---

# Game Feel & QA Workflow (WHAMJAM party-game edition)

Adapted from the user's original `game-feel-qa` skill. Action-game items (coyote time,
hitstop, knockback) are replaced with their party-game equivalents.

## 0. Ask first

The user approves every step. Before starting a new feature, game, art spend or deploy,
describe what you will do and wait for a yes. Never call something final without asking.

## 1. Spec the core loop first

Before editing code, write down for the game or feature:
- **Round flow:** the phases in order (e.g. prompt → write → vote → reveal → score).
- **Win / scoring rule:** exactly how points are awarded, including ties.
- **Phone controls:** what each phone shows and can do in each phase.
- **Juice goal:** one sentence on the moment that should make the room react.

## 2. Separate state from screens

- The **server owns the game state** as a pure state machine: `state + action → new state`.
  Timers, scoring and phase changes live there and are unit-tested without a browser.
- The TV screen and phones only **render** the state and **send actions**.
- Randomness (prompt order, impostor pick) uses a seeded RNG so a round can be replayed.

## 3. Party-game feel basics

- **Instant acknowledgement:** a phone shows "Got it!" the moment a submission lands; the
  TV shows that player's avatar flip to "done". No submission ever disappears silently.
- **Fair timers:** the server is the clock. Phones show the same countdown. A short grace
  window (~500 ms) accepts answers that were sent just before zero.
- **Double-tap safe:** one tap = one action. Disable buttons after submit; the server ignores
  duplicates.
- **Reconnects:** a phone that locks, refreshes or drops Wi-Fi rejoins the same seat with
  its score using a saved token. The room survives a TV refresh.
- **Reveals have rhythm:** anticipation (drum-roll pause) → reveal → reaction sound →
  score pop. Vary sounds so repeats don't get stale.
- **Clean reset:** "Play again" and "New game" return every phone and the TV to a known state.
- **Readable from the couch:** TV text ≥ 26 px at 1080p, never color-only signals.

## 4. Never claim it works without proof

Before saying a feature is done:
- Run unit tests for the state machine.
- Run a scripted playtest with bot phones (Playwright, see `web-game-playtest`) that plays a
  full round on the TV page plus 3+ phone pages and captures screenshots.
- List exact repro steps for any remaining bug, and say what was **not** tested (e.g. real
  phones, real TV).

## 5. Flag performance risks before optimizing

Call out before they bite: oversized images on phones, animations that re-render the whole
TV screen, sending the full state on every tick, memory growth across many rounds, and
audio that fails to unlock on iOS until the first tap.

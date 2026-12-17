# Mind Meld — game spec

**One line:** the TV shows a scale (e.g. *Wholesome ↔ Unhinged*) and a clue
(*"Texting your ex happy birthday"*). Everyone secretly slides to where they think
**the group** will land. The closer you are to the group's average, the more you score.

## Round flow (6 rounds, the last one counts double)

| Phase | Length | TV | Phones |
|---|---|---|---|
| intro | 4 s (host can skip) | "ROUND n", the scale and the clue | scale + clue, host has NEXT |
| answer | 25 s | the scale, a countdown, ✓ on each seat that locked in | slider (0–100) + LOCK IN; audience slides too |
| reveal | 10 s (host can skip) | everyone's dot drops on the scale, then the group average lands with scoring rings; MIND MELD! banner if it happens | your points |
| scores | 6 s (host can skip) | leaderboard bars | your total, host has NEXT |
| final | — | winner | host: PLAY AGAIN / Back to games |

The answer phase ends early once every connected seated player has locked in.
Answers sent up to 0.5 s after the deadline still count (phone lag).

## Scoring

- **Target** = the average of the seated players' positions.
  If anyone in the audience locked in, the audience's average counts as **one extra
  player** (that is how the audience "nudges" the result).
- Distance from the target (scale is 0–100):

  | within | points |
  |---|---|
  | 4 | 100 (BULLSEYE) |
  | 9 | 60 |
  | 15 | 30 |
  | 22 | 10 |
  | further | 0 |

- **MIND MELD!** If at least 3 players locked in and they are all within 20 of each
  other, everyone who locked in gets +50.
- Round 6 doubles everything. No answer = 0 and is left out of the average.

## Edge cases

- Fewer than 2 seated answers: the target is still computed (one person is the average);
  that player gets a bullseye. Fine for a party game, no special case.
- Disconnected players are not waited for; if they reconnect during the answer phase
  they can still lock in.
- Positions are hidden from every screen until the reveal.

## Content

`content/mind-meld.json`: a list of `{ "left", "right", "clue" }`.
Rounds pick different prompts; "play again" prefers prompts that weren't just played.

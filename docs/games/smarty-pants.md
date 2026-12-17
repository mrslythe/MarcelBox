# Smarty Pants: spec

**Juice goal:** the room groans when someone says the obvious answer for 10 points, and
erupts when someone lands the deep cut for 100.

## Round flow (3 rounds, round 3 = "Double Pants", points x2)

| Phase | TV | Phones | Ends |
|---|---|---|---|
| intro (5 s) | Round number + category slams in, Mr. Zam reads it | "Look at the TV" | timer / host Next |
| answer (35 s) | Category, countdown, avatars flip to ✓ when they submit | Text box + SUBMIT, then "Got it!"; audience bets on a player | timer (+0.5 s grace) or everyone submitted |
| reveal (2.4 s per player) | One player at a time: their answer, then the stamp (+points, SPLIT, or ✗) and Mr. Zam reacts | Your own result when it's your turn | after last player |
| board (9 s) | The full secret list, most → least known, with who got each one | "Look at the TV" | timer / host Next |
| scores (7 s) | Leaderboard with this round's gains | Your rank | timer / host Next |
| final | Winner + podium | Host: Play again / Back to games | host |

## Scoring

- Each category has 4–12 answers ranked from most to least well known.
- Most known = **10**, least known = **100**, evenly spaced in between (rounded to 5).
- Not on the list, blank or no answer = **0**.
- Several players with the same answer **split** its points (rounded down to 5, min 5).
- Round 3 doubles everything.
- Audience: bets on who will score most that round. The TV shows if they called it.

## Matching answers

Case, punctuation, accents, "the/a/an" and spaces are ignored. Each answer can list
aliases ("Posh", "Posh Spice", "Victoria"). Small typos are forgiven: 1 letter off for
short answers, 2 for longer ones (8+ letters). If a typo is close to two answers, the
closest wins.

## Edge cases

- Late joiners get 0 points and play from the next answer phase.
- A dropped phone keeps its score; the round won't wait for disconnected players.
- One tap = one submit; the server ignores a second submit.
- The server owns every timer; phones only display the deadline.

## Content

Categories live in `content/smarty-pants.json` so prompts can be added without code.

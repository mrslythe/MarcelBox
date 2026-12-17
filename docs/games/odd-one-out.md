# Odd One Out — "The Interrogation Room"

One of you is faking it. Everyone gets the same secret word except one **faker**, who only
knows the category. Everyone gives a clue, the room votes, and the faker tries to walk free.

## Players

- 4–8 seated players. Extra people join as the **audience**.
- 4 rounds, a different faker each round (nobody fakes twice until everyone has). The last
  round is worth **double**.

## A round

| Phase | TV | Phones | Length |
|---|---|---|---|
| **intro** | "CASE #n", the category, "one of you doesn't know the word" | Your case file: tap to peek at the secret word, or **YOU ARE THE FAKER** + the category | 6 s |
| **clue** | Countdown, who has filed a clue | Type a clue (1–3 words, up to 24 letters), SEND | 40 s (ends early when everyone's in) |
| **evidence** | The clues get pinned to a cork board one by one, tied with red string | "Who sounds fishy?" | 2.2 s per clue + 2.5 s |
| **vote** | The board stays up, countdown, who has voted | Tap who you think the faker is (not yourself) | 30 s (ends early when everyone's in) |
| **verdict** | Mugshot lineup: votes drop onto each suspect, the most-voted gets ARRESTED, then stamped **GUILTY** or **INNOCENT** | "Eyes on the TV" | 9 s |
| **guess** *(only if the faker was caught)* | "The faker gets one last guess…" | The faker types a guess at the secret word; everyone else waits | 20 s (ends when they guess) |
| **reveal** | The secret word, who the faker was, their guess, everyone's points | Your points for the round | 9 s |
| **scores** | The scoreboard | Your total | 6 s |

The host can skip ahead on intro, evidence, verdict, guess, reveal and scores.

## Rules

- **Clues:** someone who knows the word can't use it in their clue ("No saying the word!"). Typos
  count, so "handcufs" is blocked too. The faker isn't checked: they don't know the word, and
  being stopped would give it away.
- **Votes:** every seated player votes, the faker too (to blend in). You can't vote for yourself.
- **Audience:** the audience sees the secret word and votes. Their most-picked suspect counts as
  **one extra vote** (an audience tie counts as no vote).
- **Arrest:** the suspect with the most votes is arrested. A tie for the most votes is a hung
  jury: nobody is arrested and the faker walks.

## Points (×2 in the last round)

| What happened | Who scores | Points |
|---|---|---|
| Faker caught | Everyone who voted for the faker | **+100** each |
| Faker caught, then guesses the word (typos forgiven) | The faker | **+150** |
| Faker escaped (wrong arrest or hung jury) | The faker | **+250** |

## Content

`content/odd-one-out.json`: a list of `{ "category", "word", "aliases"? }`. Aliases are other
spellings the faker's guess should also accept (e.g. "Chuck E Cheese" / "Chuck E. Cheese's").
Load another pack with `ODD_PACK=path npm start`.

## Privacy

The TV never receives the secret word or the faker until the reveal. Each phone gets its own
copy of the game state: only its own secret card (the word, or "faker").

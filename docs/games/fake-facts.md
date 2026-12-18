# Fake Facts — "The Trashy Tabloid"

Lie convincingly. Spot the truth. The TV shows a weird-but-true fact with a blank. Everyone writes
a fake answer good enough to fool the room; the real answer gets mixed in with the lies.

## Players

- 3–8 seated players. Extra people join as the **audience**.
- 5 rounds; the last one is worth **double**.

## A round

| Phase | TV | Phones | Length |
|---|---|---|---|
| **intro** | "EXTRA! EXTRA!" and the headline with a blank | The headline | 5 s |
| **write** | Countdown, who has turned in a lie | Type a fake answer (up to 40 letters), SEND | 45 s (ends early when everyone's in) |
| **pick** | Every answer as a newspaper clipping, shuffled, the truth hidden among them | Tap the one you think is TRUE (you can't pick your own lie) | 30 s (ends early when everyone's in) |
| **reveal** | One clipping at a time: who fell for it, then a **FAKE!** stamp and who wrote it. The truth goes last with a **TRUE!** stamp | Your points | 1.5 s + 3 s per picked answer + 3.5 s |
| **scores** | The scoreboard | Your total | 6 s |

The host can skip ahead on intro, reveal and scores.

## Rules

- **Lies:** a lie that's the real answer (typos forgiven) is refused: "Too close to the truth!"
  That tells you the answer, so you'll probably pick it, which is part of the fun.
- **Same lie twice:** two players who write the same lie share one clipping, and both get the
  points for everyone it fools.
- **No lie:** players who don't write one just have no clipping that round.
- **Picks:** seated players can't pick their own lie. Lies nobody picked are dimmed in the reveal.
- **Audience:** picks too. Each audience pick on a lie counts as **half a fooled player**.

## Points (×2 in the last round)

| What happened | Who scores | Points |
|---|---|---|
| You picked the truth | You | **+100** |
| A player picked your lie | You (each author, if shared) | **+50** per player fooled |
| An audience member picked your lie | You | **+25** each |

Seat scores on the TV only move once the reveal is over, so they don't spoil the order.

## Content

`content/fake-facts.json`: a list of `{ "fact", "answer", "aliases"? }`. The fact must contain
`____` where the blank goes. Aliases are other ways of writing the answer, so a lie can't sneak
through as a respelling of the truth. Load another pack with `FAKE_PACK=path npm start`.

## Privacy

Before the reveal, nobody (TV or phones) learns which clipping is true or who wrote what. Each
phone only learns which clipping is its own (so it can't pick it).

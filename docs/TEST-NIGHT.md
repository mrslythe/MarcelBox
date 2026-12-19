# WHAMJAM test night

The first real night: your laptop, your TV, your home Wi-Fi, real friends. The goal is to find
out what's fun, what drags and what breaks. Afterwards, send me the feedback list (section 4) and
I'll fix what comes back.

## 1. A day or two before

- [ ] **Get the game onto your laptop.** On GitHub, open `mrslythe/MarcelBox`, switch the branch
      to `claude/relaxed-brahmagupta-dwg7u6`, then **Code → Download ZIP** and unzip it.
      (With git: `git clone` the repo, then `git checkout claude/relaxed-brahmagupta-dwg7u6`.)
- [ ] Install **Node.js 22+** (nodejs.org) and run `npm install` in the folder.
- [ ] Do the **2-minute self-test** in `docs/GAME-NIGHT.md`, with the laptop plugged into the TV.
- [ ] Try joining from **one iPhone and one Android** if you have both in the house.
- [ ] Invite **4 to 8 people**. Odd One Out needs at least 4. A 9th or 10th person is fine: they
      join the audience, which is worth testing too.

## 2. On the night

- [ ] Laptop on power, sleep off, terminal window left open (don't close it: that stops the game).
- [ ] `npm start`, open `http://localhost:3000` in Chrome, click once, press **F**.
- [ ] Before the first game, tell people two things: *"Scan the code, the first one in is the host,"*
      and *"answer the 3 questions about you on your phone: they come back later."*
      Then let the game explain itself. If you find yourself explaining a rule out loud, write
      down which one: that's a screen I need to fix.

**Suggested order (about 70 to 85 minutes):**

| # | Game | Why here |
|---|---|---|
| 1 | Smarty Pants | Easiest to get. Warms everyone up. |
| 2 | Mind Meld | Gets people arguing. Good second game. |
| 3 | Odd One Out | Needs a bit of trust and attention. Best once people are loose. |
| 4 | Fake Facts | Most writing. Funniest when people know each other's humor. |
| 5 | Encore | Whatever the room asks for. **Which one they ask for is the most useful thing you'll learn.** |
| 6 | The WHAMMYs | The host taps **End the night** (twice). Awards, Player of the Night, then the movie poster. About 2 minutes. Ask people to save the poster. |

**Things that happen on their own, so you know they're not bugs:**

- **ABOUT YOU rounds.** Some rounds use what people typed on their phone. In Fake Facts the person
  it's about sits that round out (their answer is the truth).
- **Marks on faces.** Crowns, dunce caps, halos and so on appear as the night goes. The phone says why.
- **"Previously on WHAMJAM..."** after each game, and Mr. Zam quoting things people typed earlier.
- **Evil Zam.** About 1 game in 3 the TV glitches, Mr. Zam's red devil twin takes over one round, and
  that round's winner steals points from the leader. If the room hates it, the host can switch him
  off in the lobby (**😈 Evil Zam hijacks**). Write down how people reacted either way.

**While playing, keep a scrap of paper (or your notes app) and jot down:**

- Any moment people were **confused** or asked "what do I do now?"
- Any moment it **dragged** (people looking at their phones for other things)
- The **biggest laughs**: which prompt, which Zam line, which reveal
- Any **ABOUT YOU** round or Mr. Zam quote that got a reaction (or fell flat)
- Whether the leader **cared when Evil Zam stole** from them
- Any **phone that dropped**, froze or showed something wrong (which phone, which game, which screen)
- If anything **crashes**: take a photo of the TV and of the terminal window. That photo is gold.

Don't stop the night to fix things. Use the "When something goes wrong" table in
`docs/GAME-NIGHT.md` and keep going.

## 3. Right after (5 minutes, while it's fresh)

Ask the room two questions and write down the answers:

1. "Which game would you play again right now?"
2. "What was the most annoying thing?"

## 4. Feedback list (send this back to me)

Copy this into a message, fill in what you can, skip what you don't know.

```
TEST NIGHT FEEDBACK
Players: __   Phones: __ iPhone / __ Android   TV hookup: HDMI / casting

For each game: fun 1-5 · length (short / right / long) · timers (rushed / right / slow)
Smarty Pants:  fun _  length ____  timers ____  notes:
Mind Meld:     fun _  length ____  timers ____  notes:
Odd One Out:   fun _  length ____  timers ____  notes:
Fake Facts:    fun _  length ____  timers ____  notes:

Which game did they ask to play again?
Which game flopped, and why?
Prompts that killed (quote them):
Prompts that flopped or were too tame / too much:
Confusing moments (game + screen):
Things you had to explain out loud:

Joining: easy / some trouble (what?):
Phones that dropped or froze (which phone, when):
Could everyone read the TV from the couch? yes / no (what was small?)
Sound: music too loud / right / too quiet · any sound that got annoying?
Mr. Zam: funny / fine / annoying · any line that got old?

About-you questions: did people answer? fun / skipped / awkward · any question to drop:
ABOUT YOU rounds: best one · any that felt too personal:
Mr. Zam quoting earlier answers: funny / didn't notice / repetitive
Marks on faces: noticed? · any that felt unfair:
"Previously on WHAMJAM...": fun / too long / skipped
Evil Zam: how many times · loved / fine / annoying · did the host switch him off?
The WHAMMYs: right length? · any award that made no sense:
Movie poster: did people save it? · title and credits funny? · anything that looked wrong:

Anything broken (photos welcome):
One thing you'd change before the next night:
```

## 5. What happens next

I read the feedback, sort it into **fix now** (bugs, confusion, timers) and **ideas** (new prompts,
new games, bigger changes), and send you that list. As always, I won't start on any of it until
you say go.

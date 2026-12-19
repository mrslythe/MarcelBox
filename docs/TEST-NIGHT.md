# WHAMJAM test night

The first real night: your Windows laptop on the TV by HDMI, your home Wi-Fi, 4 or 5 friends.
The goal is to find out what's fun, what drags and what breaks. The laptop writes most of it down
for you (the **night log**, with everyone's ratings from their phones). Afterwards you send me that
file and a few notes (section 5), and I sort out what to fix.

## 1. Once, a few days before (about 20 minutes)

- [ ] **Install Node.js 22 or newer** from nodejs.org (the **LTS** button, then next, next, finish).
- [ ] **Get the game.** On GitHub open `mrslythe/MarcelBox`, switch the branch to
      `claude/relaxed-brahmagupta-dwg7u6`, then **Code → Download ZIP**. Right-click the ZIP,
      **Extract All**, and put the folder somewhere easy like Documents.
- [ ] **Open a terminal in that folder.** Open the folder in File Explorer, click the address bar
      at the top, type `cmd` and press Enter. A black window opens, already in the right folder.
      (Use this, not PowerShell: PowerShell sometimes refuses to run `npm`.)
- [ ] Type `npm install` and press Enter. It needs internet this once and takes a minute.
- [ ] Type `npm run ready` and press Enter. Every line should get a ✓. If a line has ✗ or !, it
      says what to do on the next line (→). Fix it and run `npm run ready` again.

## 2. The day before: a 10-minute dry run

- [ ] Laptop plugged into power and into the TV with the HDMI cable. Press **Windows key + P** and
      pick **Duplicate** (or **Second screen only**).
- [ ] Sound: click the speaker icon in the taskbar and pick the TV.
- [ ] In the folder's black window: `npm run ready`, then `npm start`. Wait for **WHAMJAM is on!**
- [ ] The first time, Windows asks if Node.js may use the network: tick **Private networks** and
      click **Allow**. If phones can't join later, your Wi-Fi is probably set to "Public": Settings →
      Network & internet → Wi-Fi → your network → **Private network**.
- [ ] Open **Chrome** at `http://localhost:3000`, click once (sound on), press **F** (fullscreen).
- [ ] Scan the QR code with your phone, join, start Smarty Pants, play one round, then
      **◀ Quit to games** twice. If all that works, you're set. **Ctrl+C** in the black window stops it.
- [ ] If you have them in the house, try joining with **one iPhone and one Android**.

## 3. On the night

- [ ] Laptop plugged in. Sleep off for tonight: Settings → System → Power (& battery) → screen and
      sleep → **Never** when plugged in.
- [ ] Open the black window in the WHAMJAM folder (step 1), `npm run ready`, then `npm start`.
      **Leave that window open all night**: closing it stops the game.
- [ ] Chrome at `http://localhost:3000`, click once, press **F**.
- [ ] Before the first game, tell people two things: *"Scan the code, the first one in is the host,"*
      and *"answer the 3 questions about you on your phone: they come back later."*
      Then let the game explain itself. If you find yourself explaining a rule out loud, write
      down which one: that's a screen I need to fix.
- [ ] Host tools to know: **⏸** next to HOST pauses everything (clocks stop, typing stays) and
      **▶ RESUME** carries on. If someone leaves early, the lobby shows **Gone home?** on the host's
      phone: two taps removes them. Try the pause once mid-game so we know it works.

**Suggested order for 4 or 5 people (about 70 minutes):**

| # | Game | Why here |
|---|---|---|
| 1 | Smarty Pants | Easiest to get. Warms everyone up. |
| 2 | Mind Meld | Gets people arguing. Good second game. |
| 3 | Odd One Out | Needs **at least 4** connected, so play it while everyone is still there. |
| 4 | Fake Facts | Most writing. Funniest when people know each other's humor. |
| 5 | Encore | Whatever the room asks for. **Which one they ask for is the most useful thing you'll learn.** |
| 6 | The WHAMMYs | The host taps **End the night** (twice). Awards, Player of the Night, then the movie poster. |
| 7 | Feedback | Under the poster, every phone asks for star ratings and two short lines. **Ask everyone to do it before they go**: the TV counts who has. |

With 4 or 5 people everyone plays every game. In a Fake Facts **ABOUT YOU** round the person it's
about sits out, so at 4 players that round has 3 writers. That's expected.

**Things that happen on their own, so you know they're not bugs:**

- **ABOUT YOU rounds.** Some rounds use what people typed on their phone.
- **Marks on faces.** Crowns, dunce caps, halos and so on appear as the night goes. The phone says why.
- **"Previously on WHAMJAM..."** after each game, and Mr. Zam quoting things people typed earlier.
- **Evil Zam.** About 1 game in 3 the TV glitches, Mr. Zam's red devil twin takes over one round, and
  that round's winner steals points from the leader. If the room hates it, the host can switch him
  off in the lobby (**😈 Evil Zam hijacks**). Write down how people reacted either way.

**What the laptop writes down for you (the night log):** every game and round and how long each
screen stayed up, who joined and on which phone, phones dropping and coming back, anything that
went wrong on a screen, the WHAMMYs, and the feedback from the phones. It does **not** write down
what people typed in the games or the about-you answers.

**So you only need to jot down what a log can't see:**

- Any moment people were **confused** or asked "what do I do now?"
- Any moment it **dragged** (people looking at their phones for other things)
- The **biggest laughs**: which prompt, which Zam line, which reveal
- Whether the leader **cared when Evil Zam stole** from them
- If anything **crashes**: take a photo of the TV and of the black window.

Don't stop the night to fix things. Use the "When something goes wrong" table in
`docs/GAME-NIGHT.md` and keep going.

## 4. Right after (5 minutes, while it's fresh)

Ask the room two questions and write down the answers:

1. "Which game would you play again right now?"
2. "What was the most annoying thing?"

## 5. Send me back

1. **The night log.** In the WHAMJAM folder there is a `logs` folder. Right-click it and choose
   **Compress to ZIP file** (older Windows: **Send to → Compressed (zipped) folder**), then attach
   the ZIP here in our chat. It has your friends' names and their feedback, nothing they typed in
   the games.
2. **Your notes**, filled in where you can:

```
TEST NIGHT NOTES
Players: __   Phones: __ iPhone / __ Android

Which game did they ask to play again?
Which game flopped, and why?
Prompts that killed (quote them):
Prompts that flopped or were too tame / too much:
Confusing moments (game + screen):
Things you had to explain out loud:
Moments that dragged:
Could everyone read the TV from the couch? yes / no (what was small?)
Sound: music too loud / right / too quiet · any sound that got annoying?
Mr. Zam: funny / fine / annoying · any line that got old?
About-you questions: fun / skipped / awkward · any question to drop:
ABOUT YOU rounds: best one · any that felt too personal:
Evil Zam: loved / fine / annoying · did the leader care?
Movie poster: did people save it? · anything that looked wrong:
The two questions (section 4):
Anything broken (photos welcome):
One thing you'd change before the next night:
```

## 6. What happens next

I read the log and your notes, sort it all into **fix now** (bugs, confusion, timers) and **ideas**
(new prompts, new games, bigger changes), and send you that list. As always, I won't start on any of
it until you say go.

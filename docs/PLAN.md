# WHAMJAM — Plan (draft for approval)

Private party games for game night. One TV, everyone plays on their phone. Adult content.

## How it works on game night

1. Your laptop plugs into the TV (HDMI) and runs WHAMJAM.
2. The TV shows a 4-letter room code and a QR code.
3. Friends on the same Wi-Fi scan the QR (or type the address) and enter the code + a name.
4. Up to **8 players**, plus an **audience** (anyone past 8) who vote and can sway scores.
5. Host picks a game from the WHAMJAM menu. "Play again" or back to the menu after each game.

Running on your own laptop means **no hosting costs**. Optional later: put it online
(Render/Railway, ~$0–7/month) so it works without the laptop.

## Mr. Zam (WHAMJAM's host mascot)

An original character, built from three influences without copying any of them:
- **Personality: gentle kids'-TV neighbor.** Soft-spoken, overly polite, cardigan and
  sneakers, calm "hello, friends" energy that clashes nicely with the adult prompts.
- **Look: spiky, angular gothic cartoon.** Oversized head, huge glossy eyes, tiny pointed
  limbs, thick black outlines, a slightly creepy-cute vibe. His own colors (e.g. lavender
  skin, mustard cardigan) so he isn't mistaken for any existing character.
- **Animation: wobbly hand-drawn line art.** Outlines that jitter every few frames ("line
  boil"), big rubbery squash-and-stretch reactions. Line boil is done in code, so every
  pose looks alive without extra art.

He hosts everything: greets people in the lobby, explains each game, reacts to reveals.

**Art plan:** 4 concept options first (~40 credits) → you pick one → ~8 poses (wave,
explain, shocked, laugh, judge, thinking, celebrate, sad) on transparent backgrounds
(~80 credits) → 4 game title cards + backgrounds (~100 credits). **About 220–300 of your
1,633 credits in total.** OpenArt prompts describe the traits, not other shows by name.

## Lobby & game picker (TV)

1. **Join screen:** big room code + QR, Mr. Zam waving, each player's avatar pops in with
   their name as they join.
2. **Game picker:** all four games as big cards on the TV (like TV channels on
   "WHAMJAM-TV"). The host steers with their phone (left/right + select); the selected card
   grows and wobbles.
3. **Overview screen** after selecting a game, before it starts:
   - title card + Mr. Zam explaining the rules in 3 short lines,
   - a tiny animated example round (e.g. Smarty Pants: three fake answers revealing points),
   - player count, rough length (~10–15 min), and the audience role,
   - **Start** or **Back to games** on the host's phone.
4. After a game: scoreboard → **Play again** or **Back to games**.

## The games

### 1. Smarty Pants (obscure answers win)
- TV shows a category with a hidden list, e.g. *"Name a Pixar movie"* (list of ~10).
- Each player secretly types one answer on their phone.
- Reveal: answers are matched to the list (typo-tolerant). Each list item has a
  popularity rank: **the less-known the answer, the more points** (top answer = 10,
  most obscure = 100). Wrong or off-list = 0. Two players with the same answer split it.
- Audience: bets on which player gets the most points.
- Rankings come from our prompt files; you can rank them by gut, or from a Google Sheet
  survey like your Fast Money boards.

### 2. Mind Meld (land on the same spot)
- TV shows a scale, e.g. **Mild ↔ A Crime**, and a clue: *"Pineapple on pizza"*.
- Everyone drags a slider on their phone to where they think the group will land.
- Points for being close to the group average; bonus if everyone is within a tight band
  ("MIND MELD!" moment). Later variant: one player gives the clue, others guess.

### 3. Odd One Out (find the faker)
- Everyone gets the same secret word, except one impostor who only gets the category.
- Each player types a one-word clue; clues reveal on TV one by one.
- Everyone votes for the impostor. Caught = players score; escaped = impostor scores big.
  A caught impostor gets one guess at the secret word to steal points back.

### 4. Fake Facts (bluff the room)
- TV shows a strange-but-true fact with a blank: *"In 2019, a man in Florida was arrested for ____."*
- Everyone writes a believable fake answer. The real answer is mixed in.
- Points for picking the truth, and for every person your lie fooled.
- Audience votes count as half a fooled player.

## Sample prompts (tone check — I'll draft ~40 per game after you approve)

**Smarty Pants:** Name a sex position that sounds made up · Name a drug-store item people
buy embarrassed · Name a "Real Housewives" city · Name a hangover cure people swear by ·
Name an ex-boyfriend red flag · Name a Pixar movie.

**Mind Meld:** Scale *Wholesome ↔ Unhinged*: "Texting your ex happy birthday" ·
*Totally fine ↔ Divorce* : "Your partner finishes the show without you" ·
*Cheap date ↔ Bankruptcy*: "Olive Garden".

**Odd One Out:** Category *Things in a bedroom drawer* / secret word "handcuffs" ·
Category *Bad first-date spots* / secret "Chuck E. Cheese" · Category *Hangover foods* /
secret "Pedialyte".

**Fake Facts:** "The world's first vending machine sold ____." (holy water) ·
"In ancient Rome, people used ____ as mouthwash." (urine) ·
"A group of flamingos is called a ____." (flamboyance)

You can add your own prompts in simple files (one per game) any time.

## Look & sound

- Original style: thick outlines, hand-drawn cartoon, bright highlighter colors on a dark
  "late-night" background. A WHAMJAM mascot + one character/host per game.
- **Art:** OpenArt for the mascot, game title cards and backgrounds (you have **1,633
  credits**; I'll quote the exact cost before generating anything). I'll draw UI, buttons,
  avatars and effects in code (SVG/CSS) so they stay sharp on the TV.
- **Free sources worth using:** Kenney.nl (CC0 UI sounds, icons), Google Fonts (free
  fonts), game-icons.net (CC BY: credit needed), Pixabay sound effects/music (free
  license). I'll keep a credits file for anything that needs attribution.

## Tech (all free)

- **Node.js + TypeScript** server with **Socket.IO** for real-time phone ↔ TV messages.
- **Vite** web pages: `/` = TV screen, `/play` = phone controller.
- Game logic as a tested state machine on the server (per the `game-feel-qa` skill).
- Automated playtests: a bot TV + bot phones in Playwright, with screenshots.

## What you need

- A laptop with an HDMI cable to the TV, Node.js installed (free, nodejs.org), Chrome.
- Home Wi-Fi where phones can reach the laptop (guest networks sometimes block this).
- 2–3 real phones for test nights.

## Milestones (each one needs your OK before I start it)

1. **Lobby:** room code, QR join, names/avatars, reconnects, game picker + overview screens with placeholder Mr. Zam. *(vertical slice)*
2. **Smarty Pants** fully playable + playtested with bots + first prompt pack.
3. **Mind Meld**
4. **Odd One Out**
5. **Fake Facts**
6. Art pass with OpenArt + sound + polish; a real game-night test with you. Plan below.

### Milestone 6 plan (your picks: music + real SFX, all three art items, phone hardening,
### bigger packs, a game-night guide, test night on the laptop over home Wi-Fi)

Each step is pushed with screenshots, and I stop to ask before the next one.

1. **Sound (free).** Replace the code beeps with real CC0/free sound effects (Kenney.nl, Pixabay)
   and add a short music loop per show (quiz-show bounce, cosmic hotline hum, noir jazz, tabloid
   newsroom) plus a lobby loop. Music ducks under reveals and stings. TV gets a mute and volume
   button; the host's phone can mute too. Everything credited in `CREDITS.md`.
   **Built:** 20 Kenney CC0 effects (each show has its own jingle family: pizzicato, steel drum,
   sax, hip-hop hits) and 5 Kevin MacLeod loops (CC BY 4.0: "Monkeys Spinning Monkeys", "Fluffing
   a Duck", "Ether Vox", "Night on the Docks - Sax", "Sneaky Snitch"). TV keys M / N / + / -, a
   corner speaker button, host mute on the phone, a `/soundcheck` page to hear everything.
2. **Phone hardening (free).** Keep phone screens awake during a game, vibrate on taps and when
   it's your turn, fix iPhone quirks (keyboard covering the input, sound unlock, zoom on focus),
   smooth reconnect after a phone locks or switches apps, and a bot test that locks and unlocks
   phones mid-round.
   **Built:** keep-awake (Wake Lock on https, a silent looping video on plain http), tap / your-turn /
   5-second / refused buzzes (Android), a yellow your-turn flash and a switch tick on taps (iPhone,
   iOS 18+), instant reconnect after a lock or app switch, drafts that survive a reload, the input
   kept above the keyboard, a turn-upright hint, no pull-to-refresh. Bot test: `playtest:phone`.
   Not testable here: how it feels on real phones (that's the test night).
3. **Bigger prompt packs (free).** Double every pack to about 90 entries, then you review the new
   ones before they go in. A check that no fact or prompt repeats inside a game night.
   **Built:** the room remembers what each game played tonight (never-played first, then the least
   recent), unit-tested. **Approved and merged:** packs are now Smarty Pants 94, Mind Meld 104, Odd One
   Out 91, Fake Facts 102 (the list you reviewed is kept in `docs/review/new-packs.md`). A unit
   test checks the live packs for repeats and for Fake Facts truths typed as lies.
4. **Art (OpenArt, needs your OK on the budget first).** Seedream 5.5, the model used for all
   existing art, at 1K (enough for the TV size these show at):
   - Mr. Zam reactions in costume: cheering, laughing, shocked × 4 shows = 12 images, made from his
     existing costume art as a reference (13 credits each + about 2 per reference) ≈ **180**.
   - WHAMJAM logo: 4 options to choose from (9 credits each) ≈ **36**.
   - Winner trophy per show: 4 images from a reference (≈15 each) ≈ **60**.
   - Total ≈ **276 credits**, cap **330** including retries. Balance today: 1,337 → about 1,000
     left afterwards. Prices are for 1K; 2K would cost about twice as much.
   **Built:** 244 credits spent (16 Seedream 5.5 jobs at 13 + 4 logos at 9; balance about 1,093).
   12 costume reactions in `client/public/art/zam/<game>-excited|laugh|shocked.webp`: during a game
   every cheer, laugh and gasp uses that show's costume (`setCostume` in `client/mascot.ts`). 4 trophies
   in `client/public/art/trophies/` rise up next to the winner on each final screen. Checked in
   `playtest:smarty`. Logo: you picked option C (game-show lights); it is on the TV splash, lobby,
   phone join screen and tab icon (`client/public/art/logo.webp`, `client/public/icon.png`).
5. **Game-night guide (free).** One page: laptop to TV (HDMI or casting), start command, joining
   with the QR code, home Wi-Fi checks, what to do if a phone drops, and a 2-minute pre-party
   self-test.
   **Built:** `docs/GAME-NIGHT.md`. Also fixed `npm start`, which used Mac/Linux-only syntax and would
   have failed on a Windows laptop; it now builds the pages and starts in one step on any OS.
6. **Test night with you.** You run it on your laptop over home Wi-Fi with real friends. I give
   you a short feedback list (too long? too slow? which game flopped?), then fix what comes back.
   **Ready:** checklist, running order and feedback list in `docs/TEST-NIGHT.md`. Waiting on your night.

### Milestone 7: make the night about your friends (draft for approval)

Your picks: personal prompts (from the players), night memory with callbacks, end-of-night awards,
the evil-twin pirate broadcast (rare), avatars that change through the night, and a movie poster
of the night. Built **before** the test night, so the first night is the full experience.
Each step is its own commit, and I ask before starting each one.

1. **Night memory (free, the foundation).** The room keeps a log of the whole night: every answer,
   lie, vote, accusation, win and loss, per player, across all games. Nothing new on screen yet;
   steps 3 to 6 all read from it. It lives only in the laptop's memory and is gone when the
   server stops.
   **Built:** `server/night.ts`. The room watches each change; when a round reaches its scores
   screen it records the prompt, who typed what, votes, lies, who fooled whom and points; when a
   game ends it records the scores and winner(s). `nightStats` counts it up per player (wins,
   round wins, blanks, deep cuts, bullseyes, caught lying, wrong accusations, fooled / fell for,
   ...) and `nightQuotes` lists what people typed. Never sent to screens. Tests: `night.test.ts`
   plays full games of all four through the room.
2. **Personal prompts (free).** When you join, your phone asks 3 quick questions about you (picked
   at random from a pool of about 30, e.g. *"Your most embarrassing celebrity crush"*, *"Worst
   thing you've done while drunk"*, *"Your toxic trait"*). You can skip any. The games then mix in
   personal rounds:
   - **Smarty Pants:** "Name a player who..." categories built from the room.
   - **Mind Meld:** clues built from answers, e.g. *Dev's toxic trait: "replies in 3 days"* on a
     *Forgivable ↔ Dealbreaker* scale.
   - **Odd One Out:** the secret word can be a player's answer, with the room as the category.
   - **Fake Facts:** *"____'s most embarrassing crush is ____."* Everyone lies, the truth is the
     player's own answer (and that player sits that one out).
   About 1 round in 3 is personal when enough people answered; the rest stay from the packs.
   **Built:** `content/about-you.json` (32 questions, each with how the TV names it, a Fake Facts
   sentence and a Mind Meld scale) and `server/personal.ts`. Seated players get 3 questions at
   join, spread so the room gets different ones; the audience gets none. The phone shows one at a
   time in the lobby and game overview (Save / Skip, "1 of 3"); answers stay on the server and
   never reach a screen until a round uses them. Personal rounds: Smarty round 2 ("Name a player
   who..." from tonight's stats, only once there's history), Mind Meld rounds 2 and 5, Odd One Out
   case 3 (answers of 3 words or fewer; the writer is never the faker), Fake Facts rounds 2 and 4
   (the player it's about sits out and their phone says *"This one's about you!"*). Never the last
   (double) round, and each answer is used once a night. The TV stamps **ABOUT YOU** and Mr. Zam
   has his own lines for them. Tests: `personal.test.ts`, `npm run playtest:about` (18 checks).
   Screens: `docs/screens/about-*.png`.
3. **Avatars that change through the night (free, drawn in code).** Your face picks up marks as
   things happen: a crown for each win, a bandage when you're caught lying, a halo after being
   wrongly accused, sweat after a big loss, a dunce cap for zero points, and so on. It shows on
   the TV and your phone.
   **Built:** 8 marks, worked out on the server from tonight's stats (`server/marks.ts`) and sent
   with each player; drawn over the faces in code (`client/common.ts`):

   | Mark | Earned by |
   |---|---|
   | Crown (with a count) | winning a game |
   | Halo | being arrested while innocent (Odd One Out) |
   | Dunce cap | 3 rounds with zero points (a crown beats it) |
   | Antennae | 2 Mind Meld bullseyes |
   | Bandage | getting caught faking (Odd One Out) |
   | Bandit mask | lies that fooled 3 people (Fake Facts) |
   | Nerd glasses | 3 deep cuts (Smarty Pants; the mask covers them) |
   | Cold sweat | coming last in a game |

   Marks land when a round's scores show or a game ends. On the TV the mark pops onto the seat
   with its name and a ding; the player's phone face gets it too, with a note saying why. They
   last all night (until the server stops) and show everywhere a face is drawn. Tests:
   `marks.test.ts`, `npm run playtest:avatars` (16 checks). Screens: `docs/screens/marks-*.png`.
4. **Callbacks (free).** Mr. Zam quotes things players typed earlier (*"An hour ago Kat said the
   answer was 'my ex'. Bold."*), and a short **"Previously on WHAMJAM..."** recap with the night's
   best moments plays between games.
   **Built:** `server/callbacks.ts`. **Callbacks:** at a round intro, about 45% of the time, Mr.
   Zam quotes something a player typed earlier tonight and already saw on the TV: a Smarty answer
   (teased if it wasn't on the list), an Odd One Out clue (outed if they were the faker) or a Fake
   Facts lie written into the fact ("...wanted us to believe "X". 2 people did."). It says when
   ("About 20 minutes ago"), never repeats a quote, skips players who left, the double round and
   ABOUT YOU rounds, and the intro gets 3 extra seconds so he can finish. **Previously on
   WHAMJAM:** back in the lobby after a game, the TV plays up to 4 cards over the channel picker:
   the champion, then the best of the big lie, injustice (innocent arrest), busted / great escape,
   deep cut, not on the list, one brain, mind reader, way off and rock bottom. About 4 seconds a
   card; plays once per game; the host moving the picker cuts it short. Tests:
   `callbacks.test.ts`, `npm run playtest:callbacks` (11 checks, `CALLBACK_CHANCE=1`). Screens:
   `docs/screens/recap-*.png`, `callback-intro.png`.
5. **The WHAMMYs (free).** When the host ends the night, Mr. Zam hands out awards from the night
   memory: Most Gullible, Best Liar, Hive Mind, Worst Detective, Never Shuts Up, Comeback Kid and a
   few more, one trophy moment each, then the overall winner.
   **Built:** `server/whammys.ts`, `client/whammys-tv.ts`. After at least one game, the host's phone
   shows **End the night: the WHAMMYs** (tap twice). The TV runs the show, server-timed so the
   phones follow: each award is announced with up to 3 nominees (seat order, no spoilers; the
   nominees' phones say "You are nominated!"), a drumroll, then the winner in a spotlight with a
   plaque saying why, a fanfare and a Mr. Zam quip; the winner's phone buzzes "THAT'S YOU!".
   Up to 6 awards from 12: Best Liar, Most Gullible, Worst Detective, Master of Disguise, Hive
   Mind, Most Wanted, Deepest Cuts, Comeback Kid, Never Shuts Up, Truth Seeker, The Blank Stare,
   Participation Trophy. They're spread out so as many people as possible get one; ties share.
   Last: **Player of the Night** (most wins, then points) with all four trophies and the list of
   the night's winners; each phone lists its own WHAMMYs. The host can skip ahead, or go back to
   the lobby to keep playing (the night carries on). Tests: `whammys.test.ts`,
   `npm run playtest:whammys` (18 checks). Screens: `docs/screens/whammys-*.png`.
6. **The movie poster (art credits).** After the awards, the TV builds a movie poster of the night:
   - the overall winner as the star in the middle (their avatar with all their marks), the
     others in the cast row;
   - a made-up title and tagline built from the night (e.g. *"WHAMJAM: THE LIE THAT FOOLED
     EVERYONE"*), with the best lie and a personal answer as quote blurbs ("★★★★★ *'Unhinged'*");
   - the awards as festival laurels, and a credits block with every player's role
     ("Dev as The Gullible One");
   - a PG/R-style rating box (*"Rated W for Whamjam"*).
   It can be saved as an image on the laptop, and every phone gets a **Save poster** button.
   Art: 2 poster backdrops to choose from.
   **Built:** your picks: thriller + comedy backdrops, "about you" answers only if they already came
   up in a round, up to 72 credits (48 spent: 2 Seedream 5.5 images at 2K, no retries needed;
   balance about 1,045). `server/poster.ts` makes up the poster when the night ends; `client/poster.ts`
   draws it on a canvas (the same drawing on the TV and phones). It comes after Player of the Night:
   by itself after 15 seconds, or when the host taps **MOVIE POSTER ▶**. A night of lies and
   accusations gets the neon thriller backdrop; quiz and Mind Meld nights get the comedy one. The
   title comes from the first WHAMMY (Best Liar: *"Don't Trust Dev"*), with a tagline, two 4-5 star
   quote blurbs (the lie that fooled the most people, an "about you" answer already shown, or a
   review by Mr. Zam), Player of the Night in the spotlight with all their marks, the cast row, up
   to 4 WHAMMY laurels, the credits ("Sam as The Gullible One"; no award = "Henchman #2"), a
   "Rated W" box, the logo and the date. The TV shows it in a light-bulb frame with a Save button
   for the laptop; phones show it as a picture with **Save poster** (share sheet where the phone
   offers one, otherwise a download; press and hold also saves it). Tests: `poster.test.ts`,
   `npm run playtest:whammys` (24 checks). Screens: `docs/screens/poster-*.png`.
7. **Pirate broadcast (art credits).** About 1 game in 3, static takes over the TV in the middle
   of a game and **Mr. Zam's evil twin** (same face, goatee, leather jacket) hijacks one round:
   shuffled answers, a "steal the leader's points" round, or a 5-second lightning round. Then Zam
   gets the channel back. The host can turn it off.
   Art: the evil twin (taunting, laughing, chased off) and a pirate title card.
   **Built:** your picks: **Evil Zam** (design B, then made a red devil: neon green eyes, horns,
   small red cape, a trident, the moustache kept) and one hijack, **steal from the leader**. Art:
   89 credits as approved (2 design tries, the red devil redesign that is also his taunting pose,
   laughing and chased-off poses, and a "PIRATE BROADCAST" title card; balance about 956).
   `server/pirate.ts` plans it when a game starts: about 1 game in 3, one middle round (never the
   first, the double round or a personal round). At that round's intro the TV glitches into static
   and the title card, Evil Zam jumps in pointing at the room and names the leader. During the
   round a PIRATE ROUND badge stays up and he peeks from the corner; phones show a banner (the
   leader's says "Evil Zam is after YOUR points!"). When the round is scored, its winner takes as
   many points as they won this round, straight from the leader (never more than the leader has;
   ties both steal; nothing if the leader wins it or nobody scores). The TV shows "JESS stole 20
   points from MARCEL!" with him laughing, the scoreboard counts the steal (+/−), the thief's and
   victim's phones buzz, then Mr. Zam chases him off ("Get OFF my channel!"). No leader yet = no
   hijack. The host's phone has **😈 Evil Zam hijacks: ON/OFF** in the lobby (on by default).
   Tests: `pirate.test.ts`, `npm run playtest:pirate` (16 checks). Screens: `docs/screens/pirate-*.png`.
8. **Full playtest and docs.** Every new feature gets bot checks, then the guide and
   `docs/TEST-NIGHT.md` are updated for the new features.
   **Built:** `npm run playtest:all` builds once and runs all 12 bot playtests one after another,
   with a pass/fail summary at the end. A whole-night check (`full-night.test.ts`) plays 4 games
   with 4 bots and every new feature on at once: about-you answers become personal rounds, Mr.
   Zam quotes earlier answers, Evil Zam hijacks rounds and steals from the leader, faces get marks,
   then the WHAMMYs and the poster. It also checks that answers no round used never reach any
   screen, and that switching Evil Zam off keeps a game clean. The Mind Meld playtest no longer
   taps NEXT while the TV moves on by itself (that was the flaky run). `docs/GAME-NIGHT.md` has
   new "what to do" rows (Evil Zam off, a regretted answer, saving the poster), and
   `docs/TEST-NIGHT.md` now covers the about-you questions, what happens on its own (so nobody
   reports it as a bug), the WHAMMYs at the end, and feedback lines for each new feature.

**Art budget (Seedream 5.5, needs your OK before I spend):** evil twin design 2 tries + 3 poses at
1K ≈ 65, pirate title card at 2K ≈ 24, 2 poster backdrops at 2K ≈ 48. Total ≈ **137 credits**, cap
**170**. Balance today: 1,093.

### Test night prep (your picks: Windows laptop, HDMI, 4-5 players)

**Built:**
- **Night log.** The laptop writes one file per room in `logs/`
  (`whamjam-2026-12-19-2015-BCDF.jsonl`). It records:
  - every game, round and screen change, with how long the screen before it stayed up;
  - who joined and on which phone (for example "iPhone Safari");
  - drops and reconnects, host changes, and actions the game refused (late answers, wrong taps);
  - Evil Zam's hijacks and steals, the WHAMMYs and the poster;
  - JavaScript errors from the TV and the phones;
  - the feedback.

  It never logs what people typed in the games or the about-you answers. If a bug makes the
  server fail on one action, it refuses that one action and logs it, so the room keeps going. A
  real crash is still logged before the server stops. `NIGHT_LOG=off` turns the log off.
- **`npm run ready`** checks the laptop before friends arrive and says in plain words what to fix:
  - Node version, installed files and the prompt packs;
  - it builds the pages and checks the log folder and the port;
  - which Wi-Fi address phones will use.

  It also lists the Windows firewall, sleep and HDMI sound steps. The address picker now skips
  VPNs and virtual adapters (WSL, Hyper-V, VirtualBox), which Windows often lists before the Wi-Fi.
  Before this, the QR code could have pointed at the wrong address.
- **Phone feedback.** Under the movie poster, each phone shows:
  - stars for each game played tonight;
  - "best moment of the night" and "one thing you'd change" (both optional);
  - "Rate tonight below" at the top, which jumps to the form;
  - "Change my answers" after sending.

  The TV counts who has sent theirs; what people write is never shown there.
- **`docs/TEST-NIGHT.md`** is rewritten for your setup: Windows steps (open `cmd` from the folder's
  address bar), HDMI, the 4-5 player order, and what to send back (the zipped `logs` folder plus a
  short notes list).

Tests: `nightlog.test.ts`, `npm run playtest:feedback` (24 checks). Screens:
`docs/screens/feedback-*.png`.

**Pre-test-night check (your ask: "double check everything").**
- Re-read the server, game rules and screens.
- Re-ran every playtest at a Windows laptop size (TV 1280×720) and on a small Android (360×640).
  Every playtest can now run at other sizes: `TV_SIZE=1280x720 PHONE_SIZE=360x640`.

Fixed:
- The Evil Zam takeover didn't scale with the TV. Below 1920×1080 the title card was cut off and
  the steal banner covered the scoreboard.
- Typing your name again on a different phone or browser said "That name is taken". It now gives
  you back your seat and score, as long as the old seat shows as away.

**Smoother and crisper (your ask: "All of them").**
- **Pause.** The host's phone has a ⏸ button during a game and the awards. The TV shows PAUSED,
  music goes quiet, every clock stops, and nobody loses what they were typing. RESUME gives back
  every second.
- **Fonts on the laptop.** The 7 fonts are in the game folder, so nothing needs the internet on the
  night and the TV never flashes plain letters first.
- **Open seats only in the lobby.** The "open seat" boxes hide once a game starts.
- **Remove a player.** If someone goes home, the host's phone shows "Gone home?" in the lobby with
  a button per away player (two taps). Their seat, answers and feedback go away.
- **"On your phone" demo.** Every game's overview shows a small phone acting out the 3 steps.
- **GET READY 3-2-1.** Phones show a countdown bar (with a buzz) at the end of each round intro.

## Decisions so far

- Prompt tone: approved.
- Mascot: Mr. Zam (see above).
- Lobby shows all games with an overview screen before each one.
- OpenArt art goes in project "Personal Project", folder "WHAMJAM".
- Mr. Zam concepts A–D generated (36 credits): `docs/art/mr-zam-concepts.png`.
- Final Mr. Zam = A's body + C's face. 7 poses (wave, talk, point, excited, laugh, think, shocked): `docs/art/mr-zam-poses.png`. Combining + poses cost 104 credits.
- Players get 8 different zany expressions (`docs/art/player-faces.png`); TV background is analog static mixed with color.
- Milestone 1 (lobby) built: see README to run it.
- Milestone 2 (Smarty Pants) built: 3 rounds (last one double points), 35 s to answer, answers
  revealed one by one, the full secret list, scores, winner, play again. Audience bets on who
  scores most. 45 starter categories in `content/smarty-pants.json`. Spec: `docs/games/smarty-pants.md`.
- Milestone 3 (Mind Meld) built: 6 rounds (last one double), 25 s to slide and lock in, faces drop
  onto the scale, the group average lands with scoring rings (100/60/30/10), MIND MELD! bonus (+50
  each) when everyone is within 20. The audience slides too; their average counts as one extra
  player. 46 starter prompts in `content/mind-meld.json`. Spec: `docs/games/mind-meld.md`.
- Each game is its own TV show (`client/themes.css`, keyed on `body[data-game]`, on the TV and the phones):
  - **Smarty Pants = The Nerd Quiz Show:** chalkboard classroom, index cards, chalk marker font,
    gold-star stickers, red teacher's pen, pencil score bars, school-bell sting.
  - **Mind Meld = The Psychic Hotline:** cosmic purple stage, neon glass boxes, crystal-ball timer,
    glowing scale, theremin sting.
  - **Odd One Out = The Interrogation Room:** noir, spotlight yellow, manila folders, typewriter
    font, jazz sting.
  - **Fake Facts = The Trashy Tabloid:** newsprint, hot red, headline font, camera-flash sting.
  - Mr. Zam wears a costume per show (mortarboard, swami turban, detective hat, press fedora) on the
    overview and intro screens: `docs/art/zam-costumes.png`. Painted title art per show (lobby cards
    and the set behind the game): `docs/art/title-art.png`. Costumes + title art cost 148 credits
    (balance about 1,337).
- Milestone 4 (Odd One Out) built: 4 cases, a different faker each (last case double). Phones get a
  private case file (tap to peek): the secret word, or YOU ARE THE FAKER + the category. Clues get
  pinned to a cork board with red string, everyone votes, then a mugshot lineup: ARRESTED, GUILTY or
  INNOCENT, or a HUNG JURY on a tie. Points: +100 per detective who voted the faker, +250 if the
  faker escapes, +150 if a caught faker guesses the word. The audience knows the word and its
  favourite suspect counts as one vote. The TV never receives the word or the faker before the
  reveal (each phone gets its own copy of the state). 44 starter cases in `content/odd-one-out.json`.
  Spec: `docs/games/odd-one-out.md`.
- Milestone 5 (Fake Facts) built: 5 rounds (last one double). The TV shows a true-but-weird fact
  with a blank as a tabloid front page; everyone writes a lie to fill it (a lie too close to the
  truth is refused, matching lies merge into one clipping). Then everyone picks which clipping is
  true (your own lie is locked). The reveal spotlights each lie someone fell for (FAKE! + who wrote
  it), then stamps the truth TRUE!; unbought lies fade out. Points: +100 for the truth, +50 per
  player fooled, +25 per audience member fooled (the audience picks too). Seat scores stay hidden
  until the reveal ends. 46 starter facts in `content/fake-facts.json`. Spec: `docs/games/fake-facts.md`.

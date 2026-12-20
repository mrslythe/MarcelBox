# WHAMJAM

Private party games for game night: one TV, everyone plays on their phone.
Hosted by Mr. Zam. See [docs/PLAN.md](docs/PLAN.md) for the plan.

## Game night setup

The full checklist (laptop to TV, Wi-Fi, what to do if a phone drops) is in
**[docs/GAME-NIGHT.md](docs/GAME-NIGHT.md)**; for the first real night, see
[docs/TEST-NIGHT.md](docs/TEST-NIGHT.md). The short version:

1. Install [Node.js](https://nodejs.org) 22 or newer, then run `npm install` in this folder (one time).
2. Start it: `npm start` (it builds the pages first). The terminal prints the phone address.
3. Plug the laptop into the TV, open `http://localhost:3000` in Chrome, click once
   (turns on sound), press **F** for fullscreen. **M** mutes.
4. Friends on the same Wi-Fi scan the QR code on the TV. The first to join is the host
   and picks the game from their phone.

## For development

| Command | What it does |
|---|---|
| `npm run dev` | Server with live-reloading pages on port 3000 |
| `npm test` | Unit tests for the game logic, plus a whole-night check with every feature on (`full-night.test.ts`) |
| `npm run typecheck` | TypeScript check |
| `npm run ready` | Checks the laptop before a game night: Node, installed files, prompt packs, builds the pages, the Wi-Fi address phones will use, the port, the log folder. Says what to fix |
| `npm run playtest:all` | Builds, then runs every bot playtest below one after another and prints a pass/fail summary (add names to run only some: `npm run playtest:all -- meld odd`) |
| `npm run build && npm run playtest` | Bot playtest: 1 TV + up to 9 phones, screenshots in `playtest-output/` (needs Playwright: `npm i -D playwright && npx playwright install chromium`) |
| `npm run build && npm run playtest:smarty` | Bot plays a full Smarty Pants game (8 players + 1 audience) with a test pack and faster timers |
| `npm run build && npm run playtest:meld` | Bot plays a full Mind Meld game (8 players + 1 audience) with a test pack and faster timers |
| `npm run build && npm run playtest:odd` | Bot plays a full Odd One Out game (8 players + 1 audience): caught faker, wrong arrest, hung jury, double round |
| `npm run build && npm run playtest:fake` | Bot plays a full Fake Facts game (8 players + 1 audience): refused truth, shared lie, locked own lie, exact points, double round |
| `npm run build && npm run playtest:sound` | Checks the TV sound: every effect loads, music switches per show, volume keys, the host's mute (it can't judge how things sound: use `/soundcheck`) |
| `npm run build && npm run playtest:phone` | Real-phone situations: keep-awake over plain http, tap / your-turn / error buzzes, iPhone tick fallback, reload mid-answer, lock and unlock, Wi-Fi drop, sideways phone |
| `npm run build && npm run playtest:about` | Personal prompts: phones answer "about you" questions (save, skip, empty refused), then a Fake Facts round about one player (ABOUT YOU stamp, they sit out, their answer is the truth) |
| `npm run build && npm run playtest:avatars` | Avatar marks: a Smarty game where faces pick up nerd glasses, a dunce cap, a crown and a cold sweat (TV pop-up, phone note, marks stay in the lobby) |
| `npm run build && npm run playtest:callbacks` | Callbacks: "Previously on WHAMJAM..." recap after a game (plays once, host can cut it short), then Mr. Zam quotes earlier answers at round intros |
| `npm run build && npm run playtest:whammys` | The WHAMMYs: host ends the night (two taps), awards announced with nominees then revealed, "THAT'S YOU!" on the winner's phone, host skips ahead, Player of the Night, the movie poster on the TV and phones, Save poster, back to the lobby |
| `npm run build && npm run playtest:feedback` | Test-night tools: everyone rates the night under the poster (empty form refused, change your answers, TV counts), then the night log file is checked (devices, every screen with its time, a phone error, feedback, no typed answers) |
| `npm run build && npm run playtest:hosttools` | Smoothness tools, with the internet blocked: the 7 fonts load from the laptop, "On your phone" demo on every overview, open seats hidden during a game, GET READY 3-2-1 on phones, host pause and resume (clock frozen, typing kept), host removes a player who went home |
| `npm run build && npm run tour` | Show-off tour (not a test): 5 friends play with real prompts and believable answers, screenshots for showing people. The picked ones are in `docs/tour/` |
| `npm run build && npm run playtest:pirate` | The pirate broadcast (forced on): host's ON/OFF switch, Evil Zam takes over round 2 and names the leader, phone banners, PIRATE ROUND badge, the winner steals from the leader, both phones told, Mr. Zam chases him off, round 3 back to normal |

### Adding Smarty Pants prompts

Edit `content/smarty-pants.json`. Each category has a `prompt` and 4–12 `items`, ordered from the
**most known** answer (10 points) to the **least known** (100 points). Add `aliases` for other
spellings or nicknames. Small typos are forgiven automatically. Run `npm test` afterwards: it
checks every category loads and that no alias clashes with another answer.

## Layout

- `server/room.ts`: lobby rules as a pure state machine (tested in `tests/unit`)
- `server/index.ts`: rooms, room codes, reconnects, QR codes over Socket.IO
- `client/`: TV page (`index.html`, `tv.ts`) and phone page (`play/`, `phone.ts`)
- `shared/`: game catalog and message types used by both
- `.claude/skills/`: the game dev and QA skills used to build this

### Adding Mind Meld prompts

Edit `content/mind-meld.json`. Each prompt is a scale and a clue:
`{ "left": "Wholesome", "right": "Unhinged", "clue": "Texting your ex happy birthday" }`.
Each game picks 6 at random. Run `npm test` afterwards to check the file loads.

### Adding Odd One Out cases

Edit `content/odd-one-out.json`. Each case is a category and a secret word:
`{ "category": "Hangover cures", "word": "Pedialyte" }`. Add `"aliases"` for other spellings the
faker's guess should accept. Each game picks 4 at random. Run `npm test` afterwards to check the
file loads. Rules: `docs/games/odd-one-out.md`.

### Adding Fake Facts facts

Edit `content/fake-facts.json`. Each fact is a true, weird sentence with `____` where the answer
goes, plus the answer: `{ "fact": "Ancient Romans used ____ as mouthwash.", "answer": "Urine" }`.
Keep answers short (lies are capped at 40 characters). Add `"aliases"` for other spellings, so a
player can't sneak the truth in as a lie. Each game picks 5 at random. Run `npm test` afterwards to
check the file loads. Rules: `docs/games/fake-facts.md`.

### Adding "about you" questions

Edit the `questions` list in `content/about-you.json`. Each question has what the phone asks, how the TV names the answer,
a Fake Facts sentence with `{name}` and `____`, and a Mind Meld scale:
`{ "id": "crush", "ask": "Your most embarrassing celebrity crush?", "about": "most embarrassing celebrity crush", "fact": "{name}'s most embarrassing celebrity crush is ____.", "left": "Understandable", "right": "Seek help" }`.
Each player gets 3 at random. Run `npm test` afterwards to check the file loads.

### Sound and music

The TV plays the sound; phones stay silent. Each show has its own music loop, and the lobby has one too.
Stings and fanfares briefly lower the music.

- **On the TV:** `M` mutes, `N` turns only the music on or off, `+` / `-` change the volume. The
  speaker button in the left corner steps the volume down. The TV remembers these settings.
- **Host's phone:** the 🔊 button next to HOST mutes the TV for everyone (handy for a phone call).
- **Hear everything:** open `/soundcheck` on the laptop (e.g. `http://localhost:3000/soundcheck`).
- **Swap a sound:** replace the MP3 with the same name in `client/public/sfx` or `client/public/music`,
  rebuild, and update `CREDITS.md`. Music is by Kevin MacLeod (CC BY 4.0, credited in the lobby);
  effects are Kenney's CC0 packs.

### Phones

- **Screen stays on** during the game. Browsers only offer the proper "keep awake" switch on https
  pages, and on game night phones open the laptop over plain http, so a tiny silent looping video
  keeps the screen on instead. If a phone still dims, set its Auto-Lock to a few minutes.
- **Buzzes:** a tick on every tap, long-short-long when the game is waiting on you (plus a yellow
  flash around the screen), one nudge at 5 seconds left if you haven't answered, short-short-short
  when an answer is refused. Android vibrates; iPhones have no vibration for web pages, so they get
  the flash plus a light tick on taps (iOS 18 and later).
- **Locked phone or switched apps:** it reconnects the moment you come back, same seat and score.
  A half-typed answer survives a reload.
- **Held sideways:** asks you to turn the phone upright.

# WHAMJAM game night guide

One laptop runs the game and shows it on the TV. Everyone plays on their own phone's browser.
No app to install, no internet needed beyond your home Wi-Fi (the fonts, art and music are all in
the folder).

## Once, before your first game night

1. Install **Node.js 22 or newer** from nodejs.org (the "LTS" button is fine).
2. Get the WHAMJAM folder onto the laptop (download or `git clone` the repo).
3. Open a terminal in that folder and run:

   ```
   npm install
   ```

## The day of: 2-minute self-test (do it before anyone arrives)

1. Plug the laptop into power and into the TV (see "Laptop to TV" below).
2. In the WHAMJAM folder, run `npm run ready`. It checks the laptop (Node, the prompt files, the
   Wi-Fi address phones will use, the port) and says what to fix on any line without a ✓. Then run
   `npm start`. Wait for **WHAMJAM is on!** It prints two addresses:
   - `TV screen: http://localhost:3000` (for the laptop)
   - `Phones: http://192.168.x.x:3000/play` (for phones)
3. Open **Chrome** on the laptop at `http://localhost:3000`. Click once (this turns the sound on),
   then press **F** for fullscreen. You should hear the lobby music from the TV.
4. Take your phone, **on the same Wi-Fi**, scan the QR code on the TV and join with your name.
   Your face should pop up on the TV.
5. Pick any game on your phone, press start, play one round, then tap **◀ Quit to games** twice to go
   back (only the host sees it).

If all five work, you're ready. Leave it running. When friends arrive they just scan the code.

## Laptop to TV

- **HDMI cable (best).** No delay, and the sound comes out of the TV. If the sound still comes from
  the laptop, pick the TV as the sound output (Windows: speaker icon in the taskbar; Mac: Control
  Center, Sound).
- **Casting (works, but second best).** Chrome menu, Cast, "Cast tab". Expect about a second of
  delay, and on some TVs the sound stays on the laptop.
- Turn off sleep and the screen saver for the night, and keep the laptop plugged in. Don't close the
  lid unless your laptop is set to stay awake with the lid closed.

## Joining

- Scan the QR code on the TV, or type the **Phones** address from the terminal and the 4-letter
  room code.
- The **first person to join is the host**: they pick the games, skip ahead and can mute the TV.
- Up to **8 players** per game. Anyone after that joins the **audience**: they still bet, vote or
  nudge from their phone, depending on the game.
- Names are max 12 letters. Phones remember the last name used.
- While the host picks a game, each player's phone asks **3 quick questions about them**. Answer
  or skip; the answers turn up later as **ABOUT YOU** rounds. Nothing typed there shows on the TV
  until a round uses it.
- Faces **pick up marks** through the night: a crown per win, a halo if you're arrested while
  innocent, a dunce cap for 3 zero-point rounds, antennae for Mind Meld bullseyes, a bandage when
  you're caught faking, a bandit mask when your lies fool 3 people, nerd glasses for deep cuts and a
  cold sweat for coming last. Your phone tells you why when you get one.
- After each game the TV plays **"Previously on WHAMJAM..."** with that game's best moments. The
  host can skip it by moving to another channel. Later in the night Mr. Zam starts quoting things
  people typed earlier, so what you write sticks around.
- About **1 game in 3**, the TV glitches and **Evil Zam** (Mr. Zam's red devil twin) hijacks one
  round: whoever wins that round **steals points from the leader**. The host can switch him off
  on their phone in the lobby (**😈 Evil Zam hijacks: ON/OFF**).

## Home Wi-Fi checks

- Phones and laptop must be on the **same Wi-Fi network**. A "Guest" network usually blocks this.
- First run on a new laptop: when it asks whether **Node** may accept connections, say **Allow**
  (Windows: tick **Private networks**).
- If phones can't open the page: turn off the laptop's **VPN**, turn off mobile data on the phone
  for a moment, and make sure the phone isn't on a different band's guest network.
- If the laptop switches Wi-Fi networks during the night, stop the game (Ctrl+C) and `npm start`
  again so the QR code has the right address. Everyone rejoins.

## When something goes wrong

| What happened | What to do |
|---|---|
| A phone locked, died or lost Wi-Fi | Just open the page again (or rescan). They get their seat and score back. On another phone or browser: join with **the same name** and the seat comes back (only while the old one shows as away). |
| The host's phone dropped | Nothing. After 20 seconds the next player becomes host. If the old host comes back, they're a normal player. |
| The TV page was refreshed | Fine, it keeps the same room. Click once to turn sound back on. |
| The TV tab or Chrome was closed | Open `http://localhost:3000` again. This makes a **new room code**, so everyone scans again. |
| No sound | Click the TV page once. Check the host didn't mute it (🔊 button next to HOST). On the TV page, **M** toggles mute. |
| Music too loud | On the TV page: **N** turns music off (sound effects stay), **+** / **-** change the volume. |
| Phone shows "Turn your phone upright" | It's sideways. Turn it upright. |
| Someone needs a break (pizza's here, a phone call) | The host taps **⏸** next to HOST on their phone. Every clock stops and what people typed stays. The host taps **▶ RESUME** to carry on with the same time left. |
| Someone went home and their face is still on the TV | Back in the lobby, the host's phone shows **Gone home?** Tap their name twice to remove them. (Only for players shown as away.) |
| Something is stuck on a screen | The host taps **skip ahead** on their phone. |
| The room doesn't like Evil Zam | Back in the lobby, the host taps **😈 Evil Zam hijacks: ON** to switch him off (only between games). |
| Someone typed something on the about-you questions they regret | It only shows if a round uses it. Their phone can skip a question; a new night (new room) forgets all answers. |
| **Save poster** does nothing on a phone | Press and hold the poster picture and save the image, or save it from the TV (laptop) screen. |
| Everything is broken | Ctrl+C in the terminal, `npm start` again, everyone rescans. Scores of the current game are lost. |

## TV keys

| Key | Does |
|---|---|
| F | Fullscreen |
| M | Mute everything |
| N | Music on/off (effects stay) |
| + / - | Volume |

## End of the night

- When you're done, the host taps **End the night: the WHAMMYs** on their phone (twice). Mr.
  Zam hands out the night's awards on the TV, then crowns the **Player of the Night**. The host
  can skip ahead, or go back to the lobby if you want to keep playing after all.
- Last comes **the movie poster of the night**. Everyone can tap **Save poster** on their phone
  (or press and hold the picture). On the laptop, click **Save poster** on the TV screen.
- Under the poster, each phone asks for **quick feedback**: stars for each game played tonight, the
  best moment, one thing to change. The TV counts who has sent theirs. It isn't shown on the TV.
- The laptop keeps a **night log** in the `logs` folder: one file per room, with every game, round
  and screen time, joins and drops, errors and the feedback (never what people typed in the games).
  Delete the folder whenever you like. `NIGHT_LOG=off` turns it off.

Press **Ctrl+C** in the terminal. That's it. Rooms nobody is using also clear themselves after an hour.

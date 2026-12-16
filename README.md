# Musical Chairs (Android)

Plays your music, stops it at a random moment (big red STOP screen + beep),
waits a set number of seconds, then starts the music again by itself.

## Classroom version and Lab (experimental) versions

| | Classroom version | Lab version |
|---|---|---|
| Made from | the `main` branch | any other branch (one per experiment) |
| App name | **Musical Chairs** | **Lab: Musical Chairs** (Android), **Musical Chairs Lab** (Windows) |
| Download | [Releases page](https://github.com/jtange62/Musical-Chairs/releases) (permanent, no sign-in) | that branch's run in the **Actions** tab (sign in; kept for 90 days) |

- The two are separate apps: both can be installed on the same tablet or PC, and
  each has its own music list and settings. Trying an experiment never touches
  the classroom app.
- **New experiment:** make a branch (e.g. `feelings-mode`) and push it. GitHub
  builds `MusicalChairsLab-apk` and `MusicalChairsLab-windows` for it.
- **Experiment worked out:** merge the branch into `main`, then publish a release.
- **Publish a release:** bump the version (`versionCode`/`versionName` in
  `app/build.gradle`, `version` in `desktop/package.json`), then push a tag
  named after it, e.g. `git tag v1.2 && git push origin v1.2`. GitHub builds the
  classroom app and puts the `.apk` and `.exe` on the Releases page. Older
  releases stay there, so you can always go back.

## Settings (saved on the phone)
- Music plays at least / at most — the random stop lands somewhere in this range
- Freeze at least / at most — how long the red STOP screen lasts; each stop picks a
  random length in this range (set both the same for a fixed length)
- Restart music automatically — turn off to restart by hand with "Play now"
- Switch songs mode — instead of stopping, jumps to a different song at a random
  moment (each song carries on where it left off). The screen shows the file
  name, so name files after the feeling (`Happy.mp3`, `Sneaky.mp3`...). Needs 2+ songs.
- Stop between songs at least / at most (Switch songs mode) — beep + STOP screen
  for a random number of seconds in this range
  before the next song; a 0 fades straight into the next song
- Songs start at (Switch songs mode) — **Catchy part** (default): the app finds
  the main tune/chorus of each song (the part that repeats the most) and starts
  there; **Random spot**; or **Where it left off**. If it picks the wrong part,
  play the song, tap **📍 Start this song here** at the right moment, and it
  always starts there (Undo to go back to the automatic pick).

Pick one or several songs with "Choose music"; several songs play in order, one song loops.

**Sound pads** (8 pads under the main buttons): tap an empty 🎙 pad to record
(up to 10 s), tap it again to stop. The silence before and after is cut off and
the sound is made louder. Tap a full pad to play it over the music. The switch
above the pads sets how all pads play: **▶ One-shot** (a tap plays the whole
sound) or **✋ Hold** (pads play only while held, also called gate). Tap
**✏️ Edit pads** (or right-click a pad on Windows), then a pad, to record it
again or delete it. Keys 1–8 play the pads on Windows. Pads are kept between
runs; Reset clears them.

**Spoken questions** (Settings → 🗣 Say a question at each stop): at each stop
one of your questions ("Show me a happy face!") is shown on the red screen and
said out loud, picked at random (every question once before any repeats). The
countdown waits until the question has been said. Works in both modes; in
Switch songs mode with a 0 s stop, it still stops for the question. Pause cuts
the question short and Resume says it again.
- Write the questions one per line (a starter list is there to begin with).
- Feelings: put an audio tag in square brackets, e.g. `[whispers] Tiptoe like a
  mouse!` or `[excited] Show me a happy face!` (also `[curious]`, `[laughs]`,
  `[sighs]`, `[crying]`, `[mischievously]`). The ElevenLabs voice (Eleven v4
  model) acts it out; the tags are not shown on screen and the built-in voice
  skips them. "…" adds a pause, "!" adds energy, CAPITALS add emphasis.
- Voice: paste an **ElevenLabs** API key and pick a voice. Each question is made
  into speech once and saved, so the game works without internet and doesn't
  use ElevenLabs credits at every stop. Changing a question or the voice makes
  only what's new. The key stays on the device (it is kept through Reset).
- Without a key, or until the ElevenLabs voice is ready, the tablet's or PC's own
  voice says the question.

## Build the APK — option A: GitHub (no installs)
1. Create a new repository on github.com and upload everything in this folder
   (keep the hidden `.github` folder).
2. Open the repo's **Actions** tab → "Build APK" runs automatically (~3 min).
3. Open the finished run → download **MusicalChairs-apk** → unzip → `app-debug.apk`.
   (Or get the classroom version from the [Releases page](https://github.com/jtange62/Musical-Chairs/releases).)

## Option B: Android Studio
Open this folder in Android Studio → Build → Build App Bundle(s)/APK(s) → Build APK(s).

## Install on the phone
Copy the APK to the phone, tap it, and allow "Install unknown apps" for your
file manager or browser when Android asks.

# Desktop app (Windows)

The `desktop` folder has the same game as a desktop app (Electron).
Settings and the chosen songs are remembered between runs. Space bar = the big button.

**Switch songs mode** (in Settings): instead of stopping, the music jumps to a
different song at a random moment. Each song starts at its catchy part (the
most repeated tune, found automatically when you choose the songs), a random
spot, or where it left off. Fix a wrong pick with **📍 Start this song here**.
The screen shows the file name in big letters with its own colour, so name
your files after the feeling (`Happy.mp3`, `Sneaky.mp3`, `Angry.mp3`...).
Choose 2 or more songs. "Stop between songs" (at least / at most) sets how long the beep + STOP
screen lasts before the next song (0 = fade straight over).

## Get the .exe from GitHub
Download it from the [Releases page](https://github.com/jtange62/Musical-Chairs/releases)
and run it (no install needed; Windows may warn because it's unsigned — click
"More info" → "Run anyway"). Builds of each push are also in the **Actions** tab.

## Run or build it yourself
Needs Node.js. In the `desktop` folder:
- `npm install`, then `npm start` to run it
- `npm run dist` to build `dist/MusicalChairs-<version>.exe`

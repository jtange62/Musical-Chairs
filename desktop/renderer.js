const COLOR_IDLE = '#37474F';
const COLOR_PLAY = '#2E7D32';
const COLOR_STOP = '#C62828';
const COLOR_PAUSE = '#F9A825';
// One colour per song in "Switch songs" mode (no red or yellow, those mean stop and pause)
const SONG_COLORS = ['#2E7D32', '#1565C0', '#6A1B9A', '#EF6C00', '#00838F', '#AD1457', '#4E342E', '#283593'];

const $ = (id) => document.getElementById(id);
const bigText = $('big');
const subText = $('sub');
const songText = $('song');
const seekBar = $('seek');
const timeText = $('time');
const mainButton = $('main');

const audio = new Audio();
let songs = [];        // file paths
let songIndex = 0;
let positions = [];    // where each song left off, for "Switch songs" mode
let ready = false;     // audio has a song loaded
let state = 'IDLE';    // IDLE, PLAYING, STOPPED, PAUSED
let pausedFrom = 'IDLE';
let countdown = 0;
let stopTimer = null;
let tickTimer = null;
let userSeeking = false;

// Settings (seconds)
function loadSetting(key, def) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? def : JSON.parse(v);
  } catch { return def; }
}
let minPlay, maxPlay, restTime, restMax, autoRestart, mode, switchPause, switchPauseMax, startAt, highlights, stopSound, mySounds, padMode;
let questionsOn, questions, elevenKey, voiceId, voiceName;
const DEFAULT_VOICE = { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Sarah' };
const STARTER_QUESTIONS = [
  'Show me a happy face!', 'Show me a sad face!', 'Show me a surprised face!',
  'Show me an angry face!', 'Can you freeze like a statue?', 'Touch your toes!',
  'Can you jump three times?', 'Give yourself a big hug!'];
// Reads the saved settings; anything not saved gets its default
function loadSettings() {
  minPlay = loadSetting('minPlay', 10);
  maxPlay = loadSetting('maxPlay', 30);
  restTime = loadSetting('restTime', 10);
  restMax = loadSetting('restMax', restTime);  // before 1.6 the freeze was always the same length
  autoRestart = loadSetting('autoRestart', true);
  mode = loadSetting('mode', 'chairs');  // 'chairs' or 'switch'
  switchPause = loadSetting('switchPause', 3);  // STOP screen between songs, 0 = fade straight over
  switchPauseMax = loadSetting('switchPauseMax', switchPause);
  // "Switch songs": where each song starts - 'catchy' part, 'random' spot, or 'resume' where it left off
  startAt = loadSetting('startAt', 'catchy');
  // Per song file: { starts: [seconds of the catchy part], mark: seconds chosen by hand }
  highlights = loadSetting('highlights', {});
  // A key of STOP_SOUNDS, 'file:' + one of mySounds, 'random-mine' or 'random-all'
  stopSound = loadSetting('stopSound', 'chime');
  mySounds = loadSetting('mySounds', []);  // the user's own sound files
  // Sound pads: 'oneshot' plays all the way through, 'gate' plays only while held
  padMode = loadSetting('padMode', 'oneshot');
  // Spoken questions: one is said out loud at each stop, and the countdown waits for it
  questionsOn = loadSetting('questionsOn', false);
  questions = loadSetting('questions', STARTER_QUESTIONS);
  // The ElevenLabs key and voice are kept through Reset (see resetToDefaults)
  elevenKey = loadSetting('elevenKey', '');
  voiceId = loadSetting('voiceId', DEFAULT_VOICE.id);
  voiceName = loadSetting('voiceName', DEFAULT_VOICE.name);
}
loadSettings();

function saveSettings() {
  localStorage.setItem('startAt', JSON.stringify(startAt));
  localStorage.setItem('mode', JSON.stringify(mode));
  localStorage.setItem('switchPause', JSON.stringify(switchPause));
  localStorage.setItem('switchPauseMax', JSON.stringify(switchPauseMax));
  localStorage.setItem('minPlay', JSON.stringify(minPlay));
  localStorage.setItem('maxPlay', JSON.stringify(maxPlay));
  localStorage.setItem('restTime', JSON.stringify(restTime));
  localStorage.setItem('restMax', JSON.stringify(restMax));
  localStorage.setItem('autoRestart', JSON.stringify(autoRestart));
  localStorage.setItem('stopSound', JSON.stringify(stopSound));
  localStorage.setItem('mySounds', JSON.stringify(mySounds));
  localStorage.setItem('questionsOn', JSON.stringify(questionsOn));
  localStorage.setItem('questions', JSON.stringify(questions));
  localStorage.setItem('elevenKey', JSON.stringify(elevenKey));
  localStorage.setItem('voiceId', JSON.stringify(voiceId));
  localStorage.setItem('voiceName', JSON.stringify(voiceName));
}

// ---------- UI ----------

let toastTimer = null;
function toast(msg, ms = 2000) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

const stepperRefreshers = [];  // redraw each stepper's value after a reset to defaults

function stepper(label, get, set, min, max, step) {
  const row = document.createElement('div');
  row.className = 'stepper';
  row.innerHTML = '<span class="name"></span><button>−</button><span class="value"></span><button>+</button>';
  const [minus, plus] = row.querySelectorAll('button');
  const value = row.querySelector('.value');
  row.querySelector('.name').textContent = label;
  const show = () => { value.textContent = get() + ' s'; };
  minus.onclick = () => { set(Math.max(min, get() - step)); show(); saveSettings(); };
  plus.onclick = () => { set(Math.min(max, get() + step)); show(); saveSettings(); };
  show();
  stepperRefreshers.push(show);
  return row;
}

let minRow, maxRow, restRow, restMaxRow, pauseRow, pauseMaxRow;

function buildUi() {
  minRow = stepper('', () => minPlay, (v) => { minPlay = v; }, 3, 300, 1);
  maxRow = stepper('', () => maxPlay, (v) => { maxPlay = v; }, 3, 300, 1);
  restRow = stepper('Freeze at least', () => restTime, (v) => { restTime = v; }, 1, 120, 1);
  restMaxRow = stepper('Freeze at most', () => restMax, (v) => { restMax = v; }, 1, 120, 1);
  pauseRow = stepper('Stop between songs at least', () => switchPause, (v) => { switchPause = v; }, 0, 60, 1);
  pauseMaxRow = stepper('Stop between songs at most', () => switchPauseMax, (v) => { switchPauseMax = v; }, 0, 60, 1);
  $('steppers').append(minRow, maxRow, restRow, restMaxRow, pauseRow, pauseMaxRow);

  $('modeChairs').onclick = () => setMode('chairs');
  $('modeSwitch').onclick = () => setMode('switch');
  showMode();

  const auto = $('auto');
  auto.checked = autoRestart;
  auto.onchange = () => {
    autoRestart = auto.checked;
    saveSettings();
    if (state === 'STOPPED') {
      clearTimeout(tickTimer);
      countdown = stopLength();
      if (autoRestart && !asking) tickTimer = setTimeout(tick, 1000);
      updateUi();
    }
  };

  $('questionsOn').checked = questionsOn;
  $('questionsOn').onchange = () => { questionsOn = $('questionsOn').checked; saveSettings(); };
  $('questions').value = questions.join('\n');
  $('questions').onchange = saveQuestions;
  $('saveQuestions').onclick = () => { saveQuestions(); toast('Questions saved'); };
  $('tryQuestion').onclick = tryQuestion;
  $('starterQuestions').onclick = () => {
    if (!confirm('Replace your questions with the starter list?')) return;
    $('questions').value = STARTER_QUESTIONS.join('\n');
    saveQuestions();
  };
  $('elevenKey').value = elevenKey;
  $('saveKey').onclick = () => {
    elevenKey = $('elevenKey').value.trim();
    saveSettings();
    toast(elevenKey ? 'Key saved' : 'Key removed');
    makeVoices();
  };
  $('loadVoices').onclick = loadVoices;
  $('voice').onchange = () => {
    const o = $('voice').selectedOptions[0];
    voiceId = o.value;
    voiceName = o.textContent;
    saveSettings();
    makeVoices();
  };
  showVoice();

  showSounds();
  $('sound').onchange = () => { stopSound = $('sound').value; saveSettings(); trySound(); };
  $('trySound').onclick = trySound;
  $('addSounds').onclick = addSounds;
  $('clearSounds').onclick = clearSounds;

  $('startCatchy').onclick = () => setStartAt('catchy');
  $('startRandom').onclick = () => setStartAt('random');
  $('startResume').onclick = () => setStartAt('resume');
  $('mark').onclick = markSpot;
  $('unmark').onclick = unmarkSpot;

  mainButton.onclick = onMainButton;
  $('reset').onclick = async () => {
    if (await window.desktop.confirmReset()) resetToDefaults();
  };
  $('pick').onclick = pickMusic;

  seekBar.addEventListener('input', () => {
    userSeeking = true;
    timeText.textContent = formatTime(+seekBar.value) + ' / ' + formatTime(audio.duration);
  });
  seekBar.addEventListener('change', () => {
    userSeeking = false;
    if (ready) audio.currentTime = +seekBar.value;
  });

  // Keep focus off buttons so Space always works the main button.
  document.addEventListener('mousedown', (e) => {
    if (e.target.tagName === 'BUTTON') e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if (e.repeat || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.code === 'Space') {
      e.preventDefault();
      onMainButton();
    } else if (/^[1-8]$/.test(e.key)) {
      e.preventDefault();
      padDown(+e.key - 1);
    }
  });
  document.addEventListener('keyup', (e) => {
    if (/^[1-8]$/.test(e.key)) padUp(+e.key - 1);
  });

  buildPads();
}

function setMode(m) {
  if (m === mode) return;
  mode = m;
  resetGame();
  saveSettings();
  showMode();
  updateUi();
  if (mode === 'switch' && startAt === 'catchy') findCatchyParts();
}

function showMode() {
  const switching = mode === 'switch';
  $('modeChairs').classList.toggle('on', !switching);
  $('modeSwitch').classList.toggle('on', switching);
  minRow.querySelector('.name').textContent = switching ? 'Switch song after at least' : 'Music plays at least';
  maxRow.querySelector('.name').textContent = switching ? 'Switch song after at most' : 'Music plays at most';
  restRow.hidden = switching;
  restMaxRow.hidden = switching;
  pauseRow.hidden = !switching;
  pauseMaxRow.hidden = !switching;
  $('autoRow').hidden = switching;
  $('startRow').hidden = !switching;
  $('startCatchy').classList.toggle('on', startAt === 'catchy');
  $('startRandom').classList.toggle('on', startAt === 'random');
  $('startResume').classList.toggle('on', startAt === 'resume');
  showMark();
}

function setStartAt(s) {
  startAt = s;
  saveSettings();
  showMode();
  if (startAt === 'catchy') findCatchyParts();
}

// ---------- Catchy parts ----------

let analyzing = null;  // { done, total } while songs are being analyzed

// Analyzes any chosen songs not analyzed yet, one at a time, in the background
async function findCatchyParts() {
  if (analyzing) return;
  const todo = () => songs.filter((p) => !highlights[p] || !highlights[p].starts);
  analyzing = { done: 0, total: todo().length };
  updateUi();
  let path;
  while ((path = todo()[0])) {
    let starts = [];
    try {
      starts = await analyzeSong(path);
    } catch (e) {
      console.error('Could not analyze', path, e);
    }
    // Skip a song that was cleared by a reset while it was being analyzed
    if (songs.includes(path)) {
      highlights[path] = { ...highlights[path], starts };
      try { localStorage.setItem('highlights', JSON.stringify(highlights)); } catch { /* storage full */ }
    }
    // The first song was cued up before its analysis finished: cue it to the catchy part now
    if (path === songs[songIndex] && state === 'IDLE' && ready) audio.currentTime = startPosition(songIndex);
    analyzing.done++;
    updateUi();
  }
  analyzing = null;
  updateUi();
}

async function analyzeSong(path) {
  const bytes = await window.desktop.readFile(path);
  const ctx = new OfflineAudioContext(1, 1, Highlights.RATE);
  const buf = await ctx.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  return Highlights.find(toMono(buf), buf.sampleRate).starts;
}

// All channels of an AudioBuffer mixed into one
function toMono(buf) {
  const mono = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const data = buf.getChannelData(c);
    for (let i = 0; i < data.length; i++) mono[i] += data[i] / buf.numberOfChannels;
  }
  return mono;
}

function showMark() {
  const song = songs[songIndex];
  $('markRow').hidden = !(mode === 'switch' && startAt === 'catchy' && ready);
  $('unmark').hidden = !(song && highlights[song] && highlights[song].mark != null);
}

// Sets where the current song starts from now on (just before now, to allow for reaction time)
function markSpot() {
  if (!ready) return;
  const song = songs[songIndex];
  const at = Math.max(0, Math.round((audio.currentTime - 0.3) * 10) / 10);
  highlights[song] = { ...highlights[song], mark: at };
  localStorage.setItem('highlights', JSON.stringify(highlights));
  toast(songTitle(song) + ' will start at ' + formatTime(at));
  updateUi();
}

function unmarkSpot() {
  const song = songs[songIndex];
  if (!highlights[song]) return;
  delete highlights[song].mark;
  localStorage.setItem('highlights', JSON.stringify(highlights));
  toast(songTitle(song) + ' will start at its catchy part');
  updateUi();
}

// Whether the STOP countdown runs by itself ("Switch songs" always moves on)
function autoNext() {
  return mode === 'switch' || autoRestart;
}

// How long this stop lasts (s): a random length between the "at least" and "at most" settings
function stopLength() {
  const a = mode === 'switch' ? switchPause : restTime;
  const b = mode === 'switch' ? switchPauseMax : restMax;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo + Math.floor(Math.random() * (hi - lo + 1));
}

function updateUi() {
  window.desktop.keepAwake(state === 'PLAYING' || state === 'STOPPED');
  let bg;
  bigText.classList.remove('title', 'question');
  switch (state) {
    case 'PLAYING':
      if (mode === 'switch') {
        bg = SONG_COLORS[songIndex % SONG_COLORS.length];
        bigText.textContent = songTitle(songs[songIndex]);
        bigText.classList.add('title');
      } else {
        bg = COLOR_PLAY;
        bigText.textContent = '🎵 Walk! 🎵';
      }
      subText.textContent = '';
      mainButton.textContent = 'Pause';
      break;
    case 'STOPPED':
      bg = COLOR_STOP;
      if (currentQuestion) {
        bigText.textContent = shownWords(currentQuestion);
        bigText.classList.add('question');
      } else {
        bigText.textContent = 'STOP!\n🪑';
      }
      subText.textContent = asking ? 'STOP! 👂 Listen…'
        : autoNext() ? (mode === 'switch' ? 'Next song in ' : 'Music in ') + countdown + '…'
        : 'Press “Play now” when ready';
      mainButton.textContent = 'Play now';
      break;
    case 'PAUSED':
      bg = COLOR_PAUSE;
      bigText.textContent = 'Paused';
      subText.textContent = '';
      mainButton.textContent = 'Resume';
      break;
    default:
      bg = COLOR_IDLE;
      bigText.textContent = 'Musical\nChairs';
      subText.textContent = songs.length === 0 ? 'Choose music to begin'
        : mode === 'switch' && songs.length < 2 ? 'Choose 2 or more songs' : '';
      mainButton.textContent = 'Start';
  }
  document.body.style.backgroundColor = bg;
  songText.textContent = songs.length === 0 ? 'No music chosen'
    : '♪ ' + songName(songs[songIndex]) + (songs.length > 1
      ? '  (' + (songIndex + 1) + '/' + songs.length + ')' : '');
  if (analyzing && mode === 'switch' && startAt === 'catchy') {
    songText.textContent += '  ·  finding catchy parts ' + analyzing.done + '/' + analyzing.total + '…';
  }
  showMark();
  updateProgress();
}

function updateProgress() {
  seekBar.disabled = !ready;
  if (!ready) {
    seekBar.max = 1;
    seekBar.value = 0;
    timeText.textContent = '0:00 / 0:00';
    return;
  }
  const duration = audio.duration || 0;
  if (!userSeeking) {
    seekBar.max = Math.max(duration, 1);
    seekBar.value = audio.currentTime;
  }
  timeText.textContent = formatTime(+seekBar.value) + ' / ' + formatTime(duration);
}

function formatTime(sec) {
  const s = Math.floor(Math.max(sec || 0, 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// ---------- Game logic ----------

function onMainButton() {
  switch (state) {
    case 'IDLE': startPlaying(); break;
    case 'PLAYING': pauseGame(); break;
    case 'PAUSED': resumeGame(); break;
    case 'STOPPED': startPlaying(); break;
  }
}

async function startPlaying() {
  if (songs.length === 0) {
    toast('Choose music first');
    pickMusic();
    return;
  }
  if (mode === 'switch' && songs.length < 2) {
    toast('Choose 2 or more songs for “Switch songs”');
    pickMusic();
    return;
  }
  clearTimeout(tickTimer);
  clearTimeout(stopTimer);
  hushStopSound();
  cancelQuestion();
  askAgain = false;
  currentQuestion = null;
  if (mode === 'switch' && state === 'STOPPED') {
    // After the STOP screen, carry on with a different song
    if (!(await preparePlayer(pickNext())) || state !== 'STOPPED') return;
  }
  await preparing;
  if (songs.length === 0) return;  // reset while the song was loading
  if (!ready && !(await preparePlayer(songIndex))) return;
  audio.volume = 1;
  audio.play().catch(() => {});
  state = 'PLAYING';
  scheduleStop();
  updateUi();
}

function scheduleStop() {
  const lo = Math.min(minPlay, maxPlay);
  const hi = Math.max(minPlay, maxPlay);
  // random time in milliseconds between lo and hi seconds
  const ms = lo * 1000 + Math.random() * (hi - lo) * 1000;
  stopTimer = setTimeout(switchTime, ms);
}

// The random moment: stop (musical chairs, or "Switch songs" with a stop), or fade to the next song.
function switchTime() {
  clearTimeout(stopTimer);
  // A question needs a stop, even when songs otherwise fade straight into each other
  const length = stopLength();
  if (mode === 'switch' && length === 0 && !askingQuestions()) switchSong();
  else doStop(length);
}

// A random song other than the current one
function pickNext() {
  let next = Math.floor(Math.random() * (songs.length - 1));
  if (next >= songIndex) next++;
  return next;
}

function savePosition() {
  positions[songIndex] = audio.ended ? 0 : audio.currentTime;
}

// A random spot in the song that leaves enough music to play until the next switch
function randomSpot(duration) {
  const room = duration - Math.max(minPlay, maxPlay) - 2;
  return room > 0 ? Math.random() * room : 0;
}

// Where song i starts in "Switch songs" mode
function startPosition(i) {
  if (startAt === 'resume') return positions[i] || 0;
  const h = highlights[songs[i]];
  if (startAt === 'catchy' && h) {
    if (h.mark != null) return h.mark;
    // One of the places the catchy part is played, picked at random
    if (h.starts && h.starts.length) return h.starts[Math.floor(Math.random() * h.starts.length)];
  }
  return randomSpot(audio.duration);
}

let fadeTimer = null;
let switchId = 0;

function fadeOut(ms) {
  return new Promise((resolve) => {
    const steps = 10;
    let n = 0;
    fadeTimer = setInterval(() => {
      audio.volume = Math.max(0, 1 - ++n / steps);
      if (n >= steps) { clearInterval(fadeTimer); resolve(); }
    }, ms / steps);
  });
}

// Stops a song switch that is part way through (on pause or reset).
function cancelSwitch() {
  clearInterval(fadeTimer);
  switchId++;
}

// "Switch songs" mode: fade out, then carry on with a different song from where it left off.
async function switchSong() {
  clearTimeout(stopTimer);
  const id = ++switchId;
  await fadeOut(400);
  if (id !== switchId) return;
  audio.pause();
  savePosition();
  if (!(await preparePlayer(pickNext())) || id !== switchId) return;
  audio.volume = 1;
  audio.play().catch(() => {});
  scheduleStop();
  updateUi();
}

function doStop(length) {
  audio.pause();
  if (mode === 'switch') savePosition();
  playStopSound();
  state = 'STOPPED';
  countdown = length;
  currentQuestion = askingQuestions() ? nextQuestion() : null;
  if (currentQuestion) {
    // Say the question once the stop sound has rung (a long sound file: up to 4 s of it)
    asking = true;
    const id = ++askId;
    const started = Date.now();
    const wait = () => {
      if (id !== askId) return;
      if (!sfx.paused && !sfx.ended && Date.now() - started < 4000) setTimeout(wait, 200);
      else sayQuestion(id);
    };
    setTimeout(wait, 1200);
  }
  updateUi();
  if (autoNext() && !asking) tickTimer = setTimeout(tick, 1000);
}

function tick() {
  countdown--;
  if (countdown <= 0) {
    startPlaying();
  } else {
    updateUi();
    tickTimer = setTimeout(tick, 1000);
  }
}

function pauseGame() {
  if (state === 'PLAYING') {
    clearTimeout(stopTimer);
    cancelSwitch();
    audio.pause();
  } else if (state === 'STOPPED') {
    clearTimeout(tickTimer);
    // Stop talking; Resume says the question again
    askAgain = asking;
    cancelQuestion();
  }
  pausedFrom = state;
  state = 'PAUSED';
  updateUi();
}

function resumeGame() {
  if (pausedFrom === 'STOPPED') {
    state = 'STOPPED';
    if (askAgain && currentQuestion) {
      askAgain = false;
      asking = true;
      sayQuestion(++askId);
    }
    updateUi();
    if (autoNext() && !asking) tickTimer = setTimeout(tick, 1000);
  } else {
    startPlaying();
  }
}

function resetGame() {
  hushStopSound();
  cancelQuestion();
  askAgain = false;
  currentQuestion = null;
  clearTimeout(stopTimer);
  clearTimeout(tickTimer);
  cancelSwitch();
  audio.pause();
  if (ready) audio.currentTime = mode === 'switch' && startAt !== 'resume' ? startPosition(songIndex) : 0;
  state = 'IDLE';
  updateUi();
}

// The Reset button: back to how the app is on first install - no music, default settings, no saved spots.
function resetToDefaults() {
  resetGame();
  songs = [];
  songIndex = 0;
  positions = [];
  // Everything goes back to how it was on install, except the ElevenLabs key and voice
  const keep = { elevenKey, voiceId, voiceName };
  localStorage.clear();
  for (const [k, v] of Object.entries(keep)) localStorage.setItem(k, JSON.stringify(v));
  loadSettings();
  $('questionsOn').checked = questionsOn;
  $('questions').value = questions.join('\n');
  makeVoices();
  // Unload the song once any load in progress has finished
  preparing = preparing.then(() => {
    ready = false;
    audio.removeAttribute('src');
    audio.load();
    updateUi();
    return false;
  });
  stepperRefreshers.forEach((show) => show());
  $('auto').checked = autoRestart;
  showSounds();
  cancelRecording();
  for (let i = 0; i < Pads.COUNT; i++) stopGate(i);
  pads = [];
  editingPads = false;
  window.desktop.padsClear();
  showPads();
  showMode();
  updateUi();
  toast('Reset to defaults');
}

// ---------- Spoken questions ----------

let questionBag = [];        // still to ask this round, in random order
let lastQuestion = null;
let currentQuestion = null;  // on the STOP screen
let asking = false;          // being said now; the countdown waits
let askAgain = false;        // cut short by Pause: say it again on Resume
let askId = 0;
const questionAudio = new Audio();  // plays the saved ElevenLabs voice
let sayToken = 0;

// The question without its audio tags ("[whispers] Tiptoe!" -> "Tiptoe!"): for the screen and
// for the computer's own voice, which would read the tags out loud
function shownWords(text) {
  const words = text.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
  return words || text;
}

function askingQuestions() {
  return questionsOn && questions.length > 0;
}

// Every question once, in random order, then a new round (never the same one twice in a row)
function nextQuestion() {
  questionBag = questionBag.filter((q) => questions.includes(q));
  if (questionBag.length === 0) {
    questionBag = [...questions];
    for (let i = questionBag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [questionBag[i], questionBag[j]] = [questionBag[j], questionBag[i]];
    }
    if (questionBag.length > 1 && questionBag[0] === lastQuestion) {
      [questionBag[0], questionBag[questionBag.length - 1]] = [questionBag[questionBag.length - 1], questionBag[0]];
    }
  }
  lastQuestion = questionBag.shift();
  return lastQuestion;
}

function sayQuestion(id) {
  say(currentQuestion, () => questionDone(id));
  // In case the voice never says it has finished
  setTimeout(() => questionDone(id), 20000);
}

// The question has been said: now the countdown runs
function questionDone(id) {
  if (id !== askId || !asking) return;
  asking = false;
  stopSaying();
  if (state !== 'STOPPED') return;
  updateUi();
  if (autoNext()) {
    if (countdown <= 0) startPlaying();
    else tickTimer = setTimeout(tick, 1000);
  }
}

function cancelQuestion() {
  askId++;
  asking = false;
  stopSaying();
}

// Says the words: in the ElevenLabs voice if it has been made, otherwise in the computer's own voice
async function say(text, done) {
  stopSaying();
  const token = sayToken;
  const finish = () => {
    if (token !== sayToken) return;
    stopSaying();
    done();
  };
  const url = await window.desktop.voiceUrl(voiceId, text);
  if (token !== sayToken) return;
  if (url) {
    questionAudio.src = url;
    questionAudio.onended = finish;
    try {
      await questionAudio.play();
      return;
    } catch {
      if (token !== sayToken) return;
      questionAudio.onended = null;
    }
  }
  if (!window.speechSynthesis) { finish(); return; }
  const words = shownWords(text);
  const u = new SpeechSynthesisUtterance(words);
  u.lang = /[぀-ヿ一-鿿]/.test(words) ? 'ja-JP' : 'en-US';
  u.onend = finish;
  u.onerror = finish;
  speechSynthesis.speak(u);
}

function stopSaying() {
  sayToken++;
  questionAudio.onended = null;
  questionAudio.pause();
  if (window.speechSynthesis) speechSynthesis.cancel();
}

function saveQuestions() {
  questions = [...new Set($('questions').value.split('\n').map((q) => q.trim()).filter(Boolean))];
  $('questions').value = questions.join('\n');
  saveSettings();
  makeVoices();
}

// Says one of the questions now, to hear how it sounds
function tryQuestion() {
  if (asking) return;
  saveQuestions();
  if (questions.length === 0) { toast('Write some questions first'); return; }
  say(questions[Math.floor(Math.random() * questions.length)], () => {});
}

let makingVoices = false;
let makeAgain = false;
let voicesMade = 0;
let voicesToMake = 0;
let voiceError = null;

// Makes the ElevenLabs sound of each question that doesn't have one yet, one at a time,
// and throws away the sounds no longer needed. Made once, they work without internet.
async function makeVoices() {
  if (makingVoices) { makeAgain = true; return; }
  makingVoices = true;
  try {
    do {
      makeAgain = false;
      voiceError = null;
      const key = elevenKey;
      const voice = voiceId;
      const list = [...questions];
      await window.desktop.voiceTidy(voice, list);
      const todo = [];
      for (const q of list) if (!(await window.desktop.voiceUrl(voice, q))) todo.push(q);
      voicesMade = 0;
      voicesToMake = key ? todo.length : 0;
      showVoice();
      for (const q of voicesToMake ? todo : []) {
        if (makeAgain) break;
        const r = await window.desktop.voiceMake(key, voice, q);
        if (r.error) { voiceError = r.error; break; }
        voicesMade++;
        showVoice();
      }
    } while (makeAgain);
  } finally {
    makingVoices = false;
    showVoice();
  }
}

async function showVoice() {
  const menu = $('voice');
  if (![...menu.options].some((o) => o.value === voiceId)) {
    menu.replaceChildren(new Option(voiceName, voiceId));
  }
  menu.value = voiceId;
  let ready = 0;
  for (const q of questions) if (await window.desktop.voiceUrl(voiceId, q)) ready++;
  let status;
  if (makingVoices && voicesToMake > 0) {
    status = `Making the ElevenLabs voice… ${voicesMade}/${voicesToMake}`;
  } else if (voiceError) {
    status = `Couldn't make the voice: ${voiceError}\nThe computer's own voice is used for now. Press “Save” next to the key to try again.`;
  } else if (questions.length === 0) {
    status = 'No questions yet: write some above.';
  } else if (ready === questions.length) {
    status = `ElevenLabs voice ready for all ${ready} questions (works without internet).`;
  } else if (!elevenKey) {
    status = "Using the computer's own voice. Add an ElevenLabs key for a nicer one.";
  } else {
    status = `ElevenLabs voice ready for ${ready} of ${questions.length} questions.`;
  }
  $('voiceStatus').textContent = status;
}

// Fills the Voice menu with the voices on the ElevenLabs account
async function loadVoices() {
  if (!elevenKey) { toast('Add your ElevenLabs key first'); return; }
  toast('Getting your voices…');
  const r = await window.desktop.voiceList(elevenKey);
  if (r.error) { toast("Couldn't get the voices: " + r.error, 4000); return; }
  const menu = $('voice');
  menu.replaceChildren(...r.voices.map((v) => new Option(v.name, v.id)));
  if (!r.voices.some((v) => v.id === voiceId)) menu.prepend(new Option(voiceName, voiceId));
  menu.value = voiceId;
  toast(r.voices.length + ' voices: pick one from the Voice menu');
}

// ---------- Sound pads ----------

const PAD_COLORS = ['#E91E63', '#8E24AA', '#3949AB', '#039BE5', '#00897B', '#7CB342', '#FB8C00', '#6D4C41'];
let pads = [];          // AudioBuffer for each pad, undefined while the pad is empty
let recording = null;   // the pad being recorded: { pad, starting, stream, recorder, started, saving, cancelled }
let padMenuOpen = false;
let editingPads = false;  // "Edit pads" is on: a tap opens the pad's menu instead of playing it
let gateSounds = [];      // the sound playing on each gate pad while it is held
let padCtx = null;

function padAudio() {
  padCtx = padCtx || new AudioContext({ latencyHint: 'interactive' });
  if (padCtx.state === 'suspended') padCtx.resume();
  return padCtx;
}

function buildPads() {
  const grid = $('pads');
  for (let i = 0; i < Pads.COUNT; i++) {
    const b = document.createElement('button');
    b.className = 'pad';
    // Sounds play the moment the pad is pressed (and gate pads stop when it's let go)
    b.addEventListener('pointerdown', (e) => {
      if (e.button === 0) padDown(i);
    });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => padUp(i));
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      padMenu(i);
    });
    grid.append(b);
  }
  $('editPads').onclick = () => {
    editingPads = !editingPads;
    showPads();
  };
  $('padOneShot').onclick = () => setPadMode('oneshot');
  $('padHold').onclick = () => setPadMode('gate');
  showPads();
}

function setPadMode(m) {
  for (let i = 0; i < Pads.COUNT; i++) stopGate(i);
  padMode = m;
  localStorage.setItem('padMode', JSON.stringify(padMode));
  showPads();
}

function showPads() {
  $('pads').querySelectorAll('.pad').forEach((b, i) => {
    const rec = recording && recording.pad === i ? recording : null;
    b.classList.toggle('rec', !!rec);
    b.classList.toggle('empty', !rec && !pads[i]);
    b.style.backgroundColor = !rec && pads[i] ? PAD_COLORS[i] : '';
    b.textContent = rec
      ? (rec.starting ? '…' : rec.saving ? 'Saving…' : '● ' + Math.floor((Date.now() - rec.started) / 1000) + 's')
      : pads[i] ? String(i + 1) : '🎙';
  });
  $('padOneShot').classList.toggle('on', padMode !== 'gate');
  $('padHold').classList.toggle('on', padMode === 'gate');
  $('pads').classList.toggle('editing', editingPads);
  $('editPads').textContent = editingPads ? '✓ Done editing' : '✏️ Edit pads';
  $('padsHint').textContent = editingPads
    ? 'Tap a pad to record it again or delete it.'
    : 'Tap 🎙 to record, tap again to stop. '
      + (padMode === 'gate' ? 'Pads play only while you hold them.' : 'A tap plays the whole sound.')
      + ' Keys 1–8 play the pads.';
}

// A pad (or number key) pressed: open its menu while editing, else play / record / stop recording
function padDown(i) {
  if (editingPads && pads[i] && !recording) {
    padMenu(i);
    return;
  }
  if (recording) {
    if (recording.pad === i) stopRecording();
    return;
  }
  if (pads[i]) playPad(i);
  else startRecording(i);
}

// A pad (or number key) let go: gate pads stop
function padUp(i) {
  stopGate(i);
}

function playPad(i) {
  const ctx = padAudio();
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  src.buffer = pads[i];
  src.connect(gain).connect(ctx.destination);
  src.start();
  if (padMode === 'gate') {
    stopGate(i);
    const sound = { src, gain };
    gateSounds[i] = sound;
    src.onended = () => { if (gateSounds[i] === sound) gateSounds[i] = null; };
  }
  const b = $('pads').children[i];
  b.classList.add('hit');
  setTimeout(() => b.classList.remove('hit'), 120);
}

// Stops a gate pad's sound with a very short fade, so it doesn't click
function stopGate(i) {
  const sound = gateSounds[i];
  if (!sound) return;
  gateSounds[i] = null;
  const t = padCtx.currentTime;
  sound.gain.gain.setValueAtTime(sound.gain.gain.value, t);
  sound.gain.gain.linearRampToValueAtTime(0, t + 0.015);
  sound.src.stop(t + 0.02);
}

async function padMenu(i) {
  if (padMenuOpen || recording || !pads[i]) return;
  padMenuOpen = true;
  const choice = await window.desktop.padMenu(i + 1);
  padMenuOpen = false;
  if (recording || !pads[i]) return;
  if (choice === 'record') {
    startRecording(i);
  } else if (choice === 'delete') {
    stopGate(i);
    pads[i] = undefined;
    window.desktop.padDelete(i);
    showPads();
  }
}

async function startRecording(i) {
  const rec = { pad: i, starting: true };
  recording = rec;
  showPads();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      // Raw sound: no echo cancelling (it would cut out the music being recorded)
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
  } catch (e) {
    console.error('Microphone', e);
    if (recording === rec) recording = null;
    showPads();
    toast("Couldn't use the microphone. Check that Windows lets apps use it.", 3500);
    return;
  }
  if (rec.cancelled) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  const chunks = [];
  rec.stream = stream;
  rec.recorder = new MediaRecorder(stream);
  rec.recorder.ondataavailable = (e) => chunks.push(e.data);
  rec.recorder.onstop = () => finishRecording(rec, chunks);
  rec.recorder.start();
  rec.started = Date.now();
  rec.starting = false;
  rec.ticker = setInterval(showPads, 250);
  rec.limit = setTimeout(stopRecording, Pads.MAX_SECONDS * 1000);
  showPads();
}

function stopRecording() {
  const rec = recording;
  if (!rec || !rec.recorder || rec.saving) return;
  rec.saving = true;
  clearInterval(rec.ticker);
  clearTimeout(rec.limit);
  rec.recorder.stop();
  showPads();
}

async function finishRecording(rec, chunks) {
  rec.stream.getTracks().forEach((t) => t.stop());
  if (rec.cancelled) return;
  try {
    const ctx = padAudio();
    const decoded = await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer());
    const sound = Pads.tidy(toMono(decoded), decoded.sampleRate);
    if (rec.cancelled) return;
    if (!sound) {
      toast("Didn't hear anything. Try again a bit closer to the microphone.", 3000);
    } else {
      const buf = ctx.createBuffer(1, sound.length, decoded.sampleRate);
      buf.copyToChannel(sound, 0);
      pads[rec.pad] = buf;
      await window.desktop.padSave(rec.pad, Pads.wav(sound, decoded.sampleRate));
      if (rec.cancelled) window.desktop.padDelete(rec.pad);  // reset while saving
    }
  } catch (e) {
    console.error('Recording', e);
    toast("Couldn't save that sound. Please try again.", 3000);
  }
  if (recording === rec) recording = null;
  showPads();
}

// Throws away a recording in progress (on reset)
function cancelRecording() {
  const rec = recording;
  if (!rec) return;
  rec.cancelled = true;
  clearInterval(rec.ticker);
  clearTimeout(rec.limit);
  if (rec.recorder && rec.recorder.state !== 'inactive') rec.recorder.stop();
  recording = null;
}

async function loadPads() {
  for (let i = 0; i < Pads.COUNT; i++) {
    const bytes = await window.desktop.padLoad(i);
    if (!bytes) continue;
    try {
      pads[i] = await padAudio().decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    } catch (e) {
      console.error('Could not load pad', i + 1, e);
    }
  }
  showPads();
}

// ---------- Stop sounds ----------

let soundCtx = null;

// One bell-like note: fades in quickly, then dies away over `decay` seconds
function note(hz, at, { vol = 0.3, decay = 0.2, len = 1 } = {}) {
  const t = soundCtx.currentTime + at;
  const osc = soundCtx.createOscillator();
  const gain = soundCtx.createGain();
  osc.frequency.value = hz;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.01);
  gain.gain.setTargetAtTime(0, t + 0.01, decay / 3);
  osc.connect(gain).connect(soundCtx.destination);
  osc.start(t);
  osc.stop(t + len);
}

// One jingle bell struck: a few out-of-tune metal tones; the high ones die away first
function jingleBell(hz, at, vol, decay) {
  const t = soundCtx.currentTime + at;
  for (const [ratio, amp] of [[1, 1], [2.32, 0.5], [4.25, 0.25], [6.8, 0.12]]) {
    const osc = soundCtx.createOscillator();
    const gain = soundCtx.createGain();
    osc.frequency.value = hz * ratio;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol * amp, t + 0.002);
    gain.gain.setTargetAtTime(0, t + 0.002, decay / (1 + ratio * 0.6));
    osc.connect(gain).connect(soundCtx.destination);
    osc.start(t);
    osc.stop(t + decay * 4);
  }
}

// The rattle of the pellets inside the bells: a short band of hiss
function rattle(at, len, vol) {
  const buf = soundCtx.createBuffer(1, Math.floor(soundCtx.sampleRate * len), soundCtx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2);
  const src = soundCtx.createBufferSource();
  src.buffer = buf;
  const filter = soundCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 8000;
  filter.Q.value = 1.5;
  const gain = soundCtx.createGain();
  gain.gain.value = vol;
  src.connect(filter).connect(gain).connect(soundCtx.destination);
  src.start(soundCtx.currentTime + at);
}

const STOP_SOUNDS = {
  chime: {
    name: 'Chime',
    play() {
      // Soft two-note "ding-dong"
      note(784, 0, { decay: 0.6 });
      note(523, 0.28, { decay: 0.6 });
    },
  },
  sleigh: {
    name: '🛷 Sleigh bells',
    play() {
      // "Jingle - jingle - jingle": a strap of six bells shaken three times; each shake strikes every bell once or twice
      for (const at of [0, 0.35, 0.7]) {
        for (const hz of [1250, 1480, 1700, 1950, 2250, 2600]) {
          const hits = 1 + Math.floor(Math.random() * 2);
          for (let h = 0; h < hits; h++) {
            jingleBell(hz * (0.99 + Math.random() * 0.02), at + Math.random() * 0.08, 0.06 * (0.5 + Math.random() * 0.5), 0.4);
          }
        }
        rattle(at, 0.13, 0.043);
      }
    },
  },
  bell: {
    name: '🔔 Big bell',
    play() {
      // A church bell's mix of tones; the low ones ring longest
      for (const [ratio, vol, decay] of [[0.5, 0.11, 3], [1, 0.14, 2.2], [1.19, 0.07, 1.6], [1.5, 0.05, 1.3], [2, 0.07, 1.1], [2.74, 0.03, 0.8], [3.76, 0.02, 0.6]]) {
        note(196 * ratio, 0, { vol, decay, len: 3.5 });
      }
    },
  },
  jingle: {
    name: '🎶 Jingle Bells tune',
    play() {
      // "Jingle bells, jingle bells, jingle all the way" on bells
      const E = 1318.5, G = 1568, C = 1046.5, D = 1174.7;
      const beat = 0.2;
      let at = 0;
      for (const [hz, beats] of [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4]]) {
        note(hz, at, { vol: 0.22, decay: 0.5 });
        note(hz * 2, at, { vol: 0.04, decay: 0.2 });
        at += beats * beat;
      }
    },
  },
  sparkle: {
    name: '✨ Magic sparkle',
    play() {
      // Quick rising twinkles
      for (let k = 0; k < 14; k++) {
        note(1500 + k * 180 + Math.random() * 300, k * 0.05, { vol: 0.1, decay: 0.4, len: 0.6 });
      }
    },
  },
};

const sfx = new Audio();  // plays the user's own sound files
let lastSound = null;     // the sound played at the last stop

// Fills the Stop sound menu: the built-in sounds, the user's own, then the random choices
function showSounds() {
  const menu = $('sound');
  menu.replaceChildren();
  for (const [key, s] of Object.entries(STOP_SOUNDS)) menu.add(new Option(s.name, key));
  for (const p of mySounds) menu.add(new Option('🎵 ' + songTitle(p), 'file:' + p));
  if (mySounds.length) menu.add(new Option('🎲 Random: my sounds', 'random-mine'));
  menu.add(new Option('🎲 Random: all sounds', 'random-all'));
  // A sound that is no longer there falls back to the chime
  menu.value = [...menu.options].some((o) => o.value === stopSound) ? stopSound : 'chime';
  $('mySoundsName').textContent = mySounds.length === 0 ? 'My sounds: none'
    : 'My sounds: ' + mySounds.length;
  $('clearSounds').hidden = mySounds.length === 0;
}

async function addSounds() {
  const picked = await window.desktop.chooseSounds();
  if (picked.length === 0) return;
  mySounds = [...new Set([...mySounds, ...picked])];
  // Start with the new sound, or with all of them at random if several were added
  stopSound = picked.length === 1 ? 'file:' + picked[0] : 'random-mine';
  saveSettings();
  showSounds();
}

function clearSounds() {
  mySounds = [];
  if (stopSound.startsWith('file:') || stopSound === 'random-mine') stopSound = 'chime';
  saveSettings();
  showSounds();
}

// The sound for this stop: the chosen one, or a random one (not the same twice in a row)
function pickSound() {
  const mine = mySounds.map((p) => 'file:' + p);
  const choice = $('sound').value;
  const pool = choice === 'random-mine' ? mine
    : choice === 'random-all' ? [...Object.keys(STOP_SOUNDS), ...mine] : [choice];
  const others = pool.length > 1 ? pool.filter((k) => k !== lastSound) : pool;
  return others[Math.floor(Math.random() * others.length)] || 'chime';
}

async function playStopSound() {
  const key = pickSound();
  lastSound = key;
  if (key.startsWith('file:')) {
    sfx.src = await window.desktop.fileUrl(key.slice(5));
    sfx.play().catch(() => {});
    return;
  }
  try {
    soundCtx = soundCtx || new AudioContext();
    STOP_SOUNDS[key].play();
  } catch { /* no sound device */ }
}

// Cuts a long sound file short when the music starts again
function hushStopSound() {
  sfx.pause();
}

function trySound() {
  hushStopSound();
  playStopSound();
}

// ---------- Music ----------

function loadSong(path) {
  return new Promise(async (resolve) => {
    const done = (ok) => {
      audio.removeEventListener('loadedmetadata', onOk);
      audio.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onOk = () => done(true);
    const onErr = () => done(false);
    audio.addEventListener('loadedmetadata', onOk);
    audio.addEventListener('error', onErr);
    audio.src = await window.desktop.fileUrl(path);
    audio.load();
  });
}

// Loads one song at a time, so a Start pressed while a song is loading waits for it.
let preparing = Promise.resolve(false);
function preparePlayer(index) {
  preparing = preparing.then(() => loadPlayer(index));
  return preparing;
}

async function loadPlayer(index) {
  ready = false;
  for (let tries = 0; tries < songs.length; tries++) {
    const i = (index + tries) % songs.length;
    if (await loadSong(songs[i])) {
      songIndex = i;
      ready = true;
      audio.loop = songs.length === 1;
      if (mode === 'switch') audio.currentTime = startPosition(i);
      return true;
    }
  }
  audio.removeAttribute('src');
  toast("Couldn't open the music. Please choose it again.", 3500);
  return false;
}

audio.addEventListener('ended', async () => {
  if (songs.length <= 1) return;
  if (mode === 'switch') {
    if (state === 'PLAYING') switchTime();
    return;
  }
  const wasPlaying = state === 'PLAYING';
  if (await preparePlayer((songIndex + 1) % songs.length) && wasPlaying) {
    audio.play().catch(() => {});
  }
  updateUi();
});

async function pickMusic() {
  const picked = await window.desktop.chooseMusic();
  if (picked.length === 0) return;
  localStorage.setItem('songs', JSON.stringify(picked));

  resetGame();
  songs = picked;
  songIndex = 0;
  positions = [];
  await preparePlayer(0);
  updateUi();
  if (mode === 'switch' && startAt === 'catchy') findCatchyParts();
}

function songName(path) {
  return path.split(/[\\/]/).pop() || 'Song';
}

// File name without the extension, e.g. "Happy.mp3" -> "Happy"
function songTitle(path) {
  return songName(path).replace(/\.[^.]+$/, '');
}

// ---------- Start ----------

songs = loadSetting('songs', []);
buildUi();
updateUi();
if (songs.length > 0) preparePlayer(0).then(updateUi);
if (mode === 'switch' && startAt === 'catchy') findCatchyParts();
loadPads();
makeVoices();
setInterval(updateProgress, 500);

const { app, BrowserWindow, dialog, ipcMain, powerSaveBlocker } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let win;
let blockerId = null;

function createWindow() {
  win = new BrowserWindow({
    width: 480,
    height: 820,
    minWidth: 360,
    minHeight: 600,
    backgroundColor: '#37474F',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      // Keep the stop timer and music going while the window is minimized.
      backgroundThrottling: false,
    },
  });
  // The title bar shows the app's name, so a Lab build says "Musical Chairs Lab"
  win.on('page-title-updated', (e) => e.preventDefault());
  win.setTitle(app.getName());
  win.loadFile(path.join(__dirname, 'index.html'));
}

ipcMain.handle('choose-music', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: 'Choose music',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio', extensions: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'webm'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return result.canceled ? [] : result.filePaths;
});

ipcMain.handle('choose-sounds', async () => {
  const result = await dialog.showOpenDialog(win, {
    title: 'Add stop sounds',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Audio', extensions: ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'webm'] },
      { name: 'All files', extensions: ['*'] },
    ],
  });
  return result.canceled ? [] : result.filePaths;
});

ipcMain.handle('confirm-reset', async () => {
  const result = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Reset',
    message: 'Reset everything?',
    detail: 'This clears your chosen music, settings, saved song spots, sound pads and questions. Your music files and ElevenLabs key are kept.',
    buttons: ['Reset', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  });
  return result.response === 0;
});

// Sound pads are saved as pads/pad1.wav ... pad8.wav in the app's settings folder
const padsDir = () => path.join(app.getPath('userData'), 'pads');
function padFile(i) {
  if (!Number.isInteger(i) || i < 0 || i >= 8) throw new Error('No such pad: ' + i);
  return path.join(padsDir(), `pad${i + 1}.wav`);
}
ipcMain.handle('pad-load', async (_e, i) => {
  try { return await fs.promises.readFile(padFile(i)); } catch { return null; }
});
ipcMain.handle('pad-save', async (_e, i, bytes) => {
  await fs.promises.mkdir(padsDir(), { recursive: true });
  await fs.promises.writeFile(padFile(i), Buffer.from(bytes));
});
ipcMain.handle('pad-delete', (_e, i) => fs.promises.rm(padFile(i), { force: true }));
ipcMain.handle('pads-clear', () => fs.promises.rm(padsDir(), { recursive: true, force: true }));
ipcMain.handle('pad-menu', async (_e, n) => {
  const result = await dialog.showMessageBox(win, {
    type: 'question',
    title: 'Sound pad',
    message: `Sound pad ${n}`,
    buttons: ['Record again', 'Delete', 'Cancel'],
    defaultId: 2,
    cancelId: 2,
  });
  return ['record', 'delete', null][result.response];
});

// Spoken questions: each question in the ElevenLabs voice, made once and saved as
// questions/<hash>.mp3 in the app's settings folder, so the game works without internet
// Eleven v4: speaks English, Japanese and more, and follows audio tags such as [whispers] or [excited]
const VOICE_MODEL = 'eleven_v4';
const ELEVEN = 'https://api.elevenlabs.io/v1/';
const questionsDir = () => path.join(app.getPath('userData'), 'questions');
function voiceFile(voice, text) {
  const hash = crypto.createHash('sha1').update(`${voice}\n${VOICE_MODEL}\n${text}`).digest('hex');
  return path.join(questionsDir(), hash + '.mp3');
}
// A short, readable reason for a refused request
async function elevenError(res) {
  try {
    const detail = (await res.json()).detail;
    const message = typeof detail === 'string' ? detail : detail && detail.message;
    if (message) return message;
  } catch { /* not JSON */ }
  return res.status === 401 ? "ElevenLabs didn't accept the key" : 'ElevenLabs error ' + res.status;
}
ipcMain.handle('voice-url', async (_e, voice, text) => {
  const f = voiceFile(voice, text);
  try { await fs.promises.access(f); return pathToFileURL(f).href; } catch { return null; }
});
ipcMain.handle('voice-make', async (_e, key, voice, text) => {
  let res;
  try {
    res = await fetch(`${ELEVEN}text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: VOICE_MODEL }),
    });
  } catch { return { error: 'no internet connection.' }; }
  if (!res.ok) return { error: await elevenError(res) };
  const f = voiceFile(voice, text);
  await fs.promises.mkdir(questionsDir(), { recursive: true });
  await fs.promises.writeFile(f + '.part', Buffer.from(await res.arrayBuffer()));
  await fs.promises.rename(f + '.part', f);
  return { ok: true };
});
ipcMain.handle('voice-list', async (_e, key) => {
  let res;
  try {
    res = await fetch(ELEVEN + 'voices', { headers: { 'xi-api-key': key } });
  } catch { return { error: 'no internet connection' }; }
  if (!res.ok) return { error: await elevenError(res) };
  const { voices = [] } = await res.json();
  return { voices: voices.map((v) => ({ id: v.voice_id, name: v.name || 'Voice' })) };
});
// Throws away the sounds of questions no longer on the list (or in another voice)
ipcMain.handle('voice-tidy', async (_e, voice, texts) => {
  const keep = new Set(texts.map((t) => path.basename(voiceFile(voice, t))));
  let names = [];
  try { names = await fs.promises.readdir(questionsDir()); } catch { return; }
  await Promise.all(names.filter((n) => !keep.has(n))
    .map((n) => fs.promises.rm(path.join(questionsDir(), n), { force: true })));
});

ipcMain.handle('file-url', (_e, p) => pathToFileURL(p).href);

ipcMain.handle('read-file', (_e, p) => fs.promises.readFile(p));

// Stops the screen and computer from sleeping while a game is running.
ipcMain.on('keep-awake', (_e, on) => {
  if (on && blockerId === null) {
    blockerId = powerSaveBlocker.start('prevent-display-sleep');
  } else if (!on && blockerId !== null) {
    powerSaveBlocker.stop(blockerId);
    blockerId = null;
  }
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());

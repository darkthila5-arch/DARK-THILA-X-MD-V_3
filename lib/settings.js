const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const SETTINGS_DIR = path.join(DATA_DIR, 'settings');
const OLD_FILE = path.join(DATA_DIR, 'settings.json'); // single-settings layout (old versions) -> becomes "main"
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(SETTINGS_DIR, { recursive: true });

const defaults = {
  botName: 'DARK THILA X MD V_3',
  footer: '© DARK THILA X MD V_3',
  botImage: '',             // general bot image (used for the menu / alive when they have no image of their own)
  menuPills: false,         // menu with two side-by-side buttons (Menu | Status)
  menuBoxes: false,         // menu header as three dark code-block boxes
  menuCatalog: false,       // show the menu image as a catalog (product) card
  catalogPrice: '9.99',
  catalogCurrency: 'USD',
  autoDelete: false,        // delete messages this number sends that match the admin's block list
  sewOn: false,             // AI friend (premium sessions)
  sewName: '',
  sewNumber: '',            // the number that chats with her in private
  sewStyle: '',             // extra personality
  menuImage: '',            // image of the .menu card (empty = botImage)
  aliveImage: '',           // image of the .alive card (empty = botImage)
  prefix: '.',
  mainOwner: process.env.MAIN_OWNER || '', // Main owner number (with country code)
  ownerName: 'Owner',
  buttons: false,           // show menus as tappable WhatsApp buttons
  menuStyle: 'buttons',     // 'buttons' = image + one button per category | 'select' = image, then an "Open menu" select list
  alwaysOnline: false,      // show the bot number as "online" all the time
  callReject: true,
  rejectMsg: "📵 Sorry, I can't answer calls. Please send a text message instead.",
  rejectImg: '',
  viewOnce: true,           // save view-once media; the owner replying to it gets it in the inbox
  antidelete: false,        // re-send deleted messages
  antideleteDest: 'inbox',  // 'inbox' = owner's own chat, 'chat' = the chat where it was deleted
  statusView: true,         // mark contacts' statuses as viewed
  channelReact: false,      // react to the admin's channel posts (the owner must switch it on)
  sinhala: false,           // system messages and AI answers in Sinhala
  channelLabel: true,       // "forwarded from channel" look (switched on /sessions)
  statusReact: true,        // react to contacts' statuses
  aliveAudio: '',           // voice note sent after .alive (uploaded file)
  aliveVideo: '',           // video note sent after .alive (uploaded file)
  statusSend: true,         // ".send" reply to a status sends it to the inbox
  sendMsg: '❤️ ලස්සන status එකක්', // your ".send" message is edited into this
  statusEmoji: '',          // emoji(s) used for status reacts, space separated; empty = random from a default list
  botMode: 'public',        // 'private' = only the owners can use commands
  autoRead: false,          // mark incoming messages as read
  autoPresence: 'off',      // 'composing' (typing…) | 'recording' | 'off'
  disabledCmds: [],         // commands switched off on the Settings page
  forwardTo: ''             // optional number: anti-delete / view-once items go to THIS number's chat instead of the bot number's own inbox
};
// Every session has its own settings file: data/settings/<sessionId>.json
// "Session owner" = the WhatsApp number linked to that session (detected automatically).

const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu;
const caches = new Map();
const clean = (id) => String(id || 'main').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'main';
const fileOf = (id) => path.join(SETTINGS_DIR, id + '.json');

function load(id) {
  let saved = {};
  try { saved = JSON.parse(fs.readFileSync(fileOf(id), 'utf8')); }
  catch {
    if (id === 'main') { try { saved = JSON.parse(fs.readFileSync(OLD_FILE, 'utf8')); } catch {} }
  }
  if (saved.ownerNumber && !saved.mainOwner) saved.mainOwner = saved.ownerNumber; // very old migration
  const c = { ...defaults, ...saved };
  if (id !== 'main' && saved.mainOwner === undefined) c.mainOwner = ''; // MAIN_OWNER env belongs to the admin's own session only
  delete c.ownerNumber;
  caches.set(id, c);
  return c;
}
const cacheOf = (id) => caches.get(id) || load(id);

const raw = (id) => ({ ...cacheOf(clean(id)) }); // the session's own values only

// admin defaults (/sessions): used wherever a session has not set something of its own
const DEFAULT_KEYS = ['botName', 'footer', 'menuImage', 'aliveImage', 'aliveVideo', 'aliveAudio'];
const unset = (c, k) => !c[k] || c[k] === defaults[k];
function get(id) {
  const c = raw(id);
  const d = cacheOf('_default');
  for (const k of DEFAULT_KEYS) {
    if (!unset(c, k) || unset(d, k)) continue;
    if (k.endsWith('Image') && c.botImage) continue; // the session's own bot image wins
    c[k] = d[k];
  }
  return c;
}

function set(id, obj) {
  id = clean(id);
  const cache = cacheOf(id);
  obj = obj || {};
  for (const k of Object.keys(defaults)) {
    if (obj[k] === undefined) continue;
    if (typeof defaults[k] === 'boolean') cache[k] = !!obj[k];
    else if (k === 'statusEmoji') cache[k] = (String(obj[k]).match(EMOJI) || []).slice(0, 10).join(' ');
    else if (k === 'aliveAudio' || k === 'aliveVideo') cache[k] = /^\/media\/[\w.-]+$/.test(String(obj[k])) ? String(obj[k]) : '';
    else if (k === 'sewName') cache[k] = String(obj[k]).replace(/[^\p{L}\p{M} ]/gu, '').trim().slice(0, 20);
    else if (k === 'sewStyle') cache[k] = String(obj[k]).trim().slice(0, 400);
    else if (k === 'mainOwner' || k === 'forwardTo' || k === 'sewNumber') cache[k] = String(obj[k]).replace(/\D/g, '');
    else if (k === 'menuStyle') cache[k] = String(obj[k]).trim() === 'select' ? 'select' : 'buttons';
    else if (k === 'antideleteDest') cache[k] = String(obj[k]).trim() === 'chat' ? 'chat' : 'inbox';
    else if (k === 'botMode') cache[k] = obj[k] === 'private' ? 'private' : 'public';
    else if (k === 'autoPresence') cache[k] = ['composing', 'recording'].includes(obj[k]) ? obj[k] : 'off';
    else if (k === 'disabledCmds') cache[k] = Array.isArray(obj[k]) ? [...new Set(obj[k].map(String))].filter((n) => /^[\w-]{1,30}$/.test(n)).slice(0, 300) : [];
    else cache[k] = String(obj[k]).trim();
  }
  if (!cache.prefix) cache.prefix = '.';
  fs.writeFileSync(fileOf(id), JSON.stringify(cache, null, 2));
  return { ...cache };
}

function remove(id) {
  id = clean(id);
  caches.delete(id);
  fs.rmSync(fileOf(id), { force: true });
}

// returns { image: Buffer | {url} } or null, usable directly in sock.sendMessage
function imageSource(src) {
  if (!src) return null;
  if (src.startsWith('/media/')) {
    const f = path.join(UPLOAD_DIR, path.basename(src));
    return fs.existsSync(f) ? { image: fs.readFileSync(f) } : null;
  }
  // http(s) only: Baileys treats any other string as a file path on the server
  return /^https?:\/\//i.test(src) ? { image: { url: src } } : null;
}

// built-in default image (assets/default-bot.png): used when a session has set no image of its own
const DEFAULT_IMAGE = path.join(__dirname, '..', 'assets', 'default-bot.png');
let defaultBuf;
function defaultImage() {
  try { if (!defaultBuf) defaultBuf = fs.readFileSync(DEFAULT_IMAGE); return { image: defaultBuf }; } catch { return null; }
}

// the image for one place ("menuImage" / "aliveImage"): its own image -> the general bot image -> the built-in default
function imageFor(cfg, key) { return imageSource(cfg[key]) || imageSource(cfg.botImage) || defaultImage(); }

module.exports = { get, raw, DEFAULT_KEYS, defaults, set, remove, imageSource, imageFor, defaultImage, DATA_DIR, UPLOAD_DIR };

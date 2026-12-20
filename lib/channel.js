// "Forwarded from a WhatsApp Channel" look: every text / image / video / audio / document / sticker the bot sends gets the
// "Forwarded many times" label, the channel name on top and a "View channel" button (like the big channel bots).
//
//   CHANNEL_LINK  (optional env)  channel link or invite code.  Default = the link below.  Set to "off" to disable.
//   CHANNEL_JID   (optional env)  e.g. 120363xxxxxxxxxxxx@newsletter  – use it when the live lookup does not work.
//   CHANNEL_NAME  (optional env)  name to show with CHANNEL_JID.
//
// The channel id is looked up ONCE (needs a live socket) and then remembered in DATA_DIR/channel.json, so a failed
// lookup after a restart / re-link can no longer switch the style off. Owner command  .setchannel  sets it by hand.
const fs = require('fs');
const path = require('path');
const DEFAULT = 'https://whatsapp.com/channel/0029VbCEHbvGZNClUjt8aZ46';
const RAW = String(process.env.CHANNEL_LINK || DEFAULT).trim();
const OFF = /^(off|none|false|0)$/i.test(RAW);
const CODE = RAW.replace(/^.*\/channel\//i, '').replace(/[/?#].*$/, '');
const FILE = path.join(require('./settings').DATA_DIR, 'channel.json');

const KEYS = ['text', 'image', 'video', 'audio', 'document', 'sticker', 'location', 'contacts'];
const NOT_CONTENT = ['edit', 'delete', 'react', 'forward', 'disappearingMessagesInChat']; // protocol messages: never decorate
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errText = (e) => [e?.message || 'error', e?.output?.statusCode, e?.data ? JSON.stringify(e.data).slice(0, 150) : ''].filter(Boolean).join(' ');

let info = null;      // { jid, name }
let source = '';      // env | saved | lookup | manual
let lastError = '';
let inflight = null;
let retryAt = 0;

function persist(via) {
  try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify({ code: CODE, jid: info.jid, name: info.name, via })); }
  catch (e) { console.warn('[channel] could not save channel.json:', e.message); }
}

(function init() { // explicit env > saved file
  const envJid = String(process.env.CHANNEL_JID || '').trim();
  if (/^\d+@newsletter$/.test(envJid)) { info = { jid: envJid, name: String(process.env.CHANNEL_NAME || '').trim() }; source = 'env'; return; }
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (d?.jid && /@newsletter$/.test(d.jid) && d.code === CODE) { info = { jid: d.jid, name: d.name || '' }; source = d.via === 'manual' ? 'manual' : 'saved'; }
  } catch {}
})();

// asks WhatsApp for the channel id (one request at a time, retried every 30 s while it keeps failing)
function resolve(sock) {
  if (inflight) return inflight;
  if (retryAt > Date.now()) return Promise.resolve(null);
  inflight = (async () => {
    try {
      const meta = await Promise.race([sock.newsletterMetadata('invite', CODE), sleep(15000).then(() => { throw new Error('timeout (15 s)'); })]);
      const jid = meta?.id;
      if (!jid) throw new Error('WhatsApp gave no channel id');
      info = { jid, name: typeof meta.name === 'string' ? meta.name : (meta.name?.text || meta.thread_metadata?.name?.text || '') };
      source = 'lookup'; lastError = ''; persist('lookup');
      console.log(`[channel] ready: ${info.name || '(no name)'} ${info.jid}`);
      return info;
    } catch (e) {
      lastError = errText(e); retryAt = Date.now() + 30 * 1000;
      console.warn('[channel] lookup failed:', lastError, '– use  .setchannel  or CHANNEL_JID if this keeps happening');
      return null;
    } finally { inflight = null; }
  })();
  return inflight;
}

// never makes a message wait long: gives up after 3 s (the lookup keeps running in the background)
async function lookup(sock) {
  if (info) return info;
  if (OFF || !CODE || !sock) return null;
  return Promise.race([resolve(sock), sleep(3000).then(() => null)]);
}

function setManual({ jid, name }) {
  if (!/^\d+@newsletter$/.test(String(jid || ''))) throw new Error('that is not a channel id (it looks like 120363xxxxxxxxxxxx@newsletter)');
  info = { jid, name: String(name || '').trim() }; source = 'manual'; lastError = ''; retryAt = 0;
  persist('manual');
  return info;
}

const status = () => ({ code: CODE, off: OFF || !CODE, jid: info?.jid || null, name: info?.name || '', source, lastError, retryIn: Math.max(0, Math.round((retryAt - Date.now()) / 1000)) });

// adds the "forwarded from channel" contextInfo to one message (returns the content unchanged when it does not apply)
async function decorate(sock, jid, content) {
  try {
    if (OFF || !CODE || !content) return content;
    const ok = KEYS.some((k) => content[k] !== undefined) && !NOT_CONTENT.some((k) => content[k] !== undefined) && !/@newsletter$|^status@broadcast$/.test(String(jid));
    if (!ok) return content;
    const ch = await lookup(sock);
    if (!ch) return content;
    return {
      ...content,
      contextInfo: {
        forwardingScore: 999, isForwarded: true,
        forwardedNewsletterMessageInfo: { newsletterJid: ch.jid, newsletterName: ch.name || 'Channel', serverMessageId: 100 + Math.floor(Math.random() * 900) },
        ...(content.contextInfo || {})
      }
    };
  } catch (e) { console.warn('[channel] style skipped:', e.message); return content; }
}

function apply(sock) {
  if (OFF || !CODE || sock.__channelStyle) return;
  sock.__channelStyle = true;
  const orig = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, opts) => {
    // EVERY message gets the channel look. `noChannel` only keeps the text un-bolded (see style.js) – it is removed here.
    if (content && content.noChannel !== undefined) { const { noChannel, ...rest } = content; content = rest; }
    return orig(jid, await decorate(sock, jid, content), opts);
  };
  resolve(sock); // look the channel up right away, so the first messages are already styled
}

// contextInfo for messages that are built by hand (interactive/button menus) and therefore skip the sendMessage wrapper
async function forwardInfo(sock) {
  if (OFF || !CODE) return {};
  const ch = await lookup(sock);
  if (!ch) return {};
  return {
    forwardingScore: 999, isForwarded: true,
    forwardedNewsletterMessageInfo: { newsletterJid: ch.jid, newsletterName: ch.name || 'Channel', serverMessageId: 100 + Math.floor(Math.random() * 900) }
  };
}

module.exports = { apply, CODE, forwardInfo, decorate, setManual, status };

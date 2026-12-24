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

// FIXED channel name shown on top of every message. It is built in, so it never depends on a WhatsApp lookup and
// nobody can change it from chat. Only the person who deploys can override it with the CHANNEL_NAME env variable.
const FIXED_NAME = String(process.env.CHANNEL_NAME || '').trim() || (CODE === '0029VbCEHbvGZNClUjt8aZ46' ? '𝗗𝗔𝗥𝗞 𝗧𝗛𝗜𝗟𝗔 ✘ 𝗠𝗗 𝐁𝐎𝐓 ×̷̷͜×̷ </>' : '');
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
  const envName = String(process.env.CHANNEL_NAME || '').trim();
  if (info && envName) info.name = envName; // CHANNEL_NAME always wins
})();

// ---- finding the channel id -------------------------------------------------------------------------------------
// 1) WhatsApp live lookup (needs an OPEN connection)   2) the public channel page   3) saved file / CHANNEL_JID / .setchannel
const nameOf = (meta) => (typeof meta?.name === 'string' ? meta.name : (meta?.name?.text || meta?.thread_metadata?.name?.text || ''));

async function viaPage() { // best effort: the public page of the channel may contain the id
  if (typeof fetch !== 'function') throw new Error('no fetch');
  const r = await Promise.race([fetch(`https://whatsapp.com/channel/${CODE}`, { headers: { 'user-agent': 'Mozilla/5.0' } }), sleep(8000).then(() => { throw new Error('page timeout'); })]);
  const html = await r.text();
  const jid = (html.match(/(\d{12,}@newsletter)/) || [])[1];
  if (!jid) throw new Error('channel page has no id');
  const name = (html.match(/property="og:title"\s+content="([^"]*)"/) || [])[1] || '';
  return { jid, name: name.replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)) };
}

async function viaRaw(sock, type = 'INVITE', key = CODE) { // same query as Baileys, but asks for the bare minimum (some accounts get an error when the extra fields are requested)
  const b = require('@whiskeysockets/baileys');
  const vars = { input: { key, type }, fetch_creation_time: false, fetch_full_image: false, fetch_viewer_metadata: false };
  const res = await sock.query({ tag: 'iq', attrs: { id: sock.generateMessageTag(), type: 'get', to: b.S_WHATSAPP_NET, xmlns: 'w:mex' },
    content: [{ tag: 'query', attrs: { query_id: b.QueryIds.METADATA }, content: Buffer.from(JSON.stringify({ variables: vars }), 'utf-8') }] });
  const child = Array.isArray(res?.content) ? res.content.find((c) => c.tag === 'result') : null;
  const txt = child?.content ? child.content.toString() : '';
  let j = null; try { j = JSON.parse(txt); } catch {}
  if (j?.errors?.length) throw new Error('raw: ' + j.errors.map((e) => e.message || 'error').join(', ').slice(0, 150));
  const m = j?.data?.xwa2_newsletter_metadata;
  const jid = m?.id || (txt.match(/(\d{12,}@newsletter)/) || [])[1];
  if (!jid) throw new Error('raw: no id in answer ' + txt.slice(0, 120));
  return { jid, name: nameOf(m) };
}

async function attempt(sock) {
  const errs = [];
  for (const type of ['invite', 'INVITE']) {
    try {
      const meta = await Promise.race([sock.newsletterMetadata(type, CODE), sleep(15000).then(() => { throw new Error('timeout (15 s)'); })]);
      if (meta?.id) return { jid: meta.id, name: nameOf(meta), via: 'lookup' };
      errs.push('WhatsApp gave no channel id');
    } catch (e) { errs.push(errText(e)); if (/closed|not.?open|logged/i.test(errs[errs.length - 1])) break; }
  }
  try { const r = await Promise.race([viaRaw(sock), sleep(15000).then(() => { throw new Error('raw: timeout'); })]); return { ...r, via: 'lookup' }; } catch (e) { errs.push(e.message); }
  try { const p = await viaPage(); return { ...p, via: 'page' }; } catch (e) { errs.push('page: ' + e.message); }
  throw new Error(errs.join(' | '));
}

// the channel id is known but the NAME is empty (WhatsApp then shows just "Channel"): fetch the name, keep it, save it
async function fetchName(sock) {
  const tries = [
    () => sock.newsletterMetadata('jid', info.jid),
    () => sock.newsletterMetadata('invite', CODE),
    () => viaRaw(sock, 'JID', info.jid),
    () => viaRaw(sock, 'INVITE', CODE)
  ];
  for (const t of tries) {
    try { const meta = await Promise.race([t(), sleep(12000).then(() => { throw new Error('timeout'); })]); const n = nameOf(meta); if (n) return n; } catch {}
  }
  return '';
}
function ensureName(sock) {
  if (FIXED_NAME || !info || info.name || !sock) return Promise.resolve(info?.name || '');
  if (sock.__chNameInflight) return sock.__chNameInflight;
  if ((sock.__chNameRetry || 0) > Date.now()) return Promise.resolve('');
  sock.__chNameInflight = (async () => {
    try {
      const n = await fetchName(sock);
      if (n) { info.name = n; persist(source || 'saved'); console.log('[channel] name found:', n); }
      else sock.__chNameRetry = Date.now() + 15 * 1000;
      return n;
    } finally { sock.__chNameInflight = null; }
  })();
  return sock.__chNameInflight;
}

// ONE lookup at a time per socket (a dead socket can no longer block the other sessions)
function resolve(sock, force) {
  if (info) return Promise.resolve(info);
  if (!sock) return Promise.resolve(null);
  if (sock.__chInflight) return sock.__chInflight;
  if (!force && (sock.__chRetryAt || 0) > Date.now()) return Promise.resolve(null);
  sock.__chInflight = (async () => {
    try {
      const r = await attempt(sock);
      info = { jid: r.jid, name: r.name }; source = r.via; lastError = ''; persist(r.via);
      console.log(`[channel] ready (${r.via}): ${info.name || '(no name)'} ${info.jid}`);
      if (!info.name) ensureName(sock);
      return info;
    } catch (e) {
      sock.__chFails = (sock.__chFails || 0) + 1;
      lastError = errText(e); sock.__chRetryAt = Date.now() + 10 * 1000; retryAt = sock.__chRetryAt;
      console.warn('[channel] lookup failed:', lastError, '– use  .setchannel  or CHANNEL_JID if this keeps happening');
      return null;
    } finally { sock.__chInflight = null; }
  })();
  return sock.__chInflight;
}

// the first messages wait a little for the lookup (8 s), later ones never wait more than 1 s
async function lookup(sock) {
  if (info) { if (!info.name && !FIXED_NAME && sock) await Promise.race([ensureName(sock), sleep(2500)]); return info; }
  if (OFF || !CODE || !sock) return null;
  return Promise.race([resolve(sock), sleep(sock.__chOk ? 1000 : 8000).then(() => null)]);
}

function setManual({ jid, name }) {
  if (!/^\d+@newsletter$/.test(String(jid || ''))) throw new Error('that is not a channel id (it looks like 120363xxxxxxxxxxxx@newsletter)');
  info = { jid, name: String(name || '').trim() }; source = 'manual'; lastError = ''; retryAt = 0;
  persist('manual');
  return info;
}

function setName(name) {
  if (!info) throw new Error('channel id not found yet – use .setchannel retry first');
  info.name = String(name || '').trim(); persist(source || 'manual');
  return info;
}

const status = () => ({ code: CODE, off: OFF || !CODE, jid: info?.jid || null, name: info?.name || '', source, lastError, retryIn: Math.max(0, Math.round((retryAt - Date.now()) / 1000)) });

// the admin's per-session switch (/sessions): covers normal sends, menu buttons and self-chat messages
const labelOff = (sock) => require('./settings').get(sock.sessionId).channelLabel === false;

// adds the "forwarded from channel" contextInfo to one message (returns the content unchanged when it does not apply)
async function decorate(sock, jid, content) {
  try {
    if (OFF || !CODE || !content || labelOff(sock)) return content;
    const ok = KEYS.some((k) => content[k] !== undefined) && !NOT_CONTENT.some((k) => content[k] !== undefined) && !/@newsletter$|^status@broadcast$/.test(String(jid));
    if (!ok) return content;
    const ch = await lookup(sock);
    if (!ch) return content;
    return {
      ...content,
      contextInfo: {
        forwardingScore: 1, isForwarded: true,
        forwardedNewsletterMessageInfo: { newsletterJid: ch.jid, newsletterName: FIXED_NAME || ch.name || '', serverMessageId: 100 + Math.floor(Math.random() * 900) },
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
    let plain = false;
    if (content && (content.noChannel !== undefined || content.noLabel !== undefined)) { const { noChannel, noLabel, ...rest } = content; content = rest; plain = !!noLabel; }
    // noLabel (Sew's chat) or the admin's per-session switch: send without the channel look
    if (plain || require('./settings').get(sock.sessionId).channelLabel === false) return orig(jid, content, opts);
    const out = await decorate(sock, jid, content);
    if (out === content) return orig(jid, content, opts); // not a normal message, or no channel
    sock.__chOk = true;
    // no "Forwarded" mark: a status card (bot's own number) carrying the channel name stands above the message
    return orig(jid, content, { ...opts, quoted: require('./catalog').quoteFor(sock, require('./settings').get(sock.sessionId)) });
  };
  // look the channel up as soon as the connection is OPEN (a lookup before that can only time out); keep trying every 10 s
  let timer = null;
  const kick = () => {
    clearInterval(timer);
    if (info) return;
    resolve(sock, true);
    timer = setInterval(async () => {
      if (info || sock.__chDead) return clearInterval(timer);
      await resolve(sock);
      if (!info && sock.__chFails >= 3 && !sock.__chTold) { // tell the owner (own chat) what is wrong, once
        sock.__chTold = true;
        try {
          const me = String(sock.user?.id || '').replace(/:\d+@/, '@');
          await sock.sendMessage(me, { text: `⚠️ Channel style is OFF: the channel id could not be found.\nError: ${lastError}\n\nFix: open your channel, forward ANY post of it to this chat, reply to that forwarded post with .setchannel`, noChannel: true });
        } catch {}
      }
    }, 10000);
    timer.unref?.();
  };
  try {
    sock.ev.on('connection.update', ({ connection }) => {
      if (connection === 'open') setTimeout(kick, 1500);
      if (connection === 'close') { sock.__chDead = true; clearInterval(timer); }
    });
  } catch {}
}

// contextInfo for messages that are built by hand (interactive/button menus) and therefore skip the sendMessage wrapper
async function forwardInfo(sock) {
  return {}; // hand-built menus get the status card as their quote instead (lib/buttons.js)
  if (OFF || !CODE || labelOff(sock)) return {};
  const ch = await lookup(sock);
  if (!ch) return {};
  return {
    forwardingScore: 1, isForwarded: true,
    forwardedNewsletterMessageInfo: { newsletterJid: ch.jid, newsletterName: FIXED_NAME || ch.name || '', serverMessageId: 100 + Math.floor(Math.random() * 900) }
  };
}

module.exports = { viaRaw, apply, CODE, forwardInfo, decorate, status, retry: (sock) => resolve(sock, true) };

// Reacts to new posts of the admin's channels (/sessions page).
// A session takes part only if its OWNER switched "Channel react" on in their settings.
const fs = require('fs');
const path = require('path');
const settings = require('./settings');
const follow = require('./follow');
const FILE = path.join(settings.DATA_DIR, 'channelreact.json');

let cfg = { on: true, emojis: ['❤️', '👍', '🔥'] };
try { cfg = { ...cfg, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') console.error('[channelreact] could not read the file:', e.message); }

function set({ on, emojis }) {
  const list = String(emojis || '').split(/[\s,]+/).filter((x) => x && x.length <= 8).slice(0, 8);
  cfg = { on: on === true, emojis: list.length ? list : cfg.emojis };
  fs.writeFileSync(FILE, JSON.stringify(cfg));
  return cfg;
}
const enabled = (id) => cfg.on && settings.get(id).channelReact;

const jids = new Map(); // channel link -> jid
async function channelJids(sock) {
  const out = [];
  for (const link of follow.list()) {
    try {
      if (!jids.has(link)) jids.set(link, await follow.resolve(sock, link));
      out.push(jids.get(link));
    } catch (e) { console.warn(`[channelreact] could not find ${link}: ${e.message}`); }
  }
  return out;
}

// asks WhatsApp to push new posts to this connection (it expires, so bot.js repeats it)
async function subscribe(sock, id) {
  if (!enabled(id)) return;
  for (const jid of await channelJids(sock)) {
    try { await sock.subscribeNewsletterUpdates(jid); }
    catch (e) { console.warn(`[${id}] channel updates: ${e.message}`); }
  }
}

let sent = 0; // reactions since the server started
const done = new Set(); // session + post, so one post is reacted to once
async function onUpsert(sock, id, messages) {
  for (const m of messages || []) {
    const jid = m?.key?.remoteJid;
    if (!jid?.endsWith('@newsletter') || !enabled(id)) continue;
    const post = String(m.key.server_id || m.key.id || '');
    const age = Date.now() / 1000 - Number(m.messageTimestamp || 0);
    if (!/^\d+$/.test(post) || age > 600) continue; // old posts are left alone
    const key = `${id}:${jid}:${post}`;
    if (done.has(key) || !(await channelJids(sock)).includes(jid)) continue;
    done.add(key);
    if (done.size > 5000) done.delete(done.values().next().value);
    // spread the sessions out so they do not all send in the same second
    setTimeout(() => {
      if (!enabled(id)) return;
      const emoji = cfg.emojis[Math.floor(Math.random() * cfg.emojis.length)];
      const send = () => sock.newsletterReactMessage(jid, post, emoji).then(() => { sent++; });
      send().catch(() => setTimeout(() => { // one more try, then give up
        if (enabled(id)) send().catch((e) => console.warn(`[${id}] channel react: ${e.message}`));
      }, 60000));
    }, 3000 + Math.random() * 27000);
  }
}

module.exports = { get: () => ({ ...cfg, sent }), set, subscribe, onUpsert };

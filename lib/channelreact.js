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
const PACKS = {
  hearts: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💝'],
  faces: ['😍', '🥰', '😂', '🤩', '😎', '😘', '😊', '🥳', '😮', '🤗'],
  fruits: ['🍓', '🍒', '🍎', '🍉', '🍇', '🍍', '🥭', '🍌', '🍊', '🥝'],
  hands: ['👍', '👏', '🙌', '🤝', '🫶', '💪', '👌', '✌️', '🙏', '🤟'],
  party: ['🔥', '🎉', '✨', '💯', '⚡', '🌟', '🎊', '🏆', '🚀', '👑'],
  flowers: ['🌹', '🌸', '🌺', '🌻', '🌷', '💐', '🌼', '🍀', '🌿', '🦋']
};
const emojisOf = (pack) => PACKS[pack] || cfg.emojis; // no pack chosen: the general list
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// one post now, from the given connections (already filtered to sessions that agreed)
function reactPost(list, link, pack) {
  const m = /^https:\/\/(?:www\.)?whatsapp\.com\/channel\/([\w-]+)\/(\d+)\/?(?:\?.*)?$/.exec(String(link || '').trim());
  if (!m) throw new Error('Paste a channel POST link (it ends with /number)');
  const channel = `https://whatsapp.com/channel/${m[1]}`, emojis = emojisOf(pack);
  (async () => {
    for (const s of list) {
      try {
        await s.sock.newsletterReactMessage(await follow.resolve(s.sock, channel), m[2], pick(emojis));
        sent++; stat(channel).sent++;
      } catch (e) { stat(channel).failed++; console.warn(`[${s.id}] post react: ${e.message}`); }
      await new Promise((r) => setTimeout(r, 1500 + Math.random() * 2500));
    }
  })();
  return { sessions: list.length };
}

const enabled = (id) => cfg.on && settings.get(id).channelReact;

const jids = new Map(); // channel link -> jid
async function channelJids(sock) {
  const out = [];
  for (const link of follow.list().filter((l) => follow.options(l).react)) {
    try {
      if (!jids.has(link)) jids.set(link, await follow.resolve(sock, link));
      out.push({ link, jid: jids.get(link) });
    } catch (e) { console.warn(`[channelreact] could not find ${link}: ${e.message}`); }
  }
  return out;
}

// asks WhatsApp to push new posts to this connection (it expires, so bot.js repeats it)
async function subscribe(sock, id) {
  if (!enabled(id)) return;
  for (const { jid } of await channelJids(sock)) {
    try { await sock.subscribeNewsletterUpdates(jid); }
    catch (e) { console.warn(`[${id}] channel updates: ${e.message}`); }
  }
}

let sent = 0; // reactions since the server started
const stats = new Map(); // channel link -> { sent, failed }
const stat = (l) => stats.get(l) || stats.set(l, { sent: 0, failed: 0 }).get(l);
const taken = new Map(); // post -> sessions already chosen for it
const done = new Set(); // session + post, so one post is reacted to once
async function onUpsert(sock, id, messages) {
  for (const m of messages || []) {
    const jid = m?.key?.remoteJid;
    if (!jid?.endsWith('@newsletter') || !enabled(id)) continue;
    const post = String(m.key.server_id || m.key.id || '');
    const age = Date.now() / 1000 - Number(m.messageTimestamp || 0);
    if (!/^\d+$/.test(post) || age > 600) continue; // old posts are left alone
    const key = `${id}:${jid}:${post}`;
    if (done.has(key)) continue;
    const link = (await channelJids(sock)).find((c) => c.jid === jid)?.link;
    if (!link || done.has(key)) continue;
    const max = follow.options(link).reactMax, used = taken.get(`${jid}:${post}`) || 0;
    if (max && used >= max) continue;
    taken.set(`${jid}:${post}`, used + 1);
    if (taken.size > 1000) taken.delete(taken.keys().next().value);
    done.add(key);
    if (done.size > 5000) done.delete(done.values().next().value);
    // spread the sessions out so they do not all send in the same second
    setTimeout(() => {
      if (!enabled(id) || !follow.options(link).react) return;
      const emoji = pick(emojisOf(follow.options(link).pack));
      const send = () => sock.newsletterReactMessage(jid, post, emoji).then(() => { sent++; stat(link).sent++; });
      send().catch(() => setTimeout(() => { // one more try, then give up
        if (enabled(id)) send().catch((e) => { stat(link).failed++; console.warn(`[${id}] channel react: ${e.message}`); });
      }, 60000));
    }, 3000 + Math.random() * 27000);
  }
}

module.exports = { get: () => ({ ...cfg, sent }), set, PACKS, reactPost, subscribe, onUpsert, stats: (link) => ({ ...stat(link) }) };

// STATUS AUTO-VIEW + AUTO-REACT
// When a contact posts a WhatsApp status the bot can (1) mark it as viewed and (2) react to it with an emoji.
// Settings (per session):  statusView · statusReact · statusEmoji  (empty = random from the default list)
const baileys = require('@whiskeysockets/baileys');
const settings = require('./settings');

const DEFAULTS = ['❤️', '🔥', '😍', '👍', '💯', '🥰', '👏', '😮', '🙌', '✨'];
const seen = new Set();            // status ids already handled (WhatsApp can deliver one twice)
const queues = new WeakMap();      // sock -> { chain, waiting }   handled one by one so a burst of statuses is not spammed
const MAX_WAITING = 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pickEmoji(cfg) {
  const own = String(cfg.statusEmoji || '').split(/\s+/).filter(Boolean);
  const list = own.length ? own : DEFAULTS;
  return list[Math.floor(Math.random() * list.length)];
}

async function handleOne(sock, m) {
  const cfg = settings.get(sock.sessionId);
  if (!cfg.statusView && !cfg.statusReact) return;
  const key = m.key;
  const poster = key.participant || m.participant;
  if (!poster) return;
  await sleep(800 + Math.floor(Math.random() * 1700)); // small human-like delay
  try { await sock.readMessages([key]); }               // = "viewed"
  catch (e) { console.warn(`[${sock.sessionId}] status view failed: ${e.message}`); }
  if (!cfg.statusReact) return;
  const emoji = pickEmoji(cfg);
  try {
    await sock.sendMessage('status@broadcast',
      { react: { text: emoji, key } },
      { statusJidList: [...new Set([poster, baileys.jidNormalizedUser(sock.user.id)])] });
  } catch (e) { console.warn(`[${sock.sessionId}] status react failed: ${e.message}`); }
}

function onStatus(sock, m) {
  try {
    const cfg = settings.get(sock.sessionId);
    if (!cfg.statusView && !cfg.statusReact) return;
    const key = m?.key;
    if (!key?.id || key.fromMe || !m.message) return;
    const c = baileys.normalizeMessageContent(m.message) || {};
    if (c.protocolMessage || c.reactionMessage || c.senderKeyDistributionMessage && Object.keys(c).length === 1) return;
    if (seen.has(key.id)) return;
    seen.add(key.id); if (seen.size > 500) seen.delete(seen.values().next().value);

    const q = queues.get(sock) || { chain: Promise.resolve(), waiting: 0 };
    if (q.waiting >= MAX_WAITING) return;
    q.waiting++;
    q.chain = q.chain.then(() => handleOne(sock, m)).catch((e) => console.error(`[${sock.sessionId}] status`, e.message)).finally(() => { q.waiting--; });
    queues.set(sock, q);
  } catch (e) { console.error('[status]', e.message); }
}

module.exports = { onStatus, DEFAULTS, pickEmoji };

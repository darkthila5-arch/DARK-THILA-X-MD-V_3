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

const who = (j) => String(j || '').split('@')[0].split(':')[0];
const lastHint = new Map(); // sock.sessionId -> time of the last "autostatus is OFF" hint

async function handleOne(sock, m) {
  const cfg = settings.get(sock.sessionId);
  if (!cfg.statusView && !cfg.statusReact) return;
  const key = m.key;
  const poster = key.participant || m.participant;
  // WhatsApp often identifies the poster by LID; the reaction has to be addressed to the phone number
  const phone = [key.participantPn, key.participantAlt, poster].find((j) => j && j.endsWith('@s.whatsapp.net'));
  const tag = `[${sock.sessionId}] status of ${who(phone || poster) || '?'}`;
  if (!poster) { console.warn(`${tag}: no sender in the status key – skipped`); return; }
  await sleep(800 + Math.floor(Math.random() * 1700)); // small human-like delay

  // VIEW: send a real "read" receipt for the status (works even if your read receipts are switched off)
  let viewed = false;
  const rk = { remoteJid: 'status@broadcast', id: key.id, participant: poster, fromMe: false };
  try { await sock.readMessages([rk]); viewed = true; }
  catch (e1) {
    try { await sock.sendReceipt('status@broadcast', poster, [key.id], 'read'); viewed = true; }
    catch (e2) { console.warn(`${tag}: view failed – ${e2.message || e1.message}`); }
  }
  if (!cfg.statusReact) { if (viewed) console.log(`${tag}: viewed ✅`); return; }

  // REACT
  const emoji = pickEmoji(cfg);
  const own = [sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => baileys.jidNormalizedUser(j));
  const rkey = { remoteJid: 'status@broadcast', id: key.id, participant: poster, fromMe: false };
  const lists = [[...new Set([phone, poster, ...own].filter(Boolean))], [...new Set([phone || poster, own[0]].filter(Boolean))]];
  let last;
  for (let i = 0; i < lists.length; i++) {
    try {
      await sock.sendMessage('status@broadcast', { react: { text: emoji, key: rkey } }, { statusJidList: lists[i] });
      console.log(`${tag}: ${viewed ? 'viewed ✅ ' : ''}reacted ${emoji}${phone ? '' : ' (no phone number for this contact, it may not arrive)'}`);
      return;
    } catch (e) { last = e; await sleep(1500); }
  }
  console.warn(`${tag}: react failed – ${last?.message}`);
}

function onStatus(sock, m, type) {
  try {
    const cfg = settings.get(sock.sessionId);
    const key = m?.key;
    if (!key?.id || key.fromMe) return;
    console.log(`[${sock.sessionId}] status event from ${who(key.participant || m.participant) || '?'} (${type || '?'}, view ${cfg.statusView ? 'on' : 'off'}, react ${cfg.statusReact ? 'on' : 'off'}, ${m.message ? 'decrypted' : 'NOT decrypted'})`);
    if (!cfg.statusView && !cfg.statusReact) { // tell the owner (in the logs) why nothing happens – at most every 10 min
      if (Date.now() - (lastHint.get(sock.sessionId) || 0) > 600000) {
        lastHint.set(sock.sessionId, Date.now());
        console.log(`[${sock.sessionId}] a status arrived but auto view/react is OFF – send .autostatus on`);
      }
      return;
    }
    if (!m.message) { console.warn(`[${sock.sessionId}] status of ${who(key.participant)} has no content (not decrypted) – skipped`); return; }
    const c = baileys.normalizeMessageContent(m.message) || {};
    if (c.protocolMessage || c.reactionMessage || (c.senderKeyDistributionMessage && Object.keys(c).length === 1)) return;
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

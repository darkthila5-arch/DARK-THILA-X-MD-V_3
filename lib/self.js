// Sends a message to the bot owner's OWN chat ("message yourself").
// WhatsApp accounts have two addresses (phone jid @s.whatsapp.net and LID @lid) and sending to one of them can be refused
// ("bad-request"). So we try several strategies in turn and remember the one that worked:
//   1) phone jid                      4) LID with fresh device/session lookup
//   2) LID                            5) DIRECT  → straight to the phone (device 0), skips the device-list (usync) lookup
//   3) phone jid with fresh lookup
// Strategy 5 is the fix for the "bad-request 500 400" error: that error comes from WhatsApp rejecting the device-list query
// that every normal sendMessage() does first. DIRECT never makes that query.
const { jidNormalizedUser, generateWAMessage } = require('@whiskeysockets/baileys');
const settings = require('./settings');
const worked = new WeakMap(); // sock -> strategy that worked last time
const nm = (j) => String(j || '').split('@')[0].split(':')[0];

// Replies to the owner's own chat work (they use the exact jid WhatsApp delivered the message from) while guessed jids
// (sock.user.id / sock.user.lid) can be refused with "bad-request". So we LEARN the real jid from any incoming message in
// the owner's own chat and try it first. Returns true when a new jid was learned.
function learn(sock, messages) {
  const ownNums = new Set([sock.user?.id, sock.user?.lid, sock.authState?.creds?.me?.id, sock.authState?.creds?.me?.lid].filter(Boolean).map(nm));
  for (const m of messages || []) {
    const k = m?.key; const jid = k?.remoteJid;
    if (!jid || /@g\.us$|@broadcast$|@newsletter$/.test(jid)) continue;
    const ids = [jid, k.remoteJidAlt, k.senderPn].filter(Boolean).map(nm);
    if (!ids.some((n) => ownNums.has(n))) continue;
    if (sock.__selfChat === jid) return false;
    sock.__selfChat = jid;
    console.log(`[${sock.sessionId}] own chat jid learned: ${jid}`);
    return true;
  }
  return false;
}

// where inside Baileys the error came from (e.g. "getUSyncDevices messages-send.js:123") – makes the logs useful
const where = (e) => String(e?.stack || '').split('\n')
  .filter((l) => /baileys/i.test(l) && /^\s*at /.test(l))
  .slice(0, 2)
  .map((l) => l.trim().replace(/^at\s+/, '').replace(/\(.*[\\/]/, '(').replace(/\)$/, ''))
  .join(' < ');

const errText = (e) => [e?.message || 'error', e?.output?.statusCode, e?.data ? JSON.stringify(e.data).slice(0, 120) : '', where(e) ? `@ ${where(e)}` : '']
  .filter(Boolean).join(' ');

function selfJids(sock) {
  return [...new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j)))];
}

const phoneJid = (sock) => selfJids(sock).find((j) => j.endsWith('@s.whatsapp.net'));
const label = (st) => st.direct ? 'DIRECT (phone device)' : `${st.jid.endsWith('@lid') ? 'LID  ' : 'PHONE'}${st.fresh ? ' +fresh' : ''}`;
const same = (a, b) => a.jid === b.jid && !!a.fresh === !!b.fresh && !!a.direct === !!b.direct;

function strategies(sock) {
  const list = [];
  if (sock.__selfChat) list.push({ jid: sock.__selfChat, fresh: false }, { jid: sock.__selfChat, fresh: true });
  for (const fresh of [false, true]) for (const jid of selfJids(sock)) list.push({ jid, fresh });
  const p = phoneJid(sock);
  if (p) list.push({ jid: p, direct: true });
  const w = worked.get(sock);
  return w ? [w, ...list.filter((x) => !same(x, w))] : list;
}

// builds the message ourselves and hands it to ONE device only (the phone) → no usync / device-list query
async function sendDirect(sock, st, content, opts = {}) {
  const { noChannel, ...plain } = content || {};
  const rest = await require('./channel').decorate(sock, st.jid, plain); // this path skips sock.sendMessage, so add the channel look here too
  const userJid = sock.authState?.creds?.me?.id || sock.user?.id;
  const full = await generateWAMessage(st.jid, rest, { logger: sock.logger, userJid, upload: sock.waUploadToServer, ...opts });
  await sock.relayMessage(st.jid, full.message, { messageId: full.key.id, participant: { jid: st.jid, count: 0 } });
  return full;
}

async function sendVia(sock, st, content, opts) {
  if (st.direct) return sendDirect(sock, st, content, opts);
  if (st.fresh) { // forget cached devices and force new encryption sessions
    try { await sock.assertSessions([st.jid], true); } catch {}
    return sock.sendMessage(st.jid, content, { ...opts, useUserDevicesCache: false });
  }
  return sock.sendMessage(st.jid, content, opts);
}

async function sendSelf(sock, content, opts) {
  let last;
  for (const st of strategies(sock)) {
    try { const msg = await sendVia(sock, st, content, opts); worked.set(sock, st); return msg; }
    catch (e) { last = e; }
  }
  throw last || new Error('no own jid');
}

// used by .selftest : tries every strategy on its own and reports what happened
async function diagnose(sock) {
  const out = [];
  let n = 0;
  const all = [];
  if (sock.__selfChat) all.push({ jid: sock.__selfChat, fresh: false });
  for (const fresh of [false, true]) for (const jid of selfJids(sock)) all.push({ jid, fresh });
  const p = phoneJid(sock);
  if (p) all.push({ jid: p, direct: true });
  for (const st of all) {
    const t0 = Date.now();
    try {
      await sendVia(sock, st, { text: `🧪 self-test ${++n} (${label(st).trim()})`, noChannel: true });
      out.push(`✅ ${label(st)} → sent (${Date.now() - t0} ms)`);
    } catch (e) { out.push(`❌ ${label(st)} → ${errText(e)}`); }
  }
  return out;
}

// Where anti-delete / view-once items go ("inbox"):
//   1) the number set in Settings → "Forward to" (if any)
//   2) the bot number's own chat (sendSelf)
//   3) if (2) is refused by WhatsApp: the Main owner number (if set and different from the bot number)
// NOTE: the settings-page password is NOT sent through here – it only ever goes to the bot number's own chat.
const digits = (v) => String(v || '').replace(/\D/g, '');
async function sendInbox(sock, content, opts) {
  const cfg = settings.get(sock.sessionId);
  const own = new Set(selfJids(sock).map(digits));
  const fwd = digits(cfg.forwardTo);
  if (fwd && !own.has(fwd)) return sock.sendMessage(fwd + '@s.whatsapp.net', content, opts);
  try { return await sendSelf(sock, content, opts); }
  catch (e) {
    const main = digits(cfg.mainOwner);
    if (!main || own.has(main)) throw e;
    console.warn(`[${sock.sessionId}] own inbox refused (${errText(e)}) – sending to main owner ${main} instead`);
    return sock.sendMessage(main + '@s.whatsapp.net', content, opts);
  }
}

module.exports = { sendInbox, sendSelf, selfJids, diagnose, errText, learn };

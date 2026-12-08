// Sends a message to the bot owner's OWN chat ("message yourself").
// WhatsApp accounts have two addresses (phone jid @s.whatsapp.net and LID @lid) and sending to one of them can be refused
// ("bad-request"). So we try several strategies in turn and remember the one that worked:
//   phone jid → LID → phone jid with fresh device/session lookup → LID with fresh lookup
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const worked = new WeakMap(); // sock -> { jid, fresh }

const errText = (e) => [e?.message || 'error', e?.output?.statusCode, e?.data ? JSON.stringify(e.data).slice(0, 120) : ''].filter(Boolean).join(' ');

function selfJids(sock) {
  return [...new Set([sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j)))];
}

function strategies(sock) {
  const list = [];
  for (const fresh of [false, true]) for (const jid of selfJids(sock)) list.push({ jid, fresh });
  const w = worked.get(sock);
  return w ? [w, ...list.filter((x) => !(x.jid === w.jid && x.fresh === w.fresh))] : list;
}

async function sendVia(sock, st, content, opts) {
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
  for (const fresh of [false, true]) for (const jid of selfJids(sock)) {
    const label = `${jid.endsWith('@lid') ? 'LID  ' : 'PHONE'}${fresh ? ' +fresh' : '       '}`;
    const t0 = Date.now();
    try {
      await sendVia(sock, { jid, fresh }, { text: `🧪 self-test ${++n} (${label.trim()})`, noChannel: true });
      out.push(`✅ ${label} → sent (${Date.now() - t0} ms)`);
    } catch (e) { out.push(`❌ ${label} → ${errText(e)}`); }
  }
  return out;
}

module.exports = { sendSelf, selfJids, diagnose, errText };

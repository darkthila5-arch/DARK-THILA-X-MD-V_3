// Sends a message to the bot owner's OWN chat ("message yourself").
// WhatsApp accounts now have two addresses (phone jid @s.whatsapp.net and LID @lid). Sending to one of them can be
// refused with "bad-request", so we try the phone jid first and the LID as a fallback, and remember what worked.
const { jidNormalizedUser } = require('@whiskeysockets/baileys');
const worked = new WeakMap(); // sock -> jid that worked last time

function selfJids(sock) {
  const list = [sock.user?.id, sock.user?.lid].filter(Boolean).map((j) => jidNormalizedUser(j));
  const first = worked.get(sock);
  return first && list.includes(first) ? [first, ...list.filter((j) => j !== first)] : list;
}

async function sendSelf(sock, content, opts) {
  let last;
  for (const jid of selfJids(sock)) {
    try { const msg = await sock.sendMessage(jid, content, opts); worked.set(sock, jid); return msg; }
    catch (e) { last = e; }
  }
  throw last || new Error('no own jid');
}

module.exports = { sendSelf, selfJids };

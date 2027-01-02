// "Reply with a number" menus: after .tt / .fb / .ig the bot waits for 1 / 2 / 3.
const { react, emojiFor, track, waiting } = require('./react');
// A choice is accepted when the user replies (quotes) the menu, or – in a private chat – just types the number.
const TTL = 3 * 60 * 1000;
const map = new Map(); // `${session}|${chat}|${sender}` -> { menuId, run, exp, busy }

const keyOf = (sock, jid, sender) => `${sock.sessionId}|${jid}|${sender}`;

function set(sock, jid, sender, data) {
  map.set(keyOf(sock, jid, sender), { ...data, ...waiting(), exp: Date.now() + TTL });
}

async function tryHandle({ sock, jid, isGroup, senderKey, text, quotedId, reply, key }) {
  const k = keyOf(sock, jid, senderKey);
  const p = map.get(k);
  if (!p) return false;
  if (p.exp < Date.now()) { map.delete(k); return false; }
  if (quotedId ? quotedId !== p.menuId && quotedId !== p.buttonId : isGroup) return false; // in groups the number must be a reply to the menu
  if (p.busy) { await reply('⏳ Still working on your previous choice, please wait…'); return true; }
  p.busy = true;
  // react on the number they sent, and again on the command itself (it was showing 👇)
  const cmd = p.cmd || { name: 'download', category: 'Download' };
  const targets = [key, p.key].filter(Boolean);
  for (const k of targets) react(sock, jid, k, emojiFor(cmd));
  let end = '❌';
  try {
    end = await track(sock, jid, key, cmd, () => p.run(Number(text.trim())));
    p.exp = Date.now() + TTL; // allow another choice (e.g. video, then audio)
  } finally {
    p.busy = false;
    if (p.key) react(sock, jid, p.key, end);
  }
  return true;
}

setInterval(() => { const n = Date.now(); for (const [k, v] of map) if (v.exp < n) map.delete(k); }, 60000).unref();

module.exports = { set, tryHandle };

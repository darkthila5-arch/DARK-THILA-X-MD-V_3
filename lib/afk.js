// AFK: while the linked number is away, the bot answers private messages, mentions and replies
const { num, getText } = require('./helpers');
const away = new Map();   // sessionId -> { since, reason }
const told = new Map();   // sessionId|chat -> last notice time (one notice per chat per minute)

const ago = (ms) => {
  const m = Math.floor(ms / 60000);
  return m < 1 ? 'a moment' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

function set(id, reason) {
  away.set(id, { since: Date.now(), reason });
  for (const k of told.keys()) if (k.startsWith(id + '|')) told.delete(k);
}

async function check(sock, m, prefix) {
  const a = away.get(sock.sessionId);
  if (!a) return;
  const jid = m.key.remoteJid;
  const c = m.message || {};
  if (c.reactionMessage || c.protocolMessage || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) return;

  if (m.key.fromMe) { // the owner typed something: welcome back (the .afk command itself does not count)
    if (getText(m).trim().toLowerCase().startsWith(prefix + 'afk')) return;
    away.delete(sock.sessionId);
    return sock.sendMessage(jid, { text: `👋 Welcome back! You were AFK for ${ago(Date.now() - a.since)}.` });
  }

  if (jid.endsWith('@g.us')) { // groups: only when the owner is mentioned or replied to
    const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo;
    const me = [num(sock.user.id), num(sock.user.lid)].filter(Boolean);
    if (![...(ci?.mentionedJid || []), ci?.participant].filter(Boolean).some((j) => me.includes(num(j)))) return;
  }

  const key = sock.sessionId + '|' + jid;
  if (Date.now() - (told.get(key) || 0) < 60000) return;
  told.set(key, Date.now());
  await sock.sendMessage(jid, { text: `💤 *I'm AFK right now*\n\n📝 Reason: ${a.reason}\n⏱ Away for: ${ago(Date.now() - a.since)}` }, { quoted: m });
}

module.exports = { set, check };

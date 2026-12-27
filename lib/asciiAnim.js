// sends one message and edits it step by step (used by commands/utility)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = new Set(); // one animation per chat

async function play({ sock, jid, m }, frames) {
  if (running.has(jid)) return;
  running.add(jid);
  try {
    // noLabel: no "Forwarded" mark on the animation; the status card stays unless the channel label is switched off
    const plain = { noStyle: true, noLabel: true };
    const s = require('./settings').get(sock.sessionId);
    const quoted = s.channelLabel === false ? m : require('./catalog').quoteFor(sock, s);
    const sent = await sock.sendMessage(jid, { text: '⏳', ...plain }, { quoted });
    for (const text of frames) {
      await sleep(1200); // slower edits are safer against WhatsApp limits
      await sock.sendMessage(jid, { text, edit: sent.key, ...plain });
    }
  } finally { running.delete(jid); }
}

// the art appears from top to bottom
function reveal(art, steps = 6) {
  const lines = art.replace(/^\n+|\n+$/g, '').split('\n');
  const n = Math.min(steps, lines.length);
  return Array.from({ length: n }, (_, i) => lines.slice(0, Math.ceil((lines.length * (i + 1)) / n)).join('\n'));
}

const command = (name, desc, art) => ({ name, desc, run: (ctx) => play(ctx, reveal(art)) });

module.exports = { play, reveal, command };

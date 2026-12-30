// .inspect (reply to a message): sends that message's structure as a file, to see how it was built
const baileys = require('@whiskeysockets/baileys');

// pictures, keys and other long binary fields are not useful here
const tidy = (key, v) => {
  if (/thumbnail|mediaKey|sha256|directPath|^url$|messageSecret/i.test(key)) return '…';
  if (v?.type === 'Buffer' || v instanceof Uint8Array) return '…';
  if (key === 'data' && typeof v === 'string' && v.length > 40) { // rich messages keep their layout as base64 JSON
    try { return JSON.parse(Buffer.from(v, 'base64').toString('utf8')); } catch {}
  }
  return v;
};

module.exports = {
  name: 'inspect',
  desc: 'Show how a replied message is built',
  owner: true,
  async run({ sock, m, jid, reply, prefix }) {
    if (sock.sessionId !== 'main') return reply('⚠️ Admin bot only.');
    const msg = baileys.normalizeMessageContent(m.message) || {};
    const quoted = Object.values(msg).find((v) => v?.contextInfo)?.contextInfo?.quotedMessage;
    if (!quoted) return reply(`Reply to a message with ${prefix}inspect`);
    const plain = baileys.proto.Message.toObject(baileys.proto.Message.fromObject(quoted), { longs: String, bytes: String });
    await sock.sendMessage(jid, { document: Buffer.from(JSON.stringify(plain, tidy, 2)), fileName: 'message.json', mimetype: 'application/json' }, { quoted: m });
  }
};

const arts = require('../../lib/arts');

module.exports = {
  name: 'addart',
  desc: 'Reply to a text art with .addart name',
  owner: true,
  async run({ sock, m, args, reply, prefix }) {
    const msg = m.message?.ephemeralMessage?.message || m.message;
    const q = msg?.extendedTextMessage?.contextInfo?.quotedMessage;
    const inner = q?.ephemeralMessage?.message || q;
    const art = inner?.conversation || inner?.extendedTextMessage?.text;
    const name = (args[0] || '').toLowerCase();
    if (!art || !name) return reply(`Send the art first, then reply to it with ${prefix}addart name`);
    arts.set(sock.sessionId, name, art);
    await reply(`✅ Saved. Use ${prefix}art ${name}`);
  }
};

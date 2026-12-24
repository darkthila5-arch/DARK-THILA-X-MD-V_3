const catalog = require('../../lib/catalog');

module.exports = {
  name: 'ping',
  aliases: ['speed'],
  desc: 'Check bot speed',
  async run({ sock, jid, m, s, reply }) {
    const ms = Math.abs(Date.now() - (Number(m.messageTimestamp) * 1000 || Date.now()));
    const text = `🏓 *Pong!*  \`${ms} ms\``;
    const product = catalog.productFor(sock, s, 'aliveImage');
    if (product) {
      try { return await sock.sendMessage(jid, { ...product, body: text, footer: s.footer, noStyle: true }, { quoted: catalog.quoteFor(sock, s) }); }
      catch (e) { console.warn('[ping] catalog card failed:', e.message); }
    }
    await reply(text);
  }
};

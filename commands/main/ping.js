const catalog = require('../../lib/catalog');

module.exports = {
  name: 'ping',
  aliases: ['speed'],
  desc: 'Check bot speed',
  async run({ sock, jid, m, s, reply, prefix }) {
    const ms = Math.abs(Date.now() - (Number(m.messageTimestamp) * 1000 || Date.now()));
    const text = `🏓 *Pong!*  \`${ms} ms\``;
    const product = catalog.productFor(sock, s, 'aliveImage');
    // same buttons as .alive: one message with the catalog card (if on) and Menu / Alive
    if (s.buttons) {
      const rows = [
        { title: '📜 Menu', short: '📜 Menu', rowId: `${prefix}menu` },
        { title: '💚 Alive', short: '💚 Alive', rowId: `${prefix}alive` }
      ];
      const image = require('../../lib/settings').imageFor(s, 'aliveImage');
      for (const style of s.menuStyle === 'select' ? ['list', 'quick'] : ['quick', 'list']) {
        try {
          return await require('../../lib/buttons').sendMenuCard(sock, jid, { text, footer: s.footer, rows, image, style, product, buttonText: 'Open', section: 'Options' },
            product ? catalog.quoteFor(sock, s) : m);
        } catch (e) { console.warn(`[ping] ${style} buttons failed:`, e.message); }
      }
    }
    if (product) {
      try { return await sock.sendMessage(jid, { ...product, body: text, footer: s.footer, noStyle: true }, { quoted: catalog.quoteFor(sock, s) }); }
      catch (e) { console.warn('[ping] catalog card failed:', e.message); }
    }
    await reply(text);
  }
};

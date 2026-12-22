// Game card: a button that opens the game page on top of WhatsApp (in-app browser on most phones)
const urls = require('./url');
const buttons = require('./buttons');

const command = (name, g, title) => ({
  name, desc: `Play ${title}`,
  async run({ sock, jid, m, s, reply }) {
    const url = `${urls.base()}/game?g=${g}`;
    const text = `*${title}*\n\nTap the button to play 👇`;
    try {
      await buttons.sendMenuCard(sock, jid, { text, footer: s.footer, rows: [{ url, short: '🎮 Play now' }], style: 'quick' }, m);
    } catch (e) {
      console.warn(`[${name}] button failed:`, e.message);
      await reply(`*${title}*\n\n👉 ${url}`);
    }
  }
});

module.exports = { command };

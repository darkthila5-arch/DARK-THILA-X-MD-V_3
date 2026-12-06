const { num } = require('../../lib/helpers');

const vcard = (name, n) =>
  `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL;type=CELL;waid=${n}:+${n}\nEND:VCARD`;

module.exports = {
  name: 'owner',
  aliases: ['creator', 'dev'],
  desc: 'Get the owner contact',
  async run({ sock, jid, m, s, reply }) {
    const main = String(s.mainOwner || '').replace(/\D/g, '');
    const session = num(sock.user.id);
    const contacts = [];

    if (main) contacts.push({ vcard: vcard(`${s.ownerName} (Main Owner)`, main) });
    if (session && session !== main) contacts.push({ vcard: vcard(`${s.botName} (Session Owner)`, session) });

    if (!contacts.length) return reply('⚠️ Owner not set.');
    await sock.sendMessage(jid, { contacts: { displayName: s.ownerName, contacts } }, { quoted: m });
    await reply(`👑 *Main Owner:* ${main ? '+' + main : 'not set'}\n🔗 *Session Owner:* +${session}\n\n${s.footer}`);
  }
};

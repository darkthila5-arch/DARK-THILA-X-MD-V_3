const { num, sendCard } = require('../../lib/helpers');
module.exports = {
  name: 'about', aliases: ['info', 'botinfo'], desc: 'About this bot',
  async run({ sock, jid, m, s, prefix, commands }) {
    const main = String(s.mainOwner || '').replace(/\D/g, '');
    await sendCard(sock, jid, m,
      `╭───〔 ✦ *${s.botName}* ✦ 〕───╮\n` +
      `│ 🤖 WhatsApp multi-device bot\n` +
      `│ 👑 Owner   : ${s.ownerName}${main ? ' (+' + main + ')' : ''}\n` +
      `│ 🔗 Number  : +${num(sock.user.id)}\n` +
      `│ ⚡ Prefix  : ${prefix}\n` +
      `│ 📦 Commands: ${commands.length}\n` +
      `│ 🧩 Library : Baileys\n` +
      `│ 🟩 Node    : ${process.version}\n` +
      `╰──────────────────╯\n\n` +
      `Type *${prefix}menu* to see all commands\n\n${s.footer}`);
  }
};

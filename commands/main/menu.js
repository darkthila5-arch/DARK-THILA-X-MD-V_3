const { fmtUptime, sendCard } = require('../../lib/helpers');
const ICON = { Main: '🏠', Group: '👥', Download: '⬇️', Owner: '👑' };

module.exports = {
  name: 'menu',
  aliases: ['help', 'cmds'],
  desc: 'Show all commands',
  async run({ sock, jid, m, s, prefix, commands }) {
    const cats = {};
    for (const c of commands) (cats[c.category] = cats[c.category] || []).push(c);

    let t =
      `╭───〔 ✦ *${s.botName}* ✦ 〕───╮\n` +
      `│ 👑 Owner    : ${s.ownerName}\n` +
      `│ ⚡ Prefix   : ${prefix}\n` +
      `│ ⏱ Uptime   : ${fmtUptime(process.uptime())}\n` +
      `│ 📦 Commands : ${commands.length}\n` +
      `╰──────────────────╯\n`;

    for (const [cat, list] of Object.entries(cats)) {
      t += `\n┏━━ ${ICON[cat] || '📁'} *${cat.toUpperCase()}* ━━\n`;
      for (const c of list) t += `┃ ➤ ${prefix}${c.name}${c.owner ? ' 🔒' : ''} — ${c.desc}\n`;
      t += `┗━━━━━━━━━━━━━━\n`;
    }
    t += `\n${s.footer}`;
    await sendCard(sock, jid, m, t);
  }
};

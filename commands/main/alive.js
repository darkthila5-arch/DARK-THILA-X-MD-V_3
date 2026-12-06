const { fmtUptime, sendCard } = require('../../lib/helpers');
module.exports = {
  name: 'alive',
  desc: 'Check if the bot is online',
  async run({ sock, jid, m, s, prefix, commands }) {
    await sendCard(sock, jid, m,
      `╭───〔 ✦ *${s.botName}* ✦ 〕───╮\n` +
      `│ ✅ Bot is alive & running\n` +
      `│ ⏱ Uptime   : ${fmtUptime(process.uptime())}\n` +
      `│ ⚡ Prefix   : ${prefix}\n` +
      `│ 📦 Commands : ${commands.length}\n` +
      `╰──────────────────╯\n\n` +
      `Type *${prefix}menu* to see all commands\n\n${s.footer}`);
  }
};

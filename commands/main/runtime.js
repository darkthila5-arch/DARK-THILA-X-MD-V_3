const { fmtUptime, sendCard } = require('../../lib/helpers');
module.exports = {
  name: 'runtime', aliases: ['uptime'], desc: 'How long the bot has been running',
  async run({ sock, jid, m, s }) {
    const up = process.uptime();
    const since = new Date(Date.now() - up * 1000).toLocaleString('en-GB', { timeZone: 'Asia/Colombo', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
    await sendCard(sock, jid, m,
      `╭───〔 ⏱ *RUNTIME* 〕───╮\n` +
      `│ 🟢 Running : ${fmtUptime(up)}\n` +
      `│ 🕐 Since   : ${since}\n` +
      `╰──────────────────╯\n\n${s.footer}`);
  }
};

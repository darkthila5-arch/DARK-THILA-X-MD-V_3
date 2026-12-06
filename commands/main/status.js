const os = require('os');
const { fmtUptime, sendCard } = require('../../lib/helpers');
const mb = (b) => (b / 1048576).toFixed(0) + ' MB';
module.exports = {
  name: 'status', aliases: ['botstatus', 'stats'], desc: 'Bot & server status',
  async run({ sock, jid, m, s }) {
    let sessions = '-';
    try { const l = require('../../lib/bot').list(); sessions = `${l.filter((x) => x.status === 'connected').length}/${l.length} online`; } catch {}
    const ms = Math.abs(Date.now() - (Number(m.messageTimestamp) * 1000 || Date.now()));
    const mem = process.memoryUsage();
    await sendCard(sock, jid, m,
      `╭───〔 📊 *STATUS* 〕───╮\n` +
      `│ ✅ Bot      : Online\n` +
      `│ 🏓 Ping     : ${ms} ms\n` +
      `│ ⏱ Uptime   : ${fmtUptime(process.uptime())}\n` +
      `│ 👥 Sessions : ${sessions}\n` +
      `│ 💾 Memory   : ${mb(mem.rss)} used\n` +
      `│ 🖥 Server   : ${os.platform()} · ${os.cpus().length} CPU\n` +
      `│ 🟩 Node     : ${process.version}\n` +
      `╰──────────────────╯\n\n${s.footer}`);
  }
};

// .warns [@user]  -> warnings of a member (or everyone who has some)
const { targets, num } = require('../../lib/helpers');
const groupcfg = require('../../lib/groupcfg');
module.exports = {
  name: 'warns', aliases: ['warnings'], desc: 'Show warnings', usage: '.warns [@user]',
  group: true,
  async run({ sock, jid, m, args, reply }) {
    const cfg = groupcfg.get(sock.sessionId, jid);
    const t = targets(m, args);
    if (t.length) { const n = cfg.warns[num(t[0])] || 0; return sock.sendMessage(jid, { text: `⚠️ @${num(t[0])}: ${n}/${cfg.warnLimit} warnings`, mentions: [t[0]] }, { quoted: m }); }
    const list = Object.entries(cfg.warns).filter(([, c]) => c > 0);
    if (!list.length) return reply('✅ Nobody has warnings in this group.');
    return sock.sendMessage(jid, { text: '⚠️ *Warnings*\n' + list.map(([n, c]) => `• @${n}: ${c}/${cfg.warnLimit}`).join('\n'), mentions: list.map(([n]) => n + '@s.whatsapp.net') }, { quoted: m });
  }
};

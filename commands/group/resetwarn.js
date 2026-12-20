const { targets, num } = require('../../lib/helpers');
const groupcfg = require('../../lib/groupcfg');
module.exports = {
  name: 'resetwarn', aliases: ['unwarn'], desc: 'Clear the warnings of a member', usage: '.resetwarn @user',
  group: true, admin: true,
  async run({ sock, jid, m, args, reply }) {
    const t = targets(m, args);
    if (!t.length) return reply('Tag or reply to a user.');
    groupcfg.clearWarn(sock.sessionId, jid, num(t[0]));
    return sock.sendMessage(jid, { text: `✅ Warnings of @${num(t[0])} cleared.`, mentions: [t[0]] }, { quoted: m });
  }
};

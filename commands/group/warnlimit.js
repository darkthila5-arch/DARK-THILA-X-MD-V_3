const groupcfg = require('../../lib/groupcfg');
module.exports = {
  name: 'warnlimit', desc: 'How many warnings before a member is removed', usage: '.warnlimit <2-10>',
  group: true, admin: true,
  async run({ sock, jid, args, reply, prefix }) {
    const n = parseInt(args[0], 10);
    if (!n) return reply(`⚠️ Warn limit now: ${groupcfg.get(sock.sessionId, jid).warnLimit}\nChange it: ${prefix}warnlimit <2-10>`);
    if (n < 2 || n > 10) return reply('⚠️ Choose a number from 2 to 10.');
    groupcfg.set(sock.sessionId, jid, { warnLimit: n });
    return reply(`✅ Members are removed after ${n} warnings.`);
  }
};

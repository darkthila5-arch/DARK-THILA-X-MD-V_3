const { targets } = require('../../lib/helpers');
module.exports = {
  name: 'unblock', desc: 'Unblock a user', owner: true,
  async run({ sock, jid, m, args, isGroup, reply }) {
    const t = targets(m, args);
    const list = t.length ? t : !isGroup ? [jid] : [];
    if (!list.length) return reply('Tag, reply or give a number.');
    for (const u of list) await sock.updateBlockStatus(u, 'unblock');
    reply('✅ Unblocked.');
  }
};

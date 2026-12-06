const { targets } = require('../../lib/helpers');
module.exports = {
  name: 'block', desc: 'Block a user (@tag / reply / in private chat)', owner: true,
  async run({ sock, jid, m, args, isGroup, reply }) {
    const t = targets(m, args);
    const list = t.length ? t : !isGroup ? [jid] : [];
    if (!list.length) return reply('Tag or reply to a user.');
    for (const u of list) await sock.updateBlockStatus(u, 'block');
    reply('🚫 Blocked.');
  }
};

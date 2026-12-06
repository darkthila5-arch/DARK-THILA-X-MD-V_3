const { targets } = require('../../lib/helpers');
module.exports = {
  name: 'add', desc: 'Add a member by number',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, m, args, reply, prefix }) {
    const t = targets(m, args);
    if (!t.length) return reply(`Usage: ${prefix}add 94771234567`);
    await sock.groupParticipantsUpdate(jid, t, 'add');
    reply('✅ Add request sent.');
  }
};

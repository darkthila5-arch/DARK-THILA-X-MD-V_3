const { targets } = require('../../lib/helpers');
module.exports = {
  name: 'demote', desc: 'Remove admin rights',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, m, args, reply }) {
    const t = targets(m, args);
    if (!t.length) return reply('Tag or reply to a user.');
    await sock.groupParticipantsUpdate(jid, t, 'demote');
    reply('✅ Demoted.');
  }
};

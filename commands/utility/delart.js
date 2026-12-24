const arts = require('../../lib/arts');

module.exports = {
  name: 'delart',
  desc: 'Delete a saved art (.delart name)',
  owner: true,
  async run({ sock, args, reply }) {
    const ok = arts.del(sock.sessionId, (args[0] || '').toLowerCase());
    await reply(ok ? '✅ Deleted.' : 'No art with that name.');
  }
};

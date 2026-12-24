const arts = require('../../lib/arts');
const { play, reveal } = require('../../lib/asciiAnim');

module.exports = {
  name: 'art',
  desc: 'Show a saved text art (.art name)',
  async run(ctx) {
    const { sock, args, reply, prefix } = ctx;
    const art = arts.get(sock.sessionId, (args[0] || '').toLowerCase());
    if (art) return play(ctx, reveal(art, 4));
    const list = arts.names(sock.sessionId).map((n) => `• ${prefix}art ${n}`).join('\n');
    await reply(list || `No art saved yet. Reply to an art with ${prefix}addart name`);
  }
};

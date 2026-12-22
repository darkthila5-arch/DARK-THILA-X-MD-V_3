const a = require('../../lib/automod');
module.exports = {
  name: 'badword', desc: 'Bad word filter', usage: '.badword add <word> / del <word> / list', group: true, admin: true,
  async run({ sock, jid, args, reply, prefix }) {
    const g = a.group(sock.sessionId, jid), op = args[0], w = args.slice(1).join(' ').toLowerCase();
    if (op === 'add' && w) { if (!g.words.includes(w)) g.words.push(w); }
    else if (op === 'del' && w) g.words = g.words.filter((x) => x !== w);
    else if (op !== 'list') return reply(`Usage: ${prefix}badword add <word> / del <word> / list`);
    a.save(sock.sessionId); return reply(`Blocked words: ${g.words.join(', ') || 'none'}\n(The bot must be admin)`);
  }
};

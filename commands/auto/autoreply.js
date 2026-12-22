const a = require('../../lib/automod');
module.exports = {
  name: 'autoreply', desc: 'Automatic replies', usage: '.autoreply add hi | Hello! / del hi / list', owner: true,
  async run({ sock, text, reply, prefix }) {
    const sid = sock.sessionId, d = a.load(sid), [op, ...rest] = text.split(' '), v = rest.join(' ');
    if (op === 'list') return reply(Object.entries(d.replies).map(([k, r]) => `• ${k} → ${r}`).join('\n') || 'No auto replies yet.');
    if (op === 'del') { delete d.replies[v.trim().toLowerCase()]; a.save(sid); return reply('✅ Removed.'); }
    const [k, ...r] = v.split('|'), word = k.trim().toLowerCase(), ans = r.join('|').trim();
    if (op !== 'add' || !word || !ans || word === '__proto__') return reply(`Usage: ${prefix}autoreply add hi | Hello!\n${prefix}autoreply del hi\n${prefix}autoreply list`);
    d.replies[word] = ans; a.save(sid); return reply('✅ Saved.');
  }
};

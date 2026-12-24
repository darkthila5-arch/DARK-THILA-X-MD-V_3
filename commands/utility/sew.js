const persona = require('../../lib/persona');

module.exports = {
  name: 'sew',
  desc: 'AI friend Sew in this group (.sew on | off | forget)',
  group: true,
  admin: true,
  async run({ sock, jid, args, reply, prefix }) {
    if (sock.sessionId !== 'main') return reply('⚠️ Sew works only on the main bot.');
    const a = (args[0] || '').toLowerCase();
    if (a === 'on') {
      persona.setGroup(jid, true);
      return reply(`හායි 👋 මම Sew, AI කෙනෙක්. "sew" කියලා කතා කරන්න.\nමේ group එකේ මෑත messages සහ ඔයාලා කියන පොඩි විස්තර මම මතක තියාගන්නවා (Google AI හරහා). මකන්න ${prefix}sew forget, නවත්වන්න ${prefix}sew off.`);
    }
    if (a === 'off') { persona.setGroup(jid, false); return reply('Sew off 👋'); }
    if (a === 'forget') { persona.forget(jid); return reply('✅ Memory cleared for this group.'); }
    await reply(`${prefix}sew on | off | forget`);
  }
};

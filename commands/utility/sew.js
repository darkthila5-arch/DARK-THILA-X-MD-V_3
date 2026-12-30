const persona = require('../../lib/persona');

module.exports = {
  name: 'sew',
  desc: 'AI friend Sew in this group (.sew on | off | forget)',
  group: true,
  admin: true,
  async run({ sock, jid, args, reply, prefix }) {
    const sid = sock.sessionId;
    if (!persona.enabled(sid)) return reply('⭐ Sew is a premium feature. Get a plan, then switch it on in your Settings page.');
    const a = (args[0] || '').toLowerCase();
    if (a === 'on') {
      persona.setGroup(sid, jid, true);
      return reply(`හායි 👋 මම ${persona.nameOf(sid)}, AI කෙනෙක්. "sew" කියලා කතා කරන්න.\nමේ group එකේ මෑත messages සහ ඔයාලා කියන පොඩි විස්තර මම මතක තියාගන්නවා (Google AI හරහා). මකන්න ${prefix}sew forget, නවත්වන්න ${prefix}sew off.`);
    }
    if (a === 'off') { persona.setGroup(sid, jid, false); return reply('Sew off 👋'); }
    if (a === 'forget') { persona.forget(sid, jid); return reply('✅ Memory cleared for this group.'); }
    await reply(`${prefix}sew on | off | forget`);
  }
};

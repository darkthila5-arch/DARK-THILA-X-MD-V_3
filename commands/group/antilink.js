// .antilink off | delete | warn | kick  [all]
const groupcfg = require('../../lib/groupcfg');
const MODES = { delete: 'deletes the message', warn: 'deletes + warns (kick at the warn limit)', kick: 'deletes + removes the member' };
module.exports = {
  name: 'antilink', desc: 'Block links in this group', usage: '.antilink off | .antilink delete | .antilink warn | .antilink kick | add "all" to block every link',
  group: true, admin: true,
  async run({ sock, jid, args, reply, prefix, isBotAdmin }) {
    const sid = sock.sessionId;
    const mode = (args[0] || '').toLowerCase();
    const all = args.map((a) => a.toLowerCase()).includes('all');
    if (mode === 'off') { groupcfg.set(sid, jid, { antilink: 'off' }); return reply('✅ Anti-link is OFF.'); }
    if (MODES[mode]) {
      groupcfg.set(sid, jid, { antilink: mode, antilinkAll: all });
      return reply(`✅ Anti-link is ON: *${mode}* (${MODES[mode]}).\nBlocks: ${all ? 'every link' : 'WhatsApp group invite links'}.\nAdmins and the owner are never blocked.` + (isBotAdmin ? '' : '\n\n⚠️ Make me an admin, otherwise I cannot delete messages.'));
    }
    const c = groupcfg.get(sid, jid);
    return reply([`🔗 *Anti-link*: ${c.antilink === 'off' ? '❌ OFF' : `✅ ${c.antilink}${c.antilinkAll ? ' (all links)' : ' (group invite links)'}`}`, `⚠️ Warn limit: ${c.warnLimit}`, '',
      `${prefix}antilink off`, `${prefix}antilink delete`, `${prefix}antilink warn`, `${prefix}antilink kick`, `Add *all* to block every link, e.g. ${prefix}antilink warn all`].join('\n'));
  }
};

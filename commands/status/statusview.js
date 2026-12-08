const settings = require('../../lib/settings');

module.exports = {
  name: 'statusview', aliases: ['autoview', 'sview'], owner: true,
  desc: 'Auto view statuses on/off',
  usage: '.statusview on | off',
  async run({ sock, text, reply, prefix }) {
    const id = sock.sessionId;
    const a = (text || '').trim().toLowerCase();
    if (/^(on|enable)$/.test(a)) { settings.set(id, { statusView: true }); return reply('✅ Status auto-view *ON*'); }
    if (/^(off|disable)$/.test(a)) { settings.set(id, { statusView: false }); return reply('❌ Status auto-view *OFF*'); }
    return reply(`📸 Status auto-view: ${settings.get(id).statusView ? '✅ ON' : '❌ OFF'}\n\nUsage: ${prefix}statusview on | off`);
  }
};

const settings = require('../../lib/settings');

module.exports = {
  name: 'statusreact', aliases: ['autoreact', 'sreact'], owner: true,
  desc: 'Auto react to statuses on/off',
  usage: '.statusreact on | off',
  async run({ sock, text, reply, prefix }) {
    const id = sock.sessionId;
    const a = (text || '').trim().toLowerCase();
    if (/^(on|enable)$/.test(a)) { settings.set(id, { statusReact: true }); return reply('✅ Status auto-react *ON*'); }
    if (/^(off|disable)$/.test(a)) { settings.set(id, { statusReact: false }); return reply('❌ Status auto-react *OFF*'); }
    return reply(`📸 Status auto-react: ${settings.get(id).statusReact ? '✅ ON' : '❌ OFF'}\n\nUsage: ${prefix}statusreact on | off`);
  }
};

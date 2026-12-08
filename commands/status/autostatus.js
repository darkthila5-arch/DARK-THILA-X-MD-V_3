const settings = require('../../lib/settings');
const { DEFAULTS } = require('../../lib/status');

// one switch for both: view + react
module.exports = {
  name: 'autostatus', aliases: ['astatus'], owner: true,
  desc: 'Auto view + react to statuses (on / off / status)',
  usage: '.autostatus on | off | status',
  async run({ sock, text, reply, prefix }) {
    const id = sock.sessionId;
    const a = (text || '').trim().toLowerCase();
    if (/^(on|enable)$/.test(a)) {
      settings.set(id, { statusView: true, statusReact: true });
      const e = settings.get(id).statusEmoji;
      return reply(`✅ Auto status *ON*\n_Every new status is viewed and reacted to with ${e || 'a random emoji'}._\nChange the emoji: ${prefix}statusemoji 🔥`);
    }
    if (/^(off|disable)$/.test(a)) { settings.set(id, { statusView: false, statusReact: false }); return reply('❌ Auto status *OFF* (view + react).'); }
    const c = settings.get(id);
    return reply(
      `📸 *Auto status*\n• View : ${c.statusView ? '✅ ON' : '❌ OFF'}\n• React: ${c.statusReact ? '✅ ON' : '❌ OFF'}\n` +
      `• Emoji: ${c.statusEmoji || 'random (' + DEFAULTS.join(' ') + ')'}\n\n` +
      `${prefix}autostatus on | off\n${prefix}statusview on | off\n${prefix}statusreact on | off\n${prefix}statusemoji <emoji> | random`
    );
  }
};

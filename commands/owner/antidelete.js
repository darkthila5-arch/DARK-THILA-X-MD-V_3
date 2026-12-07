const settings = require('../../lib/settings');

module.exports = {
  name: 'antidelete', aliases: ['antidel'], owner: true,
  desc: 'Recover deleted messages (on / off / inbox / chat)',
  usage: '.antidelete on | off | inbox | chat | status',
  async run({ sock, text, reply, prefix, s }) {
    const a = (text || '').trim().toLowerCase();
    const id = sock.sessionId;
    const state = () =>
      `🛡️ *Anti-delete*\n` +
      `• Status : ${settings.get(id).antidelete ? '✅ ON' : '❌ OFF'}\n` +
      `• Send to: ${settings.get(id).antideleteDest === 'chat' ? '💬 the same chat' : '📥 your inbox (bot number\'s own chat)'}`;

    if (a === 'on' || a === 'enable') {
      settings.set(id, { antidelete: true });
      return reply('✅ Anti-delete *ON*.\n_Messages deleted from now on will be sent to ' +
        (settings.get(id).antideleteDest === 'chat' ? 'the same chat' : 'your inbox') + '._');
    }
    if (a === 'off' || a === 'disable') { settings.set(id, { antidelete: false }); return reply('❌ Anti-delete *OFF*.'); }
    if (a === 'inbox') { settings.set(id, { antideleteDest: 'inbox' }); return reply('📥 Deleted messages will be sent to your *inbox*.'); }
    if (a === 'chat') { settings.set(id, { antideleteDest: 'chat' }); return reply('💬 Deleted messages will be sent back in the *same chat*.'); }
    if (a === 'status' || !a) return reply(`${state()}\n\nUsage: ${prefix}antidelete on | off | inbox | chat`);
    return reply(`Usage: ${prefix}antidelete on | off | inbox | chat | status`);
  }
};

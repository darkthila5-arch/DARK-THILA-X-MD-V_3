const settings = require('../../lib/settings');

module.exports = {
  name: 'alwaysonline', aliases: ['online'], owner: true,
  desc: 'Show the bot as always online (on / off)',
  usage: '.alwaysonline on | off | status',
  async run({ sock, text, reply, prefix }) {
    const a = (text || '').trim().toLowerCase();
    const id = sock.sessionId;
    if (a === 'on' || a === 'off') {
      settings.set(id, { alwaysOnline: a === 'on' });
      return reply(a === 'on'
        ? '🟢 Always online *ON*.\n_Your phone may not get notifications while this is on._'
        : '⚪ Always online *OFF*.');
    }
    const state = settings.get(id).alwaysOnline ? '🟢 ON' : '⚪ OFF';
    return reply(`Always online: ${state}\n\nUsage: ${prefix}alwaysonline on | off`);
  }
};

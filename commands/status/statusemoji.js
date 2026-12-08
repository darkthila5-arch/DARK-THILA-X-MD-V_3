const settings = require('../../lib/settings');
const { DEFAULTS } = require('../../lib/status');

module.exports = {
  name: 'statusemoji', aliases: ['semoji'], owner: true,
  desc: 'Emoji used to react to statuses',
  usage: '.statusemoji <emoji> [more emojis] | random',
  async run({ sock, text, reply, prefix }) {
    const id = sock.sessionId;
    const a = (text || '').trim();
    if (!a) return reply(`📸 Status emoji: ${settings.get(id).statusEmoji || 'random (' + DEFAULTS.join(' ') + ')'}\n\nSet: ${prefix}statusemoji 🔥\nSeveral (random pick): ${prefix}statusemoji ❤️ 😍 🔥\nBack to default: ${prefix}statusemoji random`);
    if (/^(random|default|reset)$/i.test(a)) { settings.set(id, { statusEmoji: '' }); return reply('✅ Status emoji: *random* (default list).'); }
    const out = settings.set(id, { statusEmoji: a }).statusEmoji;
    if (!out) return reply('⚠️ Send an emoji, e.g. ' + prefix + 'statusemoji 🔥');
    return reply(`✅ Status emoji: ${out}${out.includes(' ') ? '\n_(one is picked at random each time)_' : ''}`);
  }
};

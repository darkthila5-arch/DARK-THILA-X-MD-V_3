const urls = require('../../lib/url');
module.exports = {
  name: 'game', aliases: ['snake', 'dino'], desc: 'Play Snake and Dino',
  async run({ reply }) {
    await reply(`🎮 *Mini Games*\n\n🐍 Snake  🦖 Dino\n\n👉 ${urls.base()}/game`);
  }
};

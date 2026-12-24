const sound = require('../../lib/soundsticker');

module.exports = {
  name: 'ssticker', aliases: ['sstiker', 'soundsticker'], desc: 'Make a sticker with sound (reply to a video)',
  async run({ sock, m, s, reply, prefix }) {
    if (!(await sound.make(sock, m, s))) await reply(`🔊 Reply to a video with ${prefix}ssticker`);
  }
};

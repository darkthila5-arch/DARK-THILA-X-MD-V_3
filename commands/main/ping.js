module.exports = {
  name: 'ping',
  aliases: ['speed'],
  desc: 'Check bot speed',
  async run({ m, reply }) {
    const ms = Math.abs(Date.now() - (Number(m.messageTimestamp) * 1000 || Date.now()));
    await reply(`🏓 *Pong!*  \`${ms} ms\``);
  }
};

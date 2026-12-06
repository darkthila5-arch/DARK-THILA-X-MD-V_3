module.exports = {
  name: 'restart', desc: 'Restart the bot', owner: true,
  async run({ reply }) {
    await reply('🔄 Restarting...');
    setTimeout(() => process.exit(1), 1000); // Railway restarts the service automatically
  }
};

// Copy this file into any folder inside /commands (main, group, download, owner or a NEW folder)
// File names starting with "_" are ignored. The folder name becomes the menu category.
module.exports = {
  name: 'example',          // command name  (.example)
  aliases: ['ex'],          // optional other names
  desc: 'What it does',     // shown in menu
  usage: '.example <text>', // optional

  // permissions (all optional)
  // group: true,    only in groups
  // admin: true,    group admins (owners always allowed)
  // botAdmin: true, bot must be admin
  // owner: true,    session owner or main owner only

  // ctx: sock, m, jid, args, text, reply, s (settings), prefix, meta, isGroup,
  //      isOwner, isSessionOwner, isMainOwner, isAdmin, isBotAdmin, commands
  async run({ reply, text }) {
    await reply('You said: ' + text);
  }
};

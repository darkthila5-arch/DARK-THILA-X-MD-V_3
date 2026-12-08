const settings = require('../../lib/settings');
const { getQuotedId } = require('../../lib/helpers');

// The saving itself needs NO command: just reply (emoji or anything) to a view-once message.
module.exports = {
  name: 'viewonce', aliases: ['vv'], owner: true,
  desc: 'View-once saver on/off (reply to a view-once msg to save it)',
  usage: '.viewonce on | off | status',
  async run({ sock, m, text, reply, prefix }) {
    const a = (text || '').trim().toLowerCase();
    const id = sock.sessionId;
    if (!a && getQuotedId(m)) return; // ".vv" typed as a reply → stay silent, the saver already handled it
    if (a === 'on') { settings.set(id, { viewOnce: true }); return reply('✅ View-once saver *ON*.\n_Reply to any view-once message (emoji or text) and it is sent to your inbox silently._'); }
    if (a === 'off') { settings.set(id, { viewOnce: false }); return reply('❌ View-once saver *OFF*.'); }
    return reply(`👁️ *View-once saver*: ${settings.get(id).viewOnce ? '✅ ON' : '❌ OFF'}\n\nReply to a view-once message with any emoji and the media goes to your inbox — nothing is sent in the chat.\n\nUsage: ${prefix}viewonce on | off`);
  }
};

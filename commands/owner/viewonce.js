const settings = require('../../lib/settings');
const viewonce = require('../../lib/viewonce');
const { getQuotedId } = require('../../lib/helpers');
const { errText } = require('../../lib/self');
const { react } = require('../../lib/react');

// .vv  (reply to a view-once photo / video / voice note)  -> the media goes to YOUR inbox, nothing is shown in the chat
// .vv here                                                  -> the media is sent into the same chat instead
// .viewonce on | off                                        -> auto-save (reply with any emoji) on / off
module.exports = {
  name: 'viewonce', aliases: ['vv'], owner: true,
  desc: 'Save a view-once message (reply to it with .vv)',
  usage: '.vv (reply to a view-once) | .vv here | .viewonce on | .viewonce off',
  async run({ sock, m, jid, text, reply, prefix }) {
    const a = (text || '').trim().toLowerCase();
    const id = sock.sessionId;
    if (a === 'on') { settings.set(id, { viewOnce: true }); return reply('✅ View-once saver *ON*.\n_Reply to a view-once message with .vv (or any emoji) and it is sent to your inbox._'); }
    if (a === 'off') { settings.set(id, { viewOnce: false }); return reply('❌ View-once auto-saver *OFF*. (.vv still works when you reply to a view-once message)'); }

    if ((!a || /^(here|chat)$/.test(a)) && getQuotedId(m)) {
      try {
        await viewonce.save(sock, m, { here: a !== '' });
        react(sock, jid, m.key, '✅');
      } catch (e) {
        console.warn(`[${id}] .vv failed:`, errText(e));
        react(sock, jid, m.key, '❌');
        const inbox = /bad-request|not-acceptable|forbidden|rate-overlimit|usync|no own jid/i.test(String(e?.message) + String(e?.output?.statusCode));
        await reply(`❌ ${e.message}${inbox ? `\n\n_Your inbox did not accept it. Try *${prefix}vv here* (sends in this chat) or set a "Forward to" number in the Settings page._` : ''}`);
      }
      return;
    }
    return reply(`👁️ *View-once saver*\nAuto-save: ${settings.get(id).viewOnce ? '✅ ON' : '❌ OFF'}\n\n• Reply to a view-once message with *${prefix}vv* → sent to your inbox\n• *${prefix}vv here* → sent in this chat\n• ${prefix}viewonce on | off`);
  }
};

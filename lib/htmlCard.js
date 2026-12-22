// Shows an HTML page inside the chat (WhatsApp "rich response" card).
// NOT an official feature: only some WhatsApp versions draw it. Payload format as used by wa-html-kit (MIT).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

async function sendGame(sock, jid, start, title) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'game.html'), 'utf8')
    .replace('<script>', () => `<script>window.START='${start}';</script><script>`);
  const data = { response_id: crypto.randomUUID(), sections: [{ view_model: {
    primitive: { __typename: 'GenAIaeacdsnwHtmlPrimitive', payload: html },
    __typename: 'GenAISingleLayoutViewModel'
  } }] };
  await sock.relayMessage(jid, { messageContextInfo: {}, botForwardedMessage: { message: { richResponseMessage: {
    messageType: 1,
    submessages: [{ messageType: 2, messageText: title }],
    unifiedResponse: { data: Buffer.from(JSON.stringify(data)).toString('base64') },
    contextInfo: {}
  } } } }, {});
}

const command = (name, start, title) => ({
  name, desc: `Play ${title} (screen inside the chat)`,
  async run({ sock, jid, reply, prefix }) {
    await sendGame(sock, jid, start, title);
    await reply(`${title}\n\n_Game screen not showing? Type *${prefix}game* and play with the link._`);
  }
});

module.exports = { sendGame, command };

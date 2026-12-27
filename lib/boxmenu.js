// "Box" menu header: three WhatsApp code blocks (shown as dark boxes) with small-caps labels
const premium = require('./premium');

const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ';
const small = (t) => String(t).toLowerCase().replace(/[a-z]/g, (c) => SMALL[c.charCodeAt(0) - 97]);
const box = (title, rows) => '╭┈┈┈⬡「 ' + small(title) + ' 」\n' + rows.map((r) => `┃ ✧ ${r}`).join('\n') + '\n╰┈┈┈┈┈┈┈┈┈┈┈⬡';

function blocks({ sock, m, s, commands, prefix, isOwner }) {
  const zone = { timeZone: process.env.TIMEZONE || 'Asia/Colombo' };
  const now = new Date();
  const user = String(m?.pushName || 'User').replace(/`/g, '').slice(0, 25);
  const access = isOwner ? 'Owner 👑' : premium.plan(sock.sessionId).active ? 'Premium ⭐' : 'Free';
  return [
    box('info bot', [`${small('name')} : ${s.botName}`, `${small('prefix')} : ${prefix}`, `${small('commands')} : ${commands.length}`,
      `${small('categories')} : ${new Set(commands.map((c) => c.category)).size}`, `${small('time')} : ${now.toLocaleTimeString('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' })}`]),
    box('info user', [`${small('name')} : ${user}`, `${small('access')} : ${access}`, `${small('date')} : ${now.toLocaleDateString('en-GB', { ...zone, day: 'numeric', month: 'short', year: 'numeric' })}`]),
    box('notes', [`Ⓟ : ${small('premium only')}`, `Ⓐ : ${small('admin only')}`, `Ⓞ : ${small('owner only')}`])
  ];
}
const head = (ctx) => blocks(ctx).map((b) => '```\n' + b + '\n```').join('\n'); // plain fallback

// real dark boxes: WhatsApp "rich response" code blocks (unofficial, some versions do not draw them)
async function sendBoxes(sock, jid, list) {
  const data = { response_id: require('crypto').randomUUID(), sections: list.map((content) => ({ view_model: {
    primitive: { __typename: 'GenAICodeUXPrimitive', language: 'menu', code_blocks: [{ content, type: 'DEFAULT' }] },
    __typename: 'GenAISingleLayoutViewModel'
  } })) };
  await sock.relayMessage(jid, { messageContextInfo: {}, botForwardedMessage: { message: { richResponseMessage: {
    messageType: 1,
    submessages: list.map((codeContent) => ({ messageType: 5, codeMetadata: { codeLanguage: 'menu', codeBlocks: [{ highlightType: 0, codeContent }] } })),
    unifiedResponse: { data: Buffer.from(JSON.stringify(data)).toString('base64') },
    contextInfo: {}
  } } } }, {});
}
module.exports = { head, blocks, sendBoxes };

// "Box" menu header: three WhatsApp code blocks (shown as dark boxes) with small-caps labels
const premium = require('./premium');

const SMALL = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀsᴛᴜᴠᴡxʏᴢ';
const small = (t) => String(t).toLowerCase().replace(/[a-z]/g, (c) => SMALL[c.charCodeAt(0) - 97]);
const box = (title, rows) => '```\n╭┈┈┈⬡「 ' + small(title) + ' 」\n' + rows.map((r) => `┃ ✧ ${r}`).join('\n') + '\n╰┈┈┈┈┈┈┈┈┈┈┈⬡\n```';

function head({ sock, m, s, commands, prefix, isOwner }) {
  const zone = { timeZone: process.env.TIMEZONE || 'Asia/Colombo' };
  const now = new Date();
  const user = String(m?.pushName || 'User').replace(/`/g, '').slice(0, 25);
  const access = isOwner ? 'Owner 👑' : premium.plan(sock.sessionId).active ? 'Premium ⭐' : 'Free';
  return [
    box('info bot', [`${small('name')} : ${s.botName}`, `${small('prefix')} : ${prefix}`, `${small('commands')} : ${commands.length}`,
      `${small('categories')} : ${new Set(commands.map((c) => c.category)).size}`, `${small('time')} : ${now.toLocaleTimeString('en-GB', { ...zone, hour: '2-digit', minute: '2-digit' })}`]),
    box('info user', [`${small('name')} : ${user}`, `${small('access')} : ${access}`, `${small('date')} : ${now.toLocaleDateString('en-GB', { ...zone, day: 'numeric', month: 'short', year: 'numeric' })}`]),
    box('notes', [`Ⓟ : ${small('premium only')}`, `Ⓐ : ${small('admin only')}`, `Ⓞ : ${small('owner only')}`])
  ].join('\n');
}
module.exports = { head };

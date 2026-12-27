// .tovnote  (reply to a video) -> video note (round video)
//   .tovnote                  send it to this chat
//   .tovnote 94771234567      send it to that number (owner only)
//   .tovnote <group link>     send it to that group (owner only, the bot must be a member)
const fs = require('fs');
const path = require('path');
const mediaset = require('../../lib/mediaset');
const media = require('../../lib/media');

const MAX_IN = 60 * 1024 * 1024;
const LINK = /chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,})/i;

// where to send: returns { jid, label } or { error }
async function target(sock, jid, arg, prefix) {
  if (!arg) return { jid, label: '' };

  const link = arg.match(LINK);
  if (link) {
    let info;
    try { info = await sock.groupGetInviteInfo(link[1]); }
    catch { return { error: '❌ Group link එක වැරදියි, නැත්නම් reset කරලා.' }; }
    try { await sock.groupMetadata(info.id); }
    catch { return { error: `⚠️ Bot *${info.subject}* group එකේ නෑ. මුලින්ම join කරලා ආයෙ try කරන්න.` }; }
    return { jid: info.id, label: info.subject };
  }

  if (!/^\+?[\d\s()-]+$/.test(arg)) return { error: `Use: ${prefix}tovnote | ${prefix}tovnote 94771234567 | ${prefix}tovnote <group link>` };
  let number = arg.replace(/\D/g, '');
  if (/^0\d{9}$/.test(number)) number = '94' + number.slice(1); // 077… -> 9477…
  if (number.length < 9 || number.length > 15) return { error: '⚠️ Country code එකත් එක්ක number එක දෙන්න. උදා: 94771234567' };
  const found = (await sock.onWhatsApp(number + '@s.whatsapp.net'))?.[0];
  if (!found?.exists) return { error: '❌ ඒ number එක WhatsApp එකේ නෑ.' };
  return { jid: found.jid, label: '+' + number };
}

module.exports = {
  name: 'tovnote', aliases: ['vnote', 'ptv'],
  category: 'Utility',   // menu box
  menuAlso: ['Owner'],   // show it in this box too
  desc: 'Video to video note', usage: '.tovnote [number | group link]',
  async run({ sock, m, jid, text, reply, prefix, isOwner }) {
    const found = mediaset.findMedia(m, jid, 'video');
    if (!found) return reply(`🎥 Video එකකට reply කරලා *${prefix}tovnote* ගහන්න.`);

    const arg = String(text || '').trim();
    if (arg && !isOwner) return reply('⚠️ වෙන number / group එකකට යවන්න පුළුවන් Owner ට විතරයි.');
    if (Number(found.body.fileLength || 0) > MAX_IN) return reply('⚠️ Video එක ලොකු වැඩියි (max 60MB).');

    const bin = media.ffmpegPath();
    if (!bin) return reply('❌ Server එකේ ffmpeg නෑ.');

    const to = await target(sock, jid, arg, prefix);
    if (to.error) return reply(to.error);

    let buf;
    try {
      buf = await media.limited(async () => {
        const { dir, cleanup } = media.workDir();
        try {
          const input = path.join(dir, 'in');
          const out = path.join(dir, 'out.mp4');
          fs.writeFileSync(input, await mediaset.download(sock, found));
          // square crop from the centre, 480x480, first 60 seconds
          await media.exec(bin, ['-y', '-i', input, '-t', '60',
            '-vf', "crop='min(iw,ih)':'min(iw,ih)',scale=480:480,setsar=1,format=yuv420p",
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k',
            '-movflags', '+faststart', out], { timeoutMs: 180000 });
          return fs.readFileSync(out);
        } finally { cleanup(); }
      });
    } catch (e) {
      console.warn('[tovnote]', e.message);
      return reply('❌ Video එක convert කරන්න බැරි වුණා.');
    }

    await sock.sendMessage(to.jid, { video: buf, mimetype: 'video/mp4', ptv: true });
    if (to.label) await reply(`✅ Video note එක *${to.label}* වෙත යැව්වා.`);
  }
};

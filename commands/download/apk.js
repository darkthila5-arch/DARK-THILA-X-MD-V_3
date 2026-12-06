// .apk <app name>  ->  finds the app on Aptoide and sends the APK file
const path = require('path');
const media = require('../../lib/media');
const { apkSearch, fmtSize } = require('../../lib/extra');
const { UserError } = media;

module.exports = {
  name: 'apk', aliases: ['app', 'apkdl'], desc: 'Download an Android app (APK)', usage: '.apk <app name>',
  async run({ sock, jid, m, text, reply, s, prefix }) {
    if (!text) return reply(`📦 *APK downloader*\n\nUsage: ${prefix}apk <app name>`);
    const w = media.workDir();
    try {
      await reply('🔎 Searching…');
      const a = await apkSearch(text);
      const cap = `📦 *${a.name}*\n\n🆔 ${a.pkg}\n🏷 Version : ${a.version || '-'}\n💾 Size : ${a.size ? fmtSize(a.size) : '-'}` +
        `${a.downloads ? `\n⬇️ Downloads : ${Number(a.downloads).toLocaleString('en-US')}` : ''}${a.rating ? `\n⭐ Rating : ${Number(a.rating).toFixed(1)}` : ''}`;
      if (a.size && a.size > media.MAX_MB * 1048576)
        return reply(`${cap}\n\n⚠️ Too big to send here (limit ${media.MAX_MB}MB).\n🔗 ${a.url}`);
      if (a.icon) await sock.sendMessage(jid, { image: { url: a.icon }, caption: cap + '\n\n⏳ Downloading…' }, { quoted: m }).catch(() => reply(cap + '\n\n⏳ Downloading…'));
      else await reply(cap + '\n\n⏳ Downloading…');
      await media.limited(async () => {
        const f = path.join(w.dir, 'app.apk');
        await media.fetchToFile(a.url, f);
        await sock.sendMessage(jid, { document: { url: f }, mimetype: 'application/vnd.android.package-archive', fileName: media.safeName(a.name, 'app') + '.apk', caption: s.footer }, { quoted: m });
      });
    } catch (e) {
      if (!(e instanceof UserError)) console.error('[apk]', e.message);
      await reply('❌ ' + (e instanceof UserError ? e.message : "Couldn't download that app. Please try again later."));
    } finally { w.cleanup(); }
  }
};

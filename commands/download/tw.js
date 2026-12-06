// .tw <link>  ->  tweet video: reply 1 = video, 2 = audio, 3 = document   (photo-only tweets: sends the photos)
const makeDownloader = require('../../lib/dlcmd');
const extra = require('../../lib/extra');
const media = require('../../lib/media');

const dl = makeDownloader({
  name: 'tw', aliases: ['twitter', 'x'], desc: 'Twitter / X download (video / audio / document)',
  label: 'Twitter', emoji: '🐦', hosts: /(^|\.)(twitter\.com|x\.com|t\.co|fxtwitter\.com|vxtwitter\.com)$/, resolve: extra.twitter
});

module.exports = {
  ...dl,
  async run(ctx) {
    const url = (String(ctx.text).match(/https?:\/\/\S+/) || [])[0];
    if (url) {
      try {
        const { data } = await extra.tweet(url);
        const photos = data?.media?.photos || [];
        if (photos.length && !(data?.media?.videos || []).length) {
          await ctx.reply('🖼 Sending photos…');
          for (const [i, p] of photos.slice(0, 4).entries())
            await ctx.sock.sendMessage(ctx.jid, { image: { url: p.url }, caption: i === 0 ? `🐦 ${media.safeName(data.text, 'Tweet').slice(0, 150)}\n\n${ctx.s.footer}` : '' }, { quoted: ctx.m });
          return;
        }
      } catch (e) { /* not a plain tweet link / API down: let the normal downloader report it */ }
    }
    return dl.run(ctx);
  }
};

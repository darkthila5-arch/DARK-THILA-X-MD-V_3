// .tt <link>  ->  reply 1 = video, 2 = audio, 3 = document
const makeDownloader = require('../../lib/dlcmd');
const { tiktok } = require('../../lib/downloaders');
module.exports = makeDownloader({
  name: 'tt', aliases: ['tiktok', 'ttdl'], desc: 'TikTok download (video / audio / document)',
  label: 'TikTok', emoji: '🎵', hosts: /(^|\.)tiktok\.com$/, resolve: tiktok
});

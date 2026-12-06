// .ig <link>  ->  reply 1 = video, 2 = audio, 3 = document
const makeDownloader = require('../../lib/dlcmd');
const { instagram } = require('../../lib/downloaders');
module.exports = makeDownloader({
  name: 'ig', aliases: ['instagram', 'igdl', 'insta'], desc: 'Instagram download (video / audio / document)',
  label: 'Instagram', emoji: '📸', hosts: /(^|\.)(instagram\.com|instagr\.am)$/, resolve: instagram
});

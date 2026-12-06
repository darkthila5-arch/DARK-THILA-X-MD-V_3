// .fb <link>  ->  reply 1 = video, 2 = audio, 3 = document
const makeDownloader = require('../../lib/dlcmd');
const { facebook } = require('../../lib/downloaders');
module.exports = makeDownloader({
  name: 'fb', aliases: ['facebook', 'fbdl'], desc: 'Facebook download (video / audio / document)',
  label: 'Facebook', emoji: '📘', hosts: /(^|\.)(facebook\.com|fb\.watch|fb\.com)$/, resolve: facebook
});

// .newson  ->  Newswire.lk headlines  (to use another site, change the `newson` entry in lib/news.js)
const { makeNewsCommand } = require('../../lib/news');
module.exports = makeNewsCommand('newson', { aliases: ['newswire'] });

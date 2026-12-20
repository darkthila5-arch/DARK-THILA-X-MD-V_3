// .setalivevideo -> change the round video note that is sent after .alive (this session only)
module.exports = require('../../lib/mediaset').makeCommand({
  name: 'setalivevideo', aliases: ['setalivevideonote', 'alivevideo'], desc: 'Change the alive video note',
  key: 'aliveVideo', kind: 'video', label: 'Alive video note', what: '🎬 Change the alive video note.'
});

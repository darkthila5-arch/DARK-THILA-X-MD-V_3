// .setaliveimg -> change the image of the .alive card (this session only). Empty = the normal bot image (.setimg).
module.exports = require('../../lib/mediaset').makeCommand({
  name: 'setaliveimg', aliases: ['setaliveimage', 'aliveimg'], desc: 'Change the alive image',
  key: 'aliveImage', kind: 'image', label: 'Alive image', what: '📷 Change the alive image.'
});

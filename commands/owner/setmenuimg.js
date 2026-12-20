// .setmenuimg -> change the image of the .menu card (this session only). Empty = the normal bot image (.setimg).
module.exports = require('../../lib/mediaset').makeCommand({
  name: 'setmenuimg', aliases: ['setmenuimage', 'menuimg'], desc: 'Change the menu image',
  key: 'menuImage', kind: 'image', label: 'Menu image', what: '📷 Change the menu image.'
});

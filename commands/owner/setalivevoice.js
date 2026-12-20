// .setalivevoice -> change the voice note that is sent after .alive (this session only)
module.exports = require('../../lib/mediaset').makeCommand({
  name: 'setalivevoice', aliases: ['setalivevn', 'setaliveaudio', 'alivevoice'], desc: 'Change the alive voice note',
  key: 'aliveAudio', kind: 'audio', label: 'Alive voice note', what: '🎙️ Change the alive voice note.'
});

// Command එකක් ආපු ගමන් ඒ message එකට react එකක් දානවා.
// Emoji වෙනස් කරන්න හෝ අලුත් command එකකට එකක් දෙන්න පහළ list එක edit කරන්න.
const EMOJIS = {
  // main
  menu: '📜', about: 'ℹ️', alive: '👋', owner: '👑', ping: '🏓', runtime: '⏱️', status: '📊',
  // group
  add: '➕', kick: '🚪', promote: '⬆️', demote: '⬇️', mute: '🔇', unmute: '🔊', tagall: '📢',
  hidetag: '👻', antilink: '🔗', welcome: '👋', goodbye: '👋', warn: '⚠️', warns: '📋', resetwarn: '♻️', warnlimit: '🔢', leave: '👋', link: '🔗', setdesc: '📝', setname: '✏️',
  // download
  song: '🎵', yts: '🔍', sticker: '🖼️', take: '🏷️', toimg: '🖼️', video: '🎬', tt: '🎶', fb: '📘', ig: '📸', tw: '🐦', pin: '📌', apk: '📦', tts: '🗣️',
  // news
  news: '📰', derana: '🗞️', hiru: '📺', itn: '📡', newson: '🌐',
  // status
  autostatus: '🔄', statusview: '👀', statusreact: '💖', statusemoji: '😍', send: '📤',
  // owner
  set: '⚙️', antidelete: '🛡️', viewonce: '👁️', block: '⛔', unblock: '🔓', panel: '🖥️',
  restart: '♻️', selftest: '🧪', setbotname: '🤖', setfooter: '🖊️'
};
const CATEGORY = { Main: '✨', Group: '👥', Download: '📥', News: '📰', Status: '📸', Owner: '👑' };

const emojiFor = (cmd) => cmd.react || EMOJIS[cmd.name.toLowerCase()] || CATEGORY[cmd.category] || '✅';

// react එක fail වුණත් command එක නවතින්නේ නැහැ
function react(sock, jid, key, emoji) {
  sock.sendMessage(jid, { react: { text: emoji, key } })
    .catch((e) => console.warn('[react]', e.message));
}

module.exports = { react, emojiFor };

// .setchannel                         -> shows the channel-style status (and the last error)
// .setchannel  (reply to a message that was forwarded from your channel)   -> learns the channel id from it
// .setchannel 120363xxxxxxxxxxxx@newsletter  Channel name                  -> sets it by hand
const channel = require('../../lib/channel');

const findKey = (o, key, d = 0) => { // searches a message object for a key
  if (!o || typeof o !== 'object' || d > 9) return null;
  if (o[key]) return o[key];
  for (const v of Object.values(o)) { const r = findKey(v, key, d + 1); if (r) return r; }
  return null;
};

module.exports = {
  name: 'setchannel', aliases: ['channelinfo'], desc: 'Channel forward style: status / set the channel', owner: true,
  async run({ m, text, reply, prefix }) {
    const arg = String(text || '').trim();
    const typed = arg.match(/(\d+@newsletter)\s*(.*)$/s);
    const quoted = findKey(m.message, 'quotedMessage');
    const fwd = quoted ? findKey(quoted, 'forwardedNewsletterMessageInfo') : null;

    try {
      if (typed) {
        channel.setManual({ jid: typed[1], name: typed[2] });
        return reply('✅ Channel saved. Every message now comes in channel-forward style.');
      }
      if (fwd?.newsletterJid) {
        channel.setManual({ jid: fwd.newsletterJid, name: fwd.newsletterName || '' });
        return reply(`✅ Channel saved: ${fwd.newsletterName || fwd.newsletterJid}\nEvery message now comes in channel-forward style.`);
      }
      if (quoted) return reply('❌ That message was not forwarded from a channel. Forward a post from your channel to this chat, then reply to it with ' + prefix + 'setchannel');
    } catch (e) { return reply('❌ ' + e.message); }

    const st = channel.status();
    reply([
      '📢 Channel style',
      st.off ? 'State: OFF (CHANNEL_LINK=off)' : (st.jid ? 'State: ✅ ON' : 'State: ❌ channel id not found yet'),
      `Link code: ${st.code}`,
      st.jid ? `Channel id: ${st.jid} (${st.source})` : '',
      st.name ? `Name: ${st.name}` : '',
      st.lastError ? `Last error: ${st.lastError}` : '',
      st.jid ? '' : `Fix: forward any post from your channel to this chat, reply to it with ${prefix}setchannel`
    ].filter(Boolean).join('\n'));
  }
};

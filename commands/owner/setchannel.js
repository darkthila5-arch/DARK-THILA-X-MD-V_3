// .setchannel                -> shows the channel-style status (and the last error)
// .setchannel retry          -> looks the channel up again right now and shows the exact error
// .setchannel (reply to a post that was forwarded from your channel)   -> learns the channel id from it
// .setchannel 120363xxxxxxxxxxxx@newsletter  Channel name              -> sets it by hand
// .setchannel name <text>    -> sets / changes the channel NAME shown on top of every message (copy it from your channel)
const channel = require('../../lib/channel');

const findKey = (o, key, d = 0) => { // searches a message object for a key
  if (!o || typeof o !== 'object' || d > 12) return null;
  if (o[key]) return o[key];
  for (const v of Object.values(o)) { const r = findKey(v, key, d + 1); if (r) return r; }
  return null;
};

module.exports = {
  name: 'setchannel', aliases: ['channelinfo'], desc: 'Channel forward style: status / set the channel', owner: true,
  async run({ m, sock, text, reply, prefix }) {
    const arg = String(text || '').trim();
    const typed = arg.match(/(\d+@newsletter)\s*(.*)$/s);
    const quoted = findKey(m.message, 'quotedMessage');
    const fwd = quoted ? findKey(quoted, 'forwardedNewsletterMessageInfo') : null;

    try {
      const nm = arg.match(/^name\s+(.+)$/is);
      if (nm) { channel.setName(nm[1]); return reply(`✅ Channel name set: ${nm[1].trim()}`); }
      if (typed) {
        channel.setManual({ jid: typed[1], name: typed[2] });
        return reply('✅ Channel saved. Every message now comes in channel-forward style.');
      }
      if (fwd?.newsletterJid) {
        channel.setManual({ jid: fwd.newsletterJid, name: fwd.newsletterName || '' });
        return reply(`✅ Channel saved: ${fwd.newsletterName || fwd.newsletterJid}\nEvery message now comes in channel-forward style.`);
      }
      if (/^retry$/i.test(arg)) {
        const r = await channel.retry(sock || m.sock);
        if (r) return reply(`✅ Channel found: ${r.name || ''} ${r.jid}\nEvery message now comes in channel-forward style.`);
      } else if (quoted) {
        return reply('❌ That message has no channel info (a post you forward from the CHANNEL itself has it – a message forwarded from a chat does not).\nOpen your channel, forward a post to this chat, then reply to THAT with ' + prefix + 'setchannel');
      }
    } catch (e) { return reply('❌ ' + e.message); }

    const st = channel.status();
    reply([
      '📢 Channel style',
      st.off ? 'State: OFF (CHANNEL_LINK=off)' : (st.jid ? 'State: ✅ ON' : 'State: ❌ channel id not found yet'),
      `Link code: ${st.code}`,
      st.jid ? `Channel id: ${st.jid} (${st.source})` : '',
      st.name ? `Name: ${st.name}` : '',
      st.lastError ? `Last error: ${st.lastError}` : '',
      st.jid && !st.name ? `Fix the name: ${prefix}setchannel name <your channel name>` : '',
      st.jid ? '' : `Fix 1: ${prefix}setchannel retry`,
      st.jid ? '' : `Fix 2: forward a post from your channel to this chat, reply to it with ${prefix}setchannel`
    ].filter(Boolean).join('\n'));
  }
};

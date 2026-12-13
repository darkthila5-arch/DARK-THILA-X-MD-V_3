// "Forwarded from a WhatsApp Channel" look: every text / image / video / audio / document the bot sends gets the
// "Forwarded many times" label, the channel name on top and a "View channel" button (like the big channel bots).
//
//   CHANNEL_LINK  (optional env)  channel link or invite code.  Default = the link below.  Set to "off" to disable.
const DEFAULT = 'https://whatsapp.com/channel/0029VbCEHbvGZNClUjt8aZ46';
const RAW = String(process.env.CHANNEL_LINK || DEFAULT).trim();
const OFF = /^(off|none|false|0)$/i.test(RAW);
const CODE = RAW.replace(/^.*\/channel\//i, '').replace(/[/?#].*$/, '');

const KEYS = ['text', 'image', 'video', 'audio', 'document'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = new WeakMap(); // sock -> { info } | { retryAt }

// looks the channel up once per connection (needs a live socket) -> { jid, name } or null
async function lookup(sock) {
  const st = state.get(sock);
  if (st?.info) return st.info;
  if (st?.retryAt > Date.now()) return null;
  try {
    const meta = await Promise.race([sock.newsletterMetadata('invite', CODE), sleep(6000).then(() => null)]);
    const jid = meta?.id;
    if (!jid) throw new Error('channel not found');
    const info = { jid, name: typeof meta.name === 'string' ? meta.name : (meta.name?.text || meta.thread_metadata?.name?.text || '') };
    state.set(sock, { info });
    return info;
  } catch (e) {
    console.warn('[channel] lookup failed:', e.message);
    state.set(sock, { retryAt: Date.now() + 5 * 60 * 1000 });
    return null;
  }
}

function apply(sock) {
  if (OFF || !CODE || sock.__channelStyle) return;
  sock.__channelStyle = true;
  const orig = sock.sendMessage.bind(sock);
  sock.sendMessage = async (jid, content, opts) => {
    if (content && content.noChannel) { const { noChannel, ...rest } = content; return orig(jid, rest, opts); } // opt-out (e.g. settings password)
    try {
      const ok = content && KEYS.some((k) => content[k] !== undefined) && !/@newsletter$|^status@broadcast$/.test(String(jid));
      if (ok) {
        const ch = await lookup(sock);
        if (ch) {
          content = {
            ...content,
            contextInfo: {
              forwardingScore: 999, isForwarded: true,
              forwardedNewsletterMessageInfo: { newsletterJid: ch.jid, newsletterName: ch.name || 'Channel', serverMessageId: 100 + Math.floor(Math.random() * 900) },
              ...(content.contextInfo || {})
            }
          };
        }
      }
    } catch (e) { console.warn('[channel] style skipped:', e.message); }
    return orig(jid, content, opts);
  };
}

// contextInfo for messages that are built by hand (interactive/button menus) and therefore skip the sendMessage wrapper
async function forwardInfo(sock) {
  if (OFF || !CODE) return {};
  const ch = await lookup(sock);
  if (!ch) return {};
  return {
    forwardingScore: 999, isForwarded: true,
    forwardedNewsletterMessageInfo: { newsletterJid: ch.jid, newsletterName: ch.name || 'Channel', serverMessageId: 100 + Math.floor(Math.random() * 900) }
  };
}

module.exports = { apply, CODE, forwardInfo };

// Contacts ලා status දානකොට ඒ message එක RAM එකේ තියාගන්නවා (.send වලට ඕන).
// Status reply එක ඇතුළේ media download link එක එන්නේ නැති නිසා මේක ඕන. පැය 24කින් මැකෙනවා.
const TTL = 24 * 3600e3;
const MAX = 500;
const stores = new Map(); // sessionId -> Map(statusId -> message)

function save(sid, m) {
  const id = m?.key?.id;
  if (!id || !m.message || m.key.fromMe || Object.keys(m.message).some((k) => /^viewOnce/i.test(k))) return;
  const c = m.message;
  if (!(c.imageMessage || c.videoMessage || c.audioMessage || c.ephemeralMessage)) return; // text comes with the reply itself
  let store = stores.get(sid);
  if (!store) stores.set(sid, (store = new Map()));
  store.set(id, m);
  if (store.size > MAX) store.delete(store.keys().next().value);
}

function get(sid, id) {
  const m = stores.get(sid)?.get(id);
  if (!m) return null;
  if (Date.now() - Number(m.messageTimestamp || 0) * 1000 > TTL) { stores.get(sid).delete(id); return null; }
  return m;
}

module.exports = { save, get };

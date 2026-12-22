// "Always online": keeps the linked number shown as online while the setting is ON.
// The setting is checked every 10 s, so a change from the website or a command applies without a restart.
const settings = require('./settings');

function start(s, sock) {
  clearInterval(s.presenceTimer);
  let wasOn = false;
  const tick = () => {
    if (s.sock !== sock) return clearInterval(timer); // old connection (restart / unlink / reconnect)
    const on = !!settings.get(s.id).alwaysOnline;
    if (on || wasOn) { // when OFF, send "unavailable" once and then leave the presence alone
      sock.sendPresenceUpdate(on ? 'available' : 'unavailable')
        .catch((e) => console.warn(`[${s.id}] presence: ${e.message}`));
    }
    wasOn = on;
  };
  const timer = setInterval(tick, 10000);
  timer.unref();
  s.presenceTimer = timer;
  tick();
}

module.exports = { start };

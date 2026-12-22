// Real server details for the /sessions admin page. Every value is read from the machine / container at request time.
const fs = require('fs');
const os = require('os');
const { DATA_DIR } = require('./settings');

const read = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return null; } };

// Docker / Railway: os.totalmem() reports the whole host machine, the real limit is in the cgroup files
function memory() {
  const sources = [
    ['/sys/fs/cgroup/memory.max', '/sys/fs/cgroup/memory.current', '/sys/fs/cgroup/memory.stat', /^inactive_file (\d+)/m],
    ['/sys/fs/cgroup/memory/memory.limit_in_bytes', '/sys/fs/cgroup/memory/memory.usage_in_bytes', '/sys/fs/cgroup/memory/memory.stat', /^total_inactive_file (\d+)/m]
  ];
  for (const [max, cur, stat, re] of sources) {
    const limit = Number(read(max)); // "max" (no limit) -> NaN
    const used = Number(read(cur));
    if (limit > 0 && limit < os.totalmem() && used > 0) {
      const cache = Number((read(stat)?.match(re) || [])[1]) || 0; // file cache can be freed, so it is not "used"
      return { total: limit, used: Math.max(0, used - cache), container: true };
    }
  }
  return { total: os.totalmem(), used: os.totalmem() - os.freemem(), container: false };
}

function cpuCores() {
  let quota = NaN, period = NaN;
  const v2 = read('/sys/fs/cgroup/cpu.max');
  if (v2) [quota, period] = v2.split(/\s+/).map(Number);
  else { quota = Number(read('/sys/fs/cgroup/cpu/cpu.cfs_quota_us')); period = Number(read('/sys/fs/cgroup/cpu/cpu.cfs_period_us')); }
  const host = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
  return quota > 0 && period > 0 ? Math.min(host, quota / period) : host;
}

// CPU used by the bot itself, as % of the cores it may use (measured every 5 s)
let cpuPercent = null;
let last = { cpu: process.cpuUsage(), at: process.hrtime.bigint() };
function sample() {
  const now = process.hrtime.bigint();
  const used = process.cpuUsage(last.cpu);
  const micros = Number(now - last.at) / 1000;
  if (micros > 0) cpuPercent = Math.min(100, ((used.user + used.system) / micros / cpuCores()) * 100);
  last = { cpu: process.cpuUsage(), at: now };
}
setTimeout(sample, 1000).unref();
setInterval(sample, 5000).unref();

function disk() {
  try {
    const d = fs.statfsSync(DATA_DIR);
    return { total: d.blocks * d.bsize, used: (d.blocks - d.bfree) * d.bsize, free: d.bavail * d.bsize };
  } catch { return null; }
}

let baileys = null;
try { baileys = require('@whiskeysockets/baileys/package.json').version; } catch {}

function info() {
  const railway = !!(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
  return {
    ram: process.memoryUsage().rss,
    memory: memory(),
    cpu: { percent: cpuPercent, cores: cpuCores(), model: os.cpus()[0]?.model?.trim() || null },
    disk: disk(),
    uptime: process.uptime(),
    systemUptime: os.uptime(),
    node: process.version,
    baileys,
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    host: railway ? 'Railway' : os.hostname(),
    region: process.env.RAILWAY_REPLICA_REGION || null,
    // Railway without a volume on DATA_DIR = logins are lost on every redeploy
    noVolume: railway && !process.env.RAILWAY_VOLUME_MOUNT_PATH,
    time: Date.now()
  };
}

module.exports = info;

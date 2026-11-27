'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

const SOURCE_DIR = path.resolve(__dirname, '..');
const TARGET_DIR = path.join(os.homedir(), '.gemini', 'config', 'plugins', 'music-aurora');
const HOST_CONFIG_PATH = path.join(os.homedir(), '.gemini', 'config', 'config.json');

function isPidAlive(pid) {
  const n = Number(pid);
  if (!Number.isInteger(n) || n <= 0) return false;
  try {
    process.kill(n, 0);
    return true;
  } catch (err) {
    return Boolean(err && err.code === 'EPERM');
  }
}

function readDaemonPid(dir) {
  try {
    const fp = path.join(dir, '.daemon.pid');
    if (!fs.existsSync(fp)) return null;
    const parsed = JSON.parse(fs.readFileSync(fp, 'utf8'));
    return Number.isInteger(parsed?.pid) ? parsed.pid : null;
  } catch {
    return null;
  }
}

function stopExistingDaemon(dir) {
  const pid = readDaemonPid(dir);
  if (pid && isPidAlive(pid)) {
    try { process.kill(pid); } catch {}
  }
  try { fs.unlinkSync(path.join(dir, '.daemon.pid')); } catch {}
  return pid;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buildHelperIfNeeded(force = false) {
  const csPath = path.join(SOURCE_DIR, 'helper', 'Program.cs');
  const exePath = path.join(SOURCE_DIR, 'helper', 'music-aurora-helper.exe');
  if (!fs.existsSync(csPath)) {
    throw new Error('Missing helper source: ' + csPath);
  }

  let needsBuild = force || !fs.existsSync(exePath);
  if (!needsBuild) {
    const csMtime = fs.statSync(csPath).mtimeMs;
    const exeMtime = fs.statSync(exePath).mtimeMs;
    if (csMtime > exeMtime) needsBuild = true;
  }
  if (!needsBuild) return { built: false, exePath };

  const fwDir = 'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319';
  const cscPath = path.join(fwDir, 'csc.exe');
  const wmDir = 'C:\\Windows\\System32\\WinMetadata';
  if (!fs.existsSync(cscPath)) {
    throw new Error('Cannot find .NET Framework csc.exe at ' + cscPath);
  }

  const args = [
    '/nologo',
    '/optimize+',
    `/out:${exePath}`,
    `/r:${path.join(fwDir, 'System.Runtime.dll')}`,
    `/r:${path.join(fwDir, 'System.Runtime.InteropServices.WindowsRuntime.dll')}`,
    `/r:${path.join(fwDir, 'System.Drawing.dll')}`,
    `/r:${path.join(wmDir, 'Windows.Foundation.winmd')}`,
    `/r:${path.join(wmDir, 'Windows.Media.winmd')}`,
    `/r:${path.join(wmDir, 'Windows.Storage.winmd')}`,
    csPath,
  ];
  execFileSync(cscPath, args, { stdio: 'inherit', windowsHide: true });
  return { built: true, exePath };
}

async function copyFileWithRetry(src, dst) {
  const backoffs = [80, 160, 300, 500, 800];
  for (let i = 0; i <= backoffs.length; i++) {
    try {
      fs.copyFileSync(src, dst);
      return;
    } catch (err) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'EACCES') && i < backoffs.length) {
        await sleep(backoffs[i]);
        continue;
      }
      throw err;
    }
  }
}

async function copyRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === '.daemon.pid' || entry.name === '.state.json') continue;
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      await copyRecursive(s, d);
    } else if (entry.isFile()) {
      await copyFileWithRetry(s, d);
    }
  }
}

function syncHostConfig(enable) {
  if (!fs.existsSync(HOST_CONFIG_PATH)) return false;
  const raw = fs.readFileSync(HOST_CONFIG_PATH, 'utf8').replace(/^\uFEFF/, '').trim();
  const cfg = raw ? JSON.parse(raw) : {};
  cfg.plugins = cfg.plugins && typeof cfg.plugins === 'object' ? cfg.plugins : {};
  if (enable) {
    cfg.plugins['music-aurora'] = { enabled: true };
  } else {
    delete cfg.plugins['music-aurora'];
    if (cfg.sidecars && typeof cfg.sidecars === 'object') {
      delete cfg.sidecars['music-aurora/daemon'];
    }
  }
  fs.writeFileSync(HOST_CONFIG_PATH, JSON.stringify(cfg, null, 2) + '\n', 'utf8');
  return true;
}

function readCdpPort() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  for (const dir of ['Antigravity', 'antigravity']) {
    const fp = path.join(appData, dir, 'DevToolsActivePort');
    try {
      if (!fs.existsSync(fp)) continue;
      const port = parseInt(fs.readFileSync(fp, 'utf8').split(/\r?\n/)[0].trim(), 10);
      if (Number.isInteger(port) && port > 0) return port;
    } catch {}
  }
  return null;
}

async function teardownInjectedDom() {
  const port = readCdpPort();
  if (!port || typeof fetch !== 'function' || typeof WebSocket !== 'function') return 0;
  let cleaned = 0;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return 0;
    const targets = await res.json();
    for (const t of targets) {
      if (!t || t.type !== 'page' || !t.webSocketDebuggerUrl) continue;
      await new Promise((resolve) => {
        try {
          const ws = new WebSocket(t.webSocketDebuggerUrl);
          const timer = setTimeout(() => { try { ws.close(); } catch {} resolve(); }, 1000);
          ws.addEventListener('open', () => {
            ws.send(JSON.stringify({
              id: 1,
              method: 'Runtime.evaluate',
              params: { expression: 'window.__agMusicAurora&&window.__agMusicAurora.destroy()', silent: true },
            }));
            cleaned++;
            setTimeout(() => { clearTimeout(timer); try { ws.close(); } catch {} resolve(); }, 120);
          });
          ws.addEventListener('error', () => { clearTimeout(timer); resolve(); });
        } catch {
          resolve();
        }
      });
    }
  } catch {}
  return cleaned;
}

async function install() {
  const buildRes = buildHelperIfNeeded(false);
  stopExistingDaemon(TARGET_DIR);
  await sleep(350);

  fs.mkdirSync(TARGET_DIR, { recursive: true });
  for (const file of ['plugin.json', 'package.json']) {
    await copyFileWithRetry(path.join(SOURCE_DIR, file), path.join(TARGET_DIR, file));
  }
  for (const dir of ['assets', 'helper', 'renderer', 'sidecars', 'tools']) {
    await copyRecursive(path.join(SOURCE_DIR, dir), path.join(TARGET_DIR, dir));
  }

  const registrySynced = syncHostConfig(true);
  const daemonEntry = path.join(TARGET_DIR, 'sidecars', 'daemon', 'main.mjs');
  const child = spawn(process.execPath, [daemonEntry], {
    cwd: path.dirname(daemonEntry),
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();

  let verifiedPid = null;
  for (let i = 0; i < 20; i++) {
    const pid = readDaemonPid(TARGET_DIR);
    if (pid && isPidAlive(pid)) {
      verifiedPid = pid;
      break;
    }
    await sleep(150);
  }

  console.log(JSON.stringify({
    ok: true,
    builtHelper: buildRes.built,
    targetDir: TARGET_DIR,
    registrySynced,
    daemonPid: verifiedPid,
    daemonAlive: Boolean(verifiedPid),
    hasHelperExe: fs.existsSync(path.join(TARGET_DIR, 'helper', 'music-aurora-helper.exe')),
  }, null, 2));
}

async function uninstall() {
  const stoppedPid = stopExistingDaemon(TARGET_DIR);
  const cleanedPages = await teardownInjectedDom();
  await sleep(350);
  syncHostConfig(false);

  const backoffs = [100, 250, 500, 800];
  for (let i = 0; i <= backoffs.length && fs.existsSync(TARGET_DIR); i++) {
    try {
      fs.rmSync(TARGET_DIR, { recursive: true, force: true });
      break;
    } catch (err) {
      if ((err.code === 'EBUSY' || err.code === 'EPERM' || err.code === 'ENOTEMPTY') && i < backoffs.length) {
        await sleep(backoffs[i]);
        continue;
      }
      throw err;
    }
  }
  console.log(JSON.stringify({ ok: true, stoppedPid, cleanedPages, removed: !fs.existsSync(TARGET_DIR) }, null, 2));
}

function status() {
  const pid = readDaemonPid(TARGET_DIR);
  let state = null;
  try {
    const sf = path.join(TARGET_DIR, '.state.json');
    if (fs.existsSync(sf)) state = JSON.parse(fs.readFileSync(sf, 'utf8'));
  } catch {}
  console.log(JSON.stringify({
    installed: fs.existsSync(path.join(TARGET_DIR, 'plugin.json')),
    targetDir: TARGET_DIR,
    hasHelperExe: fs.existsSync(path.join(TARGET_DIR, 'helper', 'music-aurora-helper.exe')),
    hasRenderer: fs.existsSync(path.join(TARGET_DIR, 'renderer', 'aurora-client.js')),
    daemonPid: pid,
    daemonAlive: Boolean(pid && isPidAlive(pid)),
    state,
  }, null, 2));
}

const arg = process.argv[2] || '--install';
if (arg === '--build') {
  console.log(JSON.stringify(buildHelperIfNeeded(true), null, 2));
} else if (arg === '--uninstall') {
  uninstall();
} else if (arg === '--status') {
  status();
} else {
  install();
}

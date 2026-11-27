#!/usr/bin/env node
// Music Aurora Sidecar Daemon — bridges QQ Music SMTC/WASAPI helper -> Antigravity CDP windows
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const HELPER_EXE = path.join(PLUGIN_ROOT, 'helper', 'music-aurora-helper.exe');
const CLIENT_JS_PATH = path.join(PLUGIN_ROOT, 'renderer', 'aurora-client.js');
const PID_FILE = path.join(PLUGIN_ROOT, '.daemon.pid');
const STATE_FILE = path.join(PLUGIN_ROOT, '.state.json');
let currentCdpPort = null;

function writeStateSnapshot() {
  try {
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({
        cdpPort: currentCdpPort,
        attachedPages: sessions.size,
        lastTrack: lastTrackState,
        updatedAt: new Date().toISOString(),
      }, null, 2) + '\n',
      'utf8'
    );
  } catch {}
}

function readCdpPort() {
  if (process.env.AG_CDP_PORT) {
    const n = parseInt(process.env.AG_CDP_PORT, 10);
    if (Number.isInteger(n) && n > 0) return n;
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  const candidates = [
    path.join(appData, 'Antigravity', 'DevToolsActivePort'),
    path.join(appData, 'antigravity', 'DevToolsActivePort'),
  ];
  for (const fp of candidates) {
    try {
      if (!fs.existsSync(fp)) continue;
      const firstLine = fs.readFileSync(fp, 'utf8').split(/\r?\n/)[0].trim();
      const port = parseInt(firstLine, 10);
      if (Number.isInteger(port) && port > 0) return port;
    } catch {}
  }
  return null;
}

function isEligiblePage(t) {
  if (!t || t.type !== 'page' || !t.webSocketDebuggerUrl) return false;
  const url = String(t.url || '');
  if (!url || url.startsWith('devtools://') || url.startsWith('chrome-extension://')) return false;
  if (url.includes('about:blank')) return false;
  return true;
}

class PageSession {
  constructor(id, wsUrl, clientCode, onClose) {
    this.id = id;
    this.wsUrl = wsUrl;
    this.clientCode = clientCode;
    this.onClose = onClose;
    this.ws = null;
    this.ready = false;
    this.seq = 1;
    this.closed = false;
  }

  connect(initialTrack) {
    return new Promise((resolve) => {
      try {
        const ws = new WebSocket(this.wsUrl);
        this.ws = ws;
        const timer = setTimeout(() => {
          if (!this.ready) {
            this.close();
            resolve(false);
          }
        }, 3500);

        ws.addEventListener('open', () => {
          clearTimeout(timer);
          this.ready = true;
          this.inject(initialTrack);
          resolve(true);
        });

        ws.addEventListener('message', (ev) => {
          try {
            const msg = JSON.parse(String(ev.data || ''));
            if (msg.method === 'Page.loadEventFired' || msg.method === 'Runtime.executionContextCreated') {
              this.inject(lastTrackState);
            }
          } catch {}
        });

        ws.addEventListener('close', () => {
          clearTimeout(timer);
          this.ready = false;
          if (!this.closed) {
            this.closed = true;
            this.onClose(this.id);
          }
        });

        ws.addEventListener('error', () => {
          clearTimeout(timer);
          this.close();
          resolve(false);
        });
      } catch {
        resolve(false);
      }
    });
  }

  send(method, params = {}) {
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(JSON.stringify({ id: this.seq++, method, params }));
    } catch {}
  }

  inject(track) {
    this.send('Page.enable');
    this.send('Runtime.evaluate', { expression: this.clientCode, silent: true });
    if (track) {
      this.pushTrack(track);
    }
  }

  pushTrack(track) {
    const expr = `window.__agMusicAurora&&window.__agMusicAurora.onTrack(${JSON.stringify(track)})`;
    this.send('Runtime.evaluate', { expression: expr, silent: true });
  }

  pushAudio(b, m, t, e, p) {
    const expr = `window.__agMusicAurora&&window.__agMusicAurora.onAudio(${b},${m},${t},${e},${p})`;
    this.send('Runtime.evaluate', { expression: expr, silent: true });
  }

  teardownDom() {
    this.send('Runtime.evaluate', {
      expression: 'window.__agMusicAurora&&window.__agMusicAurora.destroy()',
      silent: true,
    });
  }

  close() {
    this.ready = false;
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    if (!this.closed) {
      this.closed = true;
      this.onClose(this.id);
    }
  }
}

let shuttingDown = false;
let helperProc = null;
let lastTrackState = null;
const sessions = new Map();
let clientCode = '';

function loadClientCode() {
  try {
    clientCode = fs.readFileSync(CLIENT_JS_PATH, 'utf8');
  } catch (err) {
    console.error('[MusicAurora] Failed to read aurora-client.js:', err.message);
  }
}

function broadcastTrack(track) {
  lastTrackState = track;
  for (const s of sessions.values()) s.pushTrack(track);
  writeStateSnapshot();
}

function broadcastAudio(b, m, t, e, p) {
  for (const s of sessions.values()) s.pushAudio(b, m, t, e, p);
}

function startHelper() {
  if (shuttingDown) return;
  if (!fs.existsSync(HELPER_EXE)) {
    console.error('[MusicAurora] Missing helper exe:', HELPER_EXE);
    return;
  }

  const child = spawn(HELPER_EXE, [], {
    cwd: path.dirname(HELPER_EXE),
    stdio: ['pipe', 'pipe', 'ignore'],
    windowsHide: true,
  });
  helperProc = child;

  const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('{')) return;
    try {
      const msg = JSON.parse(trimmed);
      if (msg.type === 'track') {
        broadcastTrack(msg);
      } else if (msg.type === 'audio') {
        broadcastAudio(msg.b, msg.m, msg.t, msg.e, msg.p);
      }
    } catch {}
  });

  child.on('exit', () => {
    if (helperProc === child) helperProc = null;
    if (!shuttingDown) {
      setTimeout(startHelper, 2500);
    }
  });
}

async function syncTargets() {
  if (shuttingDown) return;
  const port = readCdpPort();
  currentCdpPort = port;
  if (!port) {
    writeStateSnapshot();
    return;
  }

  let targets = [];
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return;
    targets = await res.json();
  } catch {
    return;
  }

  let changed = false;
  const activeIds = new Set();
  for (const t of targets) {
    if (!isEligiblePage(t)) continue;
    activeIds.add(t.id);
    if (!sessions.has(t.id)) {
      const sess = new PageSession(t.id, t.webSocketDebuggerUrl, clientCode, (closedId) => {
        sessions.delete(closedId);
        writeStateSnapshot();
      });
      sessions.set(t.id, sess);
      changed = true;
      await sess.connect(lastTrackState);
    }
  }

  for (const [id, sess] of sessions.entries()) {
    if (!activeIds.has(id)) {
      sess.close();
      sessions.delete(id);
      changed = true;
    }
  }

  if (changed) writeStateSnapshot();
}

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

function stopPreviousDaemonIfAlive() {
  try {
    if (!fs.existsSync(PID_FILE)) return;
    const prev = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
    const oldPid = Number(prev?.pid);
    if (Number.isInteger(oldPid) && oldPid > 0 && oldPid !== process.pid && isPidAlive(oldPid)) {
      try { process.kill(oldPid); } catch {}
    }
  } catch {}
}

function writePidLock() {
  stopPreviousDaemonIfAlive();
  try {
    fs.writeFileSync(
      PID_FILE,
      JSON.stringify({ pid: process.pid, startedAt: Date.now() }, null, 2) + '\n',
      'utf8'
    );
  } catch {}
}

function removePidLock() {
  try {
    if (fs.existsSync(PID_FILE)) {
      const cur = JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
      if (cur && cur.pid === process.pid) fs.unlinkSync(PID_FILE);
    }
  } catch {}
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const s of sessions.values()) {
    s.teardownDom();
    s.close();
  }
  sessions.clear();
  if (helperProc) {
    try { helperProc.kill(); } catch {}
    helperProc = null;
  }
  removePidLock();
  setTimeout(() => process.exit(0), 120);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

writePidLock();
loadClientCode();
startHelper();
syncTargets();
setInterval(syncTargets, 3000);

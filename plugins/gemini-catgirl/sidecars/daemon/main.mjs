#!/usr/bin/env node
// Gemini Catgirl Sidecar Daemon — injects HD Gemini Catgirl desktop pet into Antigravity CDP windows
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..', '..');
const CLIENT_JS_PATH = path.join(PLUGIN_ROOT, 'renderer', 'catgirl-client.js');
const SPRITE_PATHS = {
  sit: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl.png'),
  magic: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-magic.png'),
  peace: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-peace.png'),
  paw: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-paw.png'),
  hair: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-hair.png'),
  conductor: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-conductor.png'),
  sleep: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-sleep.png'),
  lift: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-lift.png'),
  dangle: path.join(PLUGIN_ROOT, 'assets', 'gemini-catgirl-dangle.png'),
};
const PID_FILE = path.join(PLUGIN_ROOT, '.daemon.pid');
const STATE_FILE = path.join(PLUGIN_ROOT, '.state.json');

let currentCdpPort = null;
let shuttingDown = false;
const sessions = new Map();
let clientCode = '';
let spriteUris = {};

function writeStateSnapshot() {
  try {
    fs.writeFileSync(
      STATE_FILE,
      JSON.stringify({
        cdpPort: currentCdpPort,
        attachedPages: sessions.size,
        sprites: Object.keys(spriteUris).filter((k) => Boolean(spriteUris[k])),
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

function loadAssets() {
  try {
    clientCode = fs.readFileSync(CLIENT_JS_PATH, 'utf8');
  } catch (err) {
    console.error('[GeminiCatgirl] Failed to read catgirl-client.js:', err.message);
  }
  spriteUris = {};
  for (const [key, fp] of Object.entries(SPRITE_PATHS)) {
    try {
      if (fs.existsSync(fp)) {
        spriteUris[key] = 'data:image/png;base64,' + fs.readFileSync(fp).toString('base64');
      }
    } catch (err) {
      console.error(`[GeminiCatgirl] Failed to read ${key} sprite:`, err.message);
    }
  }
}

class PageSession {
  constructor(id, wsUrl, onClose) {
    this.id = id;
    this.wsUrl = wsUrl;
    this.onClose = onClose;
    this.ws = null;
    this.ready = false;
    this.seq = 1;
    this.closed = false;
  }

  connect() {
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
          this.inject();
          resolve(true);
        });

        ws.addEventListener('message', (ev) => {
          try {
            const msg = JSON.parse(String(ev.data || ''));
            if (msg.method === 'Page.loadEventFired' || msg.method === 'Runtime.executionContextCreated') {
              this.inject();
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

  inject() {
    if (!clientCode || !spriteUris.sit) return;
    this.send('Page.enable');
    this.send('Runtime.evaluate', { expression: clientCode, silent: true });
    this.send('Runtime.evaluate', {
      expression: `window.__agGeminiCatgirl&&window.__agGeminiCatgirl.mount(${JSON.stringify(spriteUris)})`,
      silent: true,
    });
  }

  teardownDom() {
    this.send('Runtime.evaluate', {
      expression: 'window.__agGeminiCatgirl&&window.__agGeminiCatgirl.destroy()',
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
      const sess = new PageSession(t.id, t.webSocketDebuggerUrl, (closedId) => {
        sessions.delete(closedId);
        writeStateSnapshot();
      });
      sessions.set(t.id, sess);
      changed = true;
      await sess.connect();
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
  removePidLock();
  setTimeout(() => process.exit(0), 120);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

writePidLock();
loadAssets();
syncTargets();
setInterval(syncTargets, 3000);

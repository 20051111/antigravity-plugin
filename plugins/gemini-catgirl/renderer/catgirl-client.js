// Gemini Catgirl Desktop Pet Renderer Client v0.2.0
// - 5 HD sprites: sit (cheek-poke), magic (twirling Gemini star), sleep (cozy chin-rest nap),
//   lift (50% mid-lift in-between cel), dangle (lifted with 6-part independent physics)
// - Crisp 2D cel transition (sit -> lift -> dangle & reverse) with ZERO ghostly double-legs
// - Natural human-like attentive typing lean (zero gummy squashing) + occasional sitting leg swings
// - Upper-body-only hitbox (legs never block composer buttons) + auto-yield on composer popups
(function () {
  'use strict';
  if (window.__agGeminiCatgirl && window.__agGeminiCatgirl.__v === '0.6.1') return;
  try { window.__agGeminiCatgirl?.destroy?.(); } catch {}

  const VERSION = '0.6.1';
  const SEAT_RATIO = 0.565;
  const STYLE_ID = 'ag-gemcat-style';
  const ROOT_ID = 'ag-gemcat-root';
  const MENU_ID = 'ag-gemcat-menu';
  const STORE_KEY = 'ag-gemcat:prefs-v1';
  const COMPOSER_SEL = '.surface-composer-card, [data-testid="agent-input-box"], #antigravity\\.agentSidePanelInputBox';
  const INPUT_SEL = '[contenteditable="true"], [contenteditable=""], [data-lexical-editor], textarea, input, [role="textbox"]';
  const OVERLAY_MENU_SEL = '[role="menu"], [role="listbox"], [data-radix-popper-content-wrapper], .agy-overlay, .agy-fastpick, #ag-prism-periodic-picker-root, [data-ag-prism-omni-owned="1"]';

  const DEFAULT_PREFS = {
    height: 148,
    xRatio: 0.72,
    facing: 1,
    hidden: false,
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return { ...DEFAULT_PREFS };
      const parsed = JSON.parse(raw);
      return {
        height: clamp(Number(parsed.height) || DEFAULT_PREFS.height, 84, 240),
        xRatio: clamp(Number.isFinite(parsed.xRatio) ? parsed.xRatio : DEFAULT_PREFS.xRatio, 0.03, 0.92),
        facing: parsed.facing === -1 ? -1 : 1,
        hidden: Boolean(parsed.hidden),
      };
    } catch {
      return { ...DEFAULT_PREFS };
    }
  }

  function savePrefs(p) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch {}
  }

  const CSS_TEXT = `
#${ROOT_ID} {
  position: fixed;
  left: 0;
  top: 0;
  z-index: 22;
  pointer-events: none;
  user-select: none;
  -webkit-user-select: none;
  contain: layout style;
}
#${ROOT_ID}.is-elevated {
  z-index: 99980 !important;
}
#${ROOT_ID}.is-hidden { display: none !important; }
.ag-gemcat-actor {
  position: fixed;
  left: 0;
  top: 0;
  pointer-events: none;
  touch-action: none;
  transform-origin: 50% 56%;
  will-change: transform, opacity;
  transition: opacity 180ms ease;
}
.ag-gemcat-actor.is-yielded {
  opacity: 0 !important;
  pointer-events: none !important;
}
.ag-gemcat-actor.is-yielded .ag-gemcat-hitbox {
  pointer-events: none !important;
}
.ag-gemcat-hitbox {
  position: absolute;
  left: 16%;
  top: 4%;
  width: 68%;
  height: 52%;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}
.ag-gemcat-actor.is-dragging .ag-gemcat-hitbox {
  cursor: grabbing;
  height: 92%;
}
.ag-gemcat-actor.is-dragging { transform-origin: 50% 22%; }
.ag-gemcat-actor.is-airborne { transform-origin: 50% 22%; }
.ag-gemcat-body {
  position: relative;
  display: block;
  transform-origin: 50% 56%;
  animation: ag-gemcat-breathe 4.4s ease-in-out infinite;
  transition: transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
}
.ag-gemcat-actor.is-dragging .ag-gemcat-body,
.ag-gemcat-actor.is-airborne .ag-gemcat-body,
.ag-gemcat-actor.is-cel .ag-gemcat-body {
  animation: none;
}
/* Typing & tilt are now handled via neck-only head rotation on Canvas2D (body & legs stay 100% grounded!) */
.ag-gemcat-actor.is-dozing .ag-gemcat-body {
  animation: ag-gemcat-doze 5.8s ease-in-out infinite;
  filter: brightness(0.95);
}
.ag-gemcat-actor.is-settle .ag-gemcat-body {
  animation: ag-gemcat-settle 240ms ease-out 1;
}
.ag-gemcat-actor.is-pet .ag-gemcat-body {
  animation: ag-gemcat-pet 680ms ease-in-out infinite;
}
.ag-gemcat-actor.is-happy .ag-gemcat-body {
  animation: ag-gemcat-happy 420ms cubic-bezier(0.22, 1, 0.36, 1) 1;
}
.ag-gemcat-actor.is-tilt .ag-gemcat-body {
  animation: ag-gemcat-tilt 720ms ease-in-out 1;
}
.ag-gemcat-img {
  position: relative;
  z-index: 1;
  display: block;
  width: auto;
  height: var(--ag-gemcat-h, 148px);
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
  filter: drop-shadow(0 3px 8px rgba(10, 14, 24, 0.48));
  transition: filter 220ms ease;
}
.ag-gemcat-actor:hover .ag-gemcat-img {
  filter: drop-shadow(0 4px 10px rgba(10, 14, 24, 0.58));
}
/* Album-dyed ambient halo: strictly clipped ABOVE the composer top border (0..56%) so it NEVER stains the input box! */
.ag-gemcat-aura {
  position: absolute;
  left: -8%;
  top: -6%;
  width: 116%;
  height: 62%;
  pointer-events: none;
  overflow: hidden;
  z-index: 0;
  transition: opacity 260ms ease;
}
.ag-gemcat-aura::before {
  content: "";
  position: absolute;
  left: 50%;
  bottom: -18%;
  width: 82%;
  height: 92%;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(ellipse at 50% 62%,
    rgba(var(--ag-gemcat-glow, 167, 139, 250), var(--ag-gemcat-glow-a, 0.34)) 0%,
    rgba(var(--ag-gemcat-glow, 139, 92, 246), calc(var(--ag-gemcat-glow-a, 0.34) * 0.45)) 42%,
    transparent 74%);
  filter: blur(8px);
}
.ag-gemcat-actor.is-dragging .ag-gemcat-aura,
.ag-gemcat-actor.is-airborne .ag-gemcat-aura {
  opacity: 0;
}
.ag-gemcat-shadow {
  position: absolute;
  left: 50%;
  top: 56%;
  width: 72%;
  height: 5px;
  transform: translateX(-50%);
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(8, 10, 18, 0.42) 0%, rgba(8, 10, 18, 0) 76%);
  pointer-events: none;
  transition: opacity 160ms ease;
}
.ag-gemcat-song-pill {
  position: absolute;
  left: 50%;
  top: -18px;
  transform: translateX(-50%) translateY(4px);
  max-width: 190px;
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(16, 20, 32, 0.86);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  border: 1px solid rgba(var(--ag-gemcat-glow, 167, 139, 250), 0.45);
  color: #e2e8f0;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 10.5px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  opacity: 0;
  transition: opacity 220ms ease, transform 220ms cubic-bezier(0.22, 1, 0.36, 1);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
}
.ag-gemcat-song-pill.is-visible {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
}
.ag-gemcat-toast {
  position: absolute;
  left: 50%;
  top: -30px;
  transform: translateX(-50%) translateY(6px) scale(0.96);
  max-width: 240px;
  padding: 5px 11px;
  border-radius: 12px;
  background: rgba(15, 19, 32, 0.90);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(196, 181, 253, 0.45);
  color: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 11px;
  font-weight: 500;
  line-height: 1.35;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  opacity: 0;
  z-index: 6;
  transition: opacity 260ms ease, transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42), 0 0 12px rgba(167, 139, 250, 0.22);
}
.ag-gemcat-toast.is-visible {
  opacity: 1;
  transform: translateX(-50%) translateY(0) scale(1);
}
.ag-gemcat-actor.is-dragging .ag-gemcat-shadow,
.ag-gemcat-actor.is-airborne .ag-gemcat-shadow {
  opacity: 0 !important;
}
.ag-gemcat-fx {
  position: absolute;
  inset: -24px -18px 0 -18px;
  pointer-events: none;
  overflow: visible;
}
.ag-gemcat-spark {
  position: absolute;
  font-size: 13px;
  line-height: 1;
  font-weight: 700;
  pointer-events: none;
  text-shadow: 0 1px 6px rgba(139, 92, 246, 0.65);
  animation: ag-gemcat-float-up 950ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-gemcat-spark.is-bang {
  font-size: 22px;
  font-weight: 900;
  text-shadow: 0 2px 10px rgba(244, 63, 94, 0.72), 0 0 2px rgba(15, 23, 42, 0.9);
  animation: ag-gemcat-bang-pop 1550ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}
.ag-gemcat-zzz {
  position: absolute;
  right: 12%;
  top: 4%;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #c4b5fd;
  text-shadow: 0 1px 6px rgba(15, 23, 42, 0.8);
  pointer-events: none;
  opacity: 0;
  transition: opacity 260ms ease;
}
.ag-gemcat-actor.is-dozing .ag-gemcat-zzz {
  opacity: 1;
  animation: ag-gemcat-zzz-drift 2.4s ease-in-out infinite;
}
#${MENU_ID} {
  position: fixed;
  z-index: 99999;
  min-width: 152px;
  padding: 6px;
  border-radius: 12px;
  background: rgba(18, 22, 34, 0.92);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border: 1px solid rgba(167, 139, 250, 0.28);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  color: #e2e8f0;
  font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 12px;
  display: none;
}
#${MENU_ID}.is-open { display: block; }
.ag-gemcat-menu-title {
  padding: 4px 8px 6px;
  font-size: 11px;
  font-weight: 600;
  color: #c4b5fd;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  margin-bottom: 4px;
}
.ag-gemcat-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 6px 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #e2e8f0;
  font-size: 12px;
  cursor: pointer;
  text-align: left;
}
.ag-gemcat-menu-item:hover {
  background: rgba(167, 139, 250, 0.18);
  color: #ffffff;
}
.ag-gemcat-menu-row {
  display: flex;
  gap: 4px;
  padding: 4px 4px 6px;
}
.ag-gemcat-size-btn {
  flex: 1;
  padding: 4px 0;
  border: 1px solid rgba(167, 139, 250, 0.25);
  border-radius: 6px;
  background: rgba(167, 139, 250, 0.08);
  color: #cbd5e1;
  font-size: 11px;
  cursor: pointer;
}
.ag-gemcat-size-btn:hover,
.ag-gemcat-size-btn.is-active {
  background: rgba(167, 139, 250, 0.3);
  border-color: rgba(196, 181, 253, 0.65);
  color: #ffffff;
}
@keyframes ag-gemcat-breathe {
  0%, 100% { transform: translate3d(0, 0, 0); }
  50% { transform: translate3d(0, -1.8px, 0); }
}
@keyframes ag-gemcat-doze {
  0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); }
  50% { transform: translate3d(0, 1.5px, 0) rotate(1.4deg); }
}
@keyframes ag-gemcat-settle {
  0% { transform: translate3d(0, 3px, 0); }
  100% { transform: translate3d(0, 0, 0); }
}
@keyframes ag-gemcat-pet {
  0%, 100% { transform: rotate(-1.8deg); }
  50% { transform: rotate(1.8deg); }
}
@keyframes ag-gemcat-happy {
  0% { transform: translate3d(0, 0, 0); }
  45% { transform: translate3d(0, -7px, 0) rotate(1.5deg); }
  100% { transform: translate3d(0, 0, 0); }
}
@keyframes ag-gemcat-tilt {
  0%, 100% { transform: rotate(0deg); }
  30%, 70% { transform: rotate(-4.5deg); }
}
@keyframes ag-gemcat-float-up {
  0% { transform: translate3d(0, 0, 0) scale(0.7); opacity: 0; }
  20% { opacity: 1; }
  100% { transform: translate3d(var(--ag-dx, 0px), -34px, 0) scale(1.1); opacity: 0; }
}
@keyframes ag-gemcat-bang-pop {
  0% { transform: translate3d(0, 4px, 0) scale(0.35) rotate(-10deg); opacity: 0; }
  14% { transform: translate3d(0, -10px, 0) scale(1.28) rotate(6deg); opacity: 1; }
  28% { transform: translate3d(0, -12px, 0) scale(1.02) rotate(-2deg); opacity: 1; }
  72% { transform: translate3d(var(--ag-dx, 6px), -18px, 0) scale(1.04) rotate(2deg); opacity: 1; }
  100% { transform: translate3d(var(--ag-dx, 10px), -32px, 0) scale(0.92) rotate(0deg); opacity: 0; }
}
@keyframes ag-gemcat-zzz-drift {
  0%, 100% { transform: translate3d(0, 0, 0); opacity: 0.55; }
  50% { transform: translate3d(4px, -6px, 0); opacity: 1; }
}
`;

  function markOwned(el) {
    el.setAttribute('data-ag-owned', '1');
    el.setAttribute('translate', 'no');
    el.setAttribute('data-no-translate', 'true');
    el.setAttribute('data-ag-no-i18n', '');
    return el;
  }

  async function decodePngToOffscreen(dataUri) {
    if (!dataUri) return null;
    const b64 = dataUri.includes(',') ? dataUri.slice(dataUri.indexOf(',') + 1) : dataUri;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);

    const view = new DataView(bytes.buffer);
    let pos = 8;
    let width = 0, height = 0, bitDepth = 8, colorType = 6;
    const idats = [];
    let totalIdat = 0;
    while (pos + 8 <= bytes.length) {
      const len = view.getUint32(pos);
      const type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      const dataStart = pos + 8;
      if (type === 'IHDR') {
        width = view.getUint32(dataStart);
        height = view.getUint32(dataStart + 4);
        bitDepth = bytes[dataStart + 8];
        colorType = bytes[dataStart + 9];
      } else if (type === 'IDAT') {
        idats.push(bytes.subarray(dataStart, dataStart + len));
        totalIdat += len;
      } else if (type === 'IEND') {
        break;
      }
      pos = dataStart + len + 4;
    }
    if (!width || !height || bitDepth !== 8 || (colorType !== 6 && colorType !== 2)) return null;

    const compressed = new Uint8Array(totalIdat);
    let offset = 0;
    for (const chunk of idats) { compressed.set(chunk, offset); offset += chunk.length; }

    const ds = new DecompressionStream('deflate');
    const writer = ds.writable.getWriter();
    writer.write(compressed);
    writer.close();
    const raw = new Uint8Array(await new Response(ds.readable).arrayBuffer());

    const bpp = colorType === 6 ? 4 : 3;
    const stride = width * bpp;
    const recon = new Uint8Array(height * stride);
    const paeth = (a, b, c) => {
      const p = a + b - c;
      const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    };

    for (let y = 0; y < height; y++) {
      const f = raw[y * (stride + 1)];
      const rowIn = y * (stride + 1) + 1;
      const rowOut = y * stride;
      for (let i = 0; i < stride; i++) {
        const x = raw[rowIn + i];
        const a = i >= bpp ? recon[rowOut + i - bpp] : 0;
        const b = y > 0 ? recon[rowOut - stride + i] : 0;
        const c = y > 0 && i >= bpp ? recon[rowOut - stride + i - bpp] : 0;
        let v = x;
        if (f === 1) v = (x + a) & 255;
        else if (f === 2) v = (x + b) & 255;
        else if (f === 3) v = (x + ((a + b) >> 1)) & 255;
        else if (f === 4) v = (x + paeth(a, b, c)) & 255;
        recon[rowOut + i] = v;
      }
    }

    let rgba = recon;
    if (bpp === 3) {
      rgba = new Uint8Array(width * height * 4);
      for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
        rgba[j] = recon[i]; rgba[j + 1] = recon[i + 1]; rgba[j + 2] = recon[i + 2]; rgba[j + 3] = 255;
      }
    }

    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const ctx = off.getContext('2d');
    if (!ctx) return null;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), width, height), 0, 0);
    return off;
  }

  function buildDangleParts(src) {
    if (!src) return null;
    const w = src.width, h = src.height;
    const makeLayer = (clipFn) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.save(); clipFn(ctx, w, h); ctx.clip(); ctx.drawImage(src, 0, 0); ctx.restore();
      return c;
    };
    const skirtY = h * 0.545;
    const legSplitX = w * 0.495;
    const leftEdgeX = w * 0.30;
    const rightEdgeX = w * 0.70;
    return {
      w, h,
      core: makeLayer((ctx) => {
        ctx.beginPath();
        ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, h * 0.25);
        ctx.lineTo(rightEdgeX + w * 0.04, h * 0.25);
        ctx.lineTo(rightEdgeX + w * 0.04, skirtY + h * 0.015);
        ctx.lineTo(leftEdgeX - w * 0.04, skirtY + h * 0.015);
        ctx.lineTo(leftEdgeX - w * 0.04, h * 0.25);
        ctx.lineTo(0, h * 0.25); ctx.closePath();
      }),
      hairL: makeLayer((ctx) => { ctx.beginPath(); ctx.rect(0, h * 0.24, leftEdgeX + w * 0.02, h * 0.54); }),
      hairR: makeLayer((ctx) => { ctx.beginPath(); ctx.rect(rightEdgeX - w * 0.02, h * 0.22, w - (rightEdgeX - w * 0.02), h * 0.56); }),
      tail: makeLayer((ctx) => { ctx.beginPath(); ctx.rect(w * 0.14, h * 0.62, w * 0.24, h * 0.24); }),
      legL: makeLayer((ctx) => { ctx.beginPath(); ctx.rect(w * 0.34, skirtY - h * 0.015, legSplitX - w * 0.34, h - (skirtY - h * 0.015)); }),
      legR: makeLayer((ctx) => { ctx.beginPath(); ctx.rect(legSplitX, skirtY - h * 0.015, w * 0.72 - legSplitX, h - (skirtY - h * 0.015)); }),
      pivots: {
        hairL: { x: leftEdgeX, y: h * 0.28 },
        hairR: { x: rightEdgeX, y: h * 0.26 },
        tail: { x: w * 0.42, y: h * 0.62 },
        legL: { x: w * 0.425, y: h * 0.515 },
        legR: { x: w * 0.555, y: h * 0.515 },
      },
    };
  }

  function buildSitParts(src) {
    if (!src) return null;
    const w = src.width, h = src.height;
    const makeLayer = (clipFn) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.save(); clipFn(ctx, w, h); ctx.clip(); ctx.drawImage(src, 0, 0); ctx.restore();
      return c;
    };
    const kneeY = h * 0.615;
    const splitTopX = w * 0.405;
    const splitBotX = w * 0.415;
    const neckY = h * 0.255;
    return {
      w, h,
      // Head + cat ears + hair bun (rotates gently around neck on typing / ?)
      head: makeLayer((ctx) => {
        ctx.beginPath();
        ctx.ellipse(w * 0.50, h * 0.13, w * 0.16, h * 0.135, 0, 0, Math.PI * 2);
      }),
      // Body excluding head ellipse (stays 100% grounded on the composer border!)
      torso: makeLayer((ctx) => {
        ctx.beginPath();
        ctx.rect(0, 0, w, kneeY + h * 0.012);
        ctx.ellipse(w * 0.50, h * 0.13, w * 0.145, h * 0.122, 0, 0, Math.PI * 2, true);
      }),
      upper: makeLayer((ctx) => { ctx.beginPath(); ctx.rect(0, 0, w, kneeY + h * 0.012); }),
      calfL: makeLayer((ctx) => {
        ctx.beginPath();
        ctx.moveTo(0, kneeY - h * 0.015); ctx.lineTo(splitTopX, kneeY - h * 0.015);
        ctx.lineTo(splitBotX, h); ctx.lineTo(0, h); ctx.closePath();
      }),
      calfR: makeLayer((ctx) => {
        ctx.beginPath();
        ctx.moveTo(splitTopX, kneeY - h * 0.015); ctx.lineTo(w, kneeY - h * 0.015);
        ctx.lineTo(w, h); ctx.lineTo(splitBotX, h); ctx.closePath();
      }),
      pivots: {
        neck: { x: w * 0.50, y: neckY },
        calfL: { x: w * 0.37, y: h * 0.60 },
        calfR: { x: w * 0.435, y: h * 0.61 },
      },
    };
  }

  let prefs = loadPrefs();
  let mounted = false;
  let spriteKey = '';

  const sprites = { sit: null, magic: null, peace: null, paw: null, hair: null, conductor: null, sleep: null, lift: null, dangle: null };
  const sitPartsMap = { sit: null, magic: null, peace: null, paw: null, hair: null, conductor: null, sleep: null };
  let dangleParts = null;

  const STAGE_W = 580;
  const STAGE_H = 620;

  // Current visual cel mode: 'sit' | 'lift' | 'dangle'
  // Sitting expression variant: 'sit' | 'magic' | 'peace' | 'paw' | 'conductor' | 'sleep'
  let celMode = 'sit';
  let sitVariant = 'sit';
  let prevSitVariant = 'sit';
  let varBlend = 1;
  let varBlendRafId = 0;
  let activeGesture = null; // 'magic' | 'peace' | 'paw' | 'conductor' | null
  let gestureUntil = 0;
  let nextIdleGestureAt = performance.now() + 9000;
  let celTimer = 0;

  // Music Aurora linkage state (runs ONLY while Music Aurora is actively playing!)
  let musicPlaying = false;
  let musicTitle = '';
  let musicArtist = '';
  let musicColors = ['#a78bfa', '#60a5fa', '#f472b6'];
  let musicPhase = 0;
  let musicEnergySmooth = 0.35;
  let musicRafId = 0;
  let lastChorusNoteAt = 0;
  let lastSoftHairAt = 0;
  let typingActive = false;
  let songPillEl = null;
  let songHoverTimer = 0;
  let toastEl = null;
  let toastTimer = 0;

  // Keyword / paste / care / jealousy / species / hourly chime states
  let lastKeywordFxAt = 0;
  let lastPasteFxAt = 0;
  let sessionActiveStartAt = performance.now();
  let lastCareRemindAt = 0;
  let lastChimeHourKey = '';
  let buddyClickCount = 0;
  let lastBuddyClickAt = 0;
  let nextSpeciesFxAt = 0;
  let speciesReplyTimer = 0;

  // Manual track switch conductor baton animation
  let conductorAnim = { active: false, start: 0, dur: 2000 };
  let conductorRafId = 0;

  // Neck-only head tilt spring (so typing / ? only tilts her head, NOT her whole body!)
  let headAngle = 0;
  let headVel = 0;
  let headTarget = 0;
  let headRafId = 0;

  // Smooth animated turn-around (visualFlip eases +1 <-> -1 over 220ms instead of instant snap!)
  let visualFlip = prefs.facing === -1 ? -1 : 1;
  let flipRafId = 0;
  let lastAutoTurnAt = 0;
  let lastKnownCaretX = null;

  function readTypingCaretX(target = null) {
    try {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const node = sel.anchorNode;
        const el = node && node.nodeType === 1 ? node : node?.parentElement;
        if (el && el.closest?.(INPUT_SEL)) {
          const range = sel.getRangeAt(0).cloneRange();
          range.collapse(true);
          const rects = range.getClientRects();
          if (rects && rects.length > 0 && rects[0].left > 0) {
            lastKnownCaretX = rects[0].left;
            return lastKnownCaretX;
          }
          const r = range.getBoundingClientRect();
          if (r && r.left > 0) {
            lastKnownCaretX = r.left;
            return lastKnownCaretX;
          }
        }
      }
    } catch {}
    try {
      const fallbackEl = target || document.querySelector(`${COMPOSER_SEL} ${INPUT_SEL}`);
      const r = fallbackEl?.getBoundingClientRect?.();
      if (r && r.width > 0) {
        if (lastKnownCaretX !== null && lastKnownCaretX >= r.left && lastKnownCaretX <= r.right) {
          return lastKnownCaretX;
        }
        return r.left + 12;
      }
    } catch {}
    return lastKnownCaretX;
  }

  function gazeTowardCaret(target = null, force = false) {
    if (!mounted || prefs.hidden || dragging || airborne || dozing || yielded) return;
    const caretX = readTypingCaretX(target);
    if (caretX === null) return;
    const now = performance.now();
    if (!force && now - lastAutoTurnAt < 450) return;
    const { w } = getDisplaySize();
    const cx = baseX + w * 0.5;
    const dx = caretX - cx;
    // Original pose (facing=1) gazes left; mirrored (facing=-1) gazes right
    if (dx < -36 && prefs.facing !== 1) {
      lastAutoTurnAt = now;
      animateFlipTo(1, false);
    } else if (dx > 36 && prefs.facing !== -1) {
      lastAutoTurnAt = now;
      animateFlipTo(-1, false);
    }
  }

  // Sitting idle leg-swing bout (0fps when resting)
  let sitSwing = { active: false, start: 0, dur: 0, ampL: 0, ampR: 0, speed: 0, phase: 0 };
  let sitSwingRafId = 0;
  let nextSitSwingAt = performance.now() + 3000;
  let sitAngleL = 0;
  let sitAngleR = 0;

  let rootEl = null;
  let actorEl = null;
  let bodyEl = null;
  let imgEl = null;
  let hitboxEl = null;
  let fxEl = null;
  let menuEl = null;
  let styleEl = null;
  let yielded = false;
  let hasInitialPerch = false;

  let baseX = 120;
  let baseY = 400;
  let offY = 0;
  let vx = 0;
  let vy = 0;
  let rot = 0;

  const partsPhys = {
    legL: { a: 0, v: 0, k: 0.115, d: 0.87, gain: 0.022, maxA: 0.34 },
    legR: { a: 0, v: 0, k: 0.158, d: 0.84, gain: 0.026, maxA: 0.38 },
    tail: { a: 0, v: 0, k: 0.072, d: 0.89, gain: 0.036, maxA: 0.50 },
    hairL: { a: 0, v: 0, k: 0.095, d: 0.86, gain: 0.030, maxA: 0.36 },
    hairR: { a: 0, v: 0, k: 0.088, d: 0.85, gain: 0.032, maxA: 0.38 },
  };

  let dragging = false;
  let airborne = false;
  let pokeCount = 0;
  let lastPokeAt = 0;
  let lastActivityAt = performance.now();
  let dozing = false;
  let rafId = 0;
  let dragRafId = 0;
  let anchorTimer = 0;
  let stateTimer = 0;
  let typingTimer = 0;
  let petHeartTimer = 0;
  const cleanups = [];

  function stepPartsPhysics(dt, velX, velY, now) {
    const flip = prefs.facing === -1 ? -1 : 1;
    const localVx = velX * flip;
    const absVy = clamp(velY, -14, 14);
    const wagTail = Math.sin(now * 0.0055) * 0.09;
    const kickL = Math.sin(now * 0.0042) * 0.028;
    const kickR = Math.sin(now * 0.0049 + 1.4) * 0.035;
    const breezeL = Math.sin(now * 0.0038 + 0.5) * 0.024;
    const breezeR = Math.sin(now * 0.0041 + 2.1) * 0.026;

    const targets = {
      legL: clamp(localVx * partsPhys.legL.gain + kickL + absVy * 0.003, -partsPhys.legL.maxA, partsPhys.legL.maxA),
      legR: clamp(localVx * partsPhys.legR.gain + kickR - absVy * 0.004, -partsPhys.legR.maxA, partsPhys.legR.maxA),
      tail: clamp(localVx * partsPhys.tail.gain + wagTail + absVy * 0.008, -partsPhys.tail.maxA, partsPhys.tail.maxA),
      hairL: clamp(localVx * partsPhys.hairL.gain + breezeL + absVy * 0.006, -partsPhys.hairL.maxA, partsPhys.hairL.maxA),
      hairR: clamp(localVx * partsPhys.hairR.gain + breezeR - absVy * 0.006, -partsPhys.hairR.maxA, partsPhys.hairR.maxA),
    };
    for (const key of Object.keys(partsPhys)) {
      const p = partsPhys[key];
      p.v = (p.v + (targets[key] - p.a) * p.k * dt) * Math.pow(p.d, dt);
      p.a = clamp(p.a + p.v * dt, -p.maxA * 1.2, p.maxA * 1.2);
    }
  }

  function resetPartsPhysics() {
    for (const p of Object.values(partsPhys)) { p.a = 0; p.v = 0; }
  }

  function drawRotatedPart(ctx, canvas, ox, oy, pivotX, pivotY, angle) {
    ctx.save();
    ctx.translate(ox + pivotX, oy + pivotY);
    ctx.rotate(angle);
    ctx.drawImage(canvas, -pivotX, -pivotY);
    ctx.restore();
  }

  // Fluffy wavy hair renderer: root stays anchored, mid-strands bend in a curve,
  // fluffy curls ripple with a traveling wave, fan outward with air resistance,
  // and buoy slightly upward when falling!
  function drawFluffyHair(ctx, canvas, side, angle, angVel, velY, now) {
    const w = canvas.width;
    const h = canvas.height;
    const rootY = Math.floor(h * 0.22);
    const tipY = Math.ceil(h * 0.78);
    const span = Math.max(1, tipY - rootY);
    const stripH = 5;
    // Outward direction: -1 for left hair wing, +1 for right hair wing
    const outDir = side === 'L' ? -1 : 1;
    const phase = side === 'L' ? 0 : 1.9;
    // Airy puff volume: swells outward when moving fast or falling
    const speedEnergy = clamp(Math.abs(angle) * 28 + Math.abs(angVel) * 95 + Math.max(0, velY) * 1.4, 0, 22);
    const fallLift = clamp(Math.max(0, velY) * 1.55, 0, 18);
    const waveAmp = 2.0 + clamp(Math.abs(angVel) * 65 + Math.abs(angle) * 10, 0, 9);

    for (let sy = rootY; sy < tipY; sy += stripH) {
      const sh = Math.min(stripH, tipY - sy);
      const t = clamp((sy - rootY) / span, 0, 1);
      const tCurv = Math.pow(t, 1.65);
      // Curved pendulum lag (not a stiff board!)
      const bendX = -angle * 108 * tCurv;
      // Airy outward puff so curls bloom/separate with volume
      const puffX = outDir * speedEnergy * Math.pow(t, 1.25) * 0.65;
      // Traveling curl wave from root -> fluffy tips
      const waveX = Math.sin(t * 4.4 - now * 0.0085 + phase) * waveAmp * t * t;
      // Upward buoyancy on hair tips when dropping down
      const liftY = -fallLift * Math.pow(t, 1.45) - Math.abs(angle) * 10 * t * t;
      // Slight horizontal fluff expansion on lower curls
      const fluffScale = 1 + (speedEnergy * 0.0032) * t;
      const anchorX = side === 'L' ? w * 0.30 : w * 0.70;
      const dx = bendX + puffX + waveX;
      const dy = sy + liftY;

      ctx.save();
      ctx.translate(anchorX + dx, dy);
      ctx.scale(fluffScale, 1);
      ctx.drawImage(canvas, 0, sy, w, sh, -anchorX, 0, w, sh + 0.75);
      ctx.restore();
    }
  }

  function isAgentStreaming() {
    const html = document.documentElement;
    if (html && html.getAttribute('data-ag-cs-stream-active') === '1') return true;
    return Boolean(document.querySelector('[data-testid="stop-button"], button[aria-label*="Stop" i], button[aria-label*="停止"]'));
  }

  function setHeadTilt(targetRad) {
    headTarget = targetRad;
    if (headRafId) return;
    let lastT = performance.now();
    const step = (now) => {
      if (!mounted) { headRafId = 0; return; }
      const dt = Math.min(32, Math.max(8, now - lastT)) / 16.67;
      lastT = now;
      headVel = (headVel + (headTarget - headAngle) * 0.14 * dt) * Math.pow(0.78, dt);
      headAngle += headVel * dt;
      if (celMode === 'sit') renderFrame();
      if (Math.abs(headTarget - headAngle) < 0.0015 && Math.abs(headVel) < 0.0015) {
        headAngle = headTarget;
        headVel = 0;
        headRafId = 0;
        if (celMode === 'sit') renderFrame();
        return;
      }
      headRafId = requestAnimationFrame(step);
    };
    headRafId = requestAnimationFrame(step);
  }

  function transitionSitVariant(nextVar) {
    if (nextVar === sitVariant) return;
    prevSitVariant = sitVariant;
    sitVariant = nextVar;
    varBlend = 0;
    if (varBlendRafId) cancelAnimationFrame(varBlendRafId);
    const start = performance.now();
    const dur = 150;
    const step = (now) => {
      if (!mounted || celMode !== 'sit') { varBlend = 1; varBlendRafId = 0; return; }
      varBlend = clamp((now - start) / dur, 0, 1);
      renderFrame();
      if (varBlend < 1) {
        varBlendRafId = requestAnimationFrame(step);
      } else {
        varBlendRafId = 0;
        prevSitVariant = sitVariant;
        renderFrame();
      }
    };
    varBlendRafId = requestAnimationFrame(step);
  }

  function drawSingleSitVariant(ctx, variantKey, alpha) {
    const cv = sprites[variantKey] || sprites.sit;
    if (!cv || alpha <= 0.005) return;
    const parts = sitPartsMap[variantKey] || sitPartsMap.sit;
    const ox = (STAGE_W - cv.width) * 0.5;
    const oy = 18;
    const hasLegSwing = Math.abs(sitAngleL) > 0.001 || Math.abs(sitAngleR) > 0.001;
    const hasHeadTilt = Math.abs(headAngle) > 0.001;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (parts && (hasLegSwing || hasHeadTilt)) {
      const { pivots } = parts;
      if (hasLegSwing) {
        drawRotatedPart(ctx, parts.calfL, ox, oy, pivots.calfL.x, pivots.calfL.y, sitAngleL);
        drawRotatedPart(ctx, parts.calfR, ox, oy, pivots.calfR.x, pivots.calfR.y, sitAngleR);
      } else {
        ctx.drawImage(parts.calfL, ox, oy);
        ctx.drawImage(parts.calfR, ox, oy);
      }
      if (hasHeadTilt) {
        ctx.drawImage(parts.torso, ox, oy);
        drawRotatedPart(ctx, parts.head, ox, oy, pivots.neck.x, pivots.neck.y, headAngle);
      } else {
        ctx.drawImage(parts.upper, ox, oy);
      }
    } else {
      ctx.drawImage(cv, ox, oy);
    }
    ctx.restore();
  }

  function resolveSitVariant() {
    if (dozing && sprites.sleep) return 'sleep';
    if (activeGesture && performance.now() < gestureUntil && sprites[activeGesture]) return activeGesture;
    if (isAgentStreaming() && sprites.magic) return 'magic';
    return 'sit';
  }

  function hexToRgbTriplet(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return '139, 92, 246';
    const n = parseInt(m[1], 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  }

  function applyMusicGlow(hex, energy = 0) {
    if (!actorEl) return;
    if (!musicPlaying) {
      actorEl.style.removeProperty('--ag-gemcat-glow');
      actorEl.style.removeProperty('--ag-gemcat-glow-a');
      actorEl.style.removeProperty('--ag-gemcat-blur');
      return;
    }
    actorEl.style.setProperty('--ag-gemcat-glow', hexToRgbTriplet(hex));
    actorEl.style.setProperty('--ag-gemcat-glow-a', (0.48 + clamp(energy, 0, 1) * 0.42).toFixed(3));
  }

  // Obsidian Prism two-way mascot bridge (non-invasive, works with or without Prism installed)
  let prismRigRef = null;
  let lastPrismBumpAt = 0;
  let lastPrismWhisperAt = 0;
  let lastPrismCheerAt = 0;
  let lastPrismPlayAt = 0;
  let lastPrismLiftWowAt = 0;
  let lastPrismDragLookAt = 0;
  let lastPrismCelebrateAt = 0;
  let nextPrismAutoFeedAt = 0;
  let prevStreamingActive = false;
  let prismDozeTimer = 0;
  let prismDozeFollowTimer = 0;
  let prismWhisperTimer = 0;
  let prismPlayEndTimer = 0;
  let prismCelebrateTimer = 0;
  let collisionRafId = 0;
  let collisionTargetX = null;
  let lastCollisionNudgeAt = 0;

  function syncLayerHost() {
    if (!rootEl) return;
    const elevated = dragging || airborne;
    rootEl.classList.toggle('is-elevated', elevated);
  }

  function getPrismMinSeparation() {
    const { w } = getDisplaySize();
    return clamp(Math.round(w * 0.26) + 30, 62, 92);
  }

  function stopCollisionSlide() {
    if (collisionRafId) {
      cancelAnimationFrame(collisionRafId);
      collisionRafId = 0;
    }
    collisionTargetX = null;
  }

  function startCollisionSlide(targetX) {
    collisionTargetX = targetX;
    if (collisionRafId) return;
    let lastT = performance.now();
    const step = (now) => {
      if (!mounted || dragging || airborne || prefs.hidden || collisionTargetX === null) {
        stopCollisionSlide();
        return;
      }
      const dt = Math.min(32, Math.max(8, now - lastT)) / 16.67;
      lastT = now;
      const diff = collisionTargetX - baseX;
      if (Math.abs(diff) < 0.8) {
        baseX = collisionTargetX;
        rot = 0;
        const comp = findActiveComposer();
        const { w } = getDisplaySize();
        if (comp) {
          const usableW = Math.max(20, comp.rect.width - w - 16);
          prefs.xRatio = clamp((baseX - (comp.rect.left + 8)) / usableW, 0.03, 0.92);
          savePrefs(prefs);
        }
        applyTransform();
        stopCollisionSlide();
        return;
      }
      const move = diff * Math.min(0.28 * dt, 0.45);
      baseX += move;
      rot = clamp(move * 0.45, -3.5, 3.5);
      applyTransform();
      collisionRafId = requestAnimationFrame(step);
    };
    collisionRafId = requestAnimationFrame(step);
  }

  function resolvePrismCollision(fromLanding = false) {
    if (!mounted || dragging || airborne || yielded || prefs.hidden || celMode !== 'sit') return false;
    const list = findPrismMascots();
    if (!list.length) return false;
    const { w, h } = getDisplaySize();
    const myCx = baseX + w * 0.5;
    const myCy = baseY + h * 0.48;
    const minSep = getPrismMinSeparation();

    // Only collide with mascots on the same horizontal composer bar
    const sameBar = list.filter((m) => Math.abs(m.cy - myCy) < 120);
    if (!sameBar.length) return false;

    let overlapMascot = null;
    let maxOverlap = 0;
    for (const m of sameBar) {
      const ov = minSep - Math.abs(m.cx - myCx);
      if (ov > maxOverlap) {
        maxOverlap = ov;
        overlapMascot = m;
      }
    }
    if (!overlapMascot || maxOverlap < (fromLanding ? 2 : 5)) return false;

    const comp = findActiveComposer();
    const minX = comp ? Math.max(4, comp.rect.left + 8) : 4;
    const maxX = comp ? Math.min(window.innerWidth - w - 4, comp.rect.right - w - 8) : window.innerWidth - w - 4;
    const prefDir = myCx >= overlapMascot.cx ? 1 : -1;

    const scoreCandidate = (candX) => {
      const cx = candX + w * 0.5;
      let penalty = 0;
      for (const m of sameBar) {
        const ov = minSep - Math.abs(m.cx - cx);
        if (ov > 0) penalty += ov * 10;
      }
      return penalty + Math.abs(candX - baseX) * 0.12;
    };

    const candidates = [
      clamp(overlapMascot.cx + prefDir * (minSep + 4) - w * 0.5, minX, maxX),
      clamp(overlapMascot.cx - prefDir * (minSep + 4) - w * 0.5, minX, maxX),
    ];
    // Also probe open gaps around other mascots if multiple buddies crowd the bar
    for (const m of sameBar) {
      candidates.push(clamp(m.cx + (minSep + 4) - w * 0.5, minX, maxX));
      candidates.push(clamp(m.cx - (minSep + 4) - w * 0.5, minX, maxX));
    }

    let bestX = baseX;
    let bestScore = Infinity;
    for (const cx of candidates) {
      const sc = scoreCandidate(cx);
      if (sc < bestScore) {
        bestScore = sc;
        bestX = cx;
      }
    }

    const now = performance.now();
    if (Math.abs(bestX - baseX) >= 3) {
      startCollisionSlide(bestX);
      if (fromLanding || (maxOverlap > 18 && now - lastCollisionNudgeAt > 2500)) {
        lastCollisionNudgeAt = now;
        animateFlipTo(overlapMascot.cx < bestX + w * 0.5 ? 1 : -1, false);
        if (fromLanding) {
          triggerGesture('paw', 1800);
          spawnFx('!', '#f472b6', 8, 8);
          pokePrismMascot(overlapMascot);
        } else {
          notifyPrismLookAtCatgirl();
        }
      }
      return true;
    }

    // Pinned against composer edge with no room to slide: gently poke buddy so it hops aside
    if (now - lastCollisionNudgeAt > 3000) {
      lastCollisionNudgeAt = now;
      pokePrismMascot(overlapMascot);
    }
    return false;
  }

  function showToast(text, durMs = 4800) {
    if (!toastEl || !text || prefs.hidden) return;
    clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.classList.add('is-visible');
    toastTimer = setTimeout(() => {
      toastEl?.classList.remove('is-visible');
    }, durMs);
  }

  const HOURLY_CHIME_LINES = [
    '零点钟声响啦，新的一天开始咯 ✨',
    '凌晨一点啦，猫猫都有点困了喵 🌙',
    '两点还在亮屏，眼睛要抗议啦 🌙',
    '深夜三点，全世界都睡着了，快去补觉吧 💤',
    '凌晨四点，再不睡就要看日出啦 🌌',
    '天边微微亮了，早起还是通宵呀 🌅',
    '早安！新的一天从伸个大懒腰开始 🌅',
    '早上七点，记得吃顿热乎乎的早饭 🥐',
    '八点啦，今天也要顺顺利利哦 ☀️',
    '九点开工！猫猫和小伙伴已就位 ✦',
    '上午十点，灵感正在加载中… ✨',
    '十一点啦，再坚持一会儿就能干饭咯 🍽️',
    '中午十二点！干饭时间到 🍱',
    '下午一点，吃饱了有点犯困，小憩一会吧 💤',
    '下午两点，活动一下肩膀重新满血 ✦',
    '三点几啦，来点下午茶和小甜点吧 🍩',
    '下午四点，眨眨眼看看远处放松一下 👀',
    '五点啦，收尾冲刺，胜利就在眼前 🚀',
    '傍晚六点，夕阳正好，准备收工喘口气 🌇',
    '晚上七点，晚饭吃了什么好吃的呀 🍜',
    '八点档，属于自己的悠闲时光 🎵',
    '晚上九点，思路还在线吗？慢慢来不着急 ✦',
    '十点啦，夜深了记得调低屏幕亮度 🌙',
    '十一点啦，早点洗漱钻被窝哦 🛌',
  ];

  function buildHourlyChimeText(hour) {
    const h = ((Number(hour) % 24) + 24) % 24;
    const hh = String(h).padStart(2, '0');
    return `⏰ ${hh}:00 · ${HOURLY_CHIME_LINES[h]}`;
  }

  function triggerHourlyChime(forcedHour = null) {
    if (!mounted || prefs.hidden || yielded) return;
    const d = new Date();
    const hour = Number.isInteger(forcedHour) ? forcedHour : d.getHours();
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}-${hour}`;
    if (forcedHour === null && key === lastChimeHourKey) return;
    lastChimeHourKey = key;
    const sym = hour === 12 ? '🍱' : hour === 18 ? '🌇' : (hour >= 22 || hour <= 4) ? '🌙' : '✦';
    showToast(buildHourlyChimeText(hour), 5600);
    if (celMode === 'sit' && !dragging && !airborne) {
      triggerConductorGesture();
      spawnFx(sym, '#fbbf24', 12, 6);
      if (findPrismMascots().length) callPrismDemo('salute');
    }
  }

  function checkHourlyChimeAndCare(now) {
    if (!mounted || prefs.hidden || yielded || dragging || airborne) return;
    const d = new Date();
    if (d.getMinutes() === 0 && d.getSeconds() <= 15) {
      triggerHourlyChime();
      return;
    }
    // Gentle care reminder after 50 min continuous activity or late night (01:00-05:00)
    const hour = d.getHours();
    const isLateNight = hour >= 1 && hour <= 5;
    const activeSpan = now - sessionActiveStartAt;
    const careInterval = isLateNight ? 45 * 60 * 1000 : 50 * 60 * 1000;
    if (!dozing && !isAgentStreaming() && activeSpan >= careInterval && now - lastCareRemindAt >= careInterval) {
      lastCareRemindAt = now;
      sessionActiveStartAt = now;
      const msg = isLateNight ? '🌙 熬夜辛苦啦，歇 5 分钟喝杯热茶吧~' : '☕ 已经专注好久啦，起来伸个懒腰吧~';
      showToast(msg, 5000);
      triggerGesture('paw', 2400);
      startSitSwingBout(2000);
      if (findPrismMascots().length) feedNearestPrismMascot('coffee');
    }
  }

  function handleBuddyJealousy(targetEl) {
    if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
    const now = performance.now();
    const rect = targetEl.getBoundingClientRect();
    const { w } = getDisplaySize();
    const myCx = baseX + w * 0.5;
    const buddyCx = rect.left + rect.width * 0.5;
    const dir = buddyCx < myCx ? 1 : -1;
    animateFlipTo(dir, false);
    if (now - lastBuddyClickAt > 12000) buddyClickCount = 0;
    buddyClickCount += 1;
    lastBuddyClickAt = now;
    if (buddyClickCount >= 3) {
      buddyClickCount = 0;
      markActivity();
      triggerGesture(Math.random() < 0.5 ? 'paw' : 'peace', 2600);
      startSitSwingBout(2200);
      spawnFx('✦', '#fbbf24', dir === 1 ? -12 : 12, 6);
      spawnFx('♥', '#f472b6', dir === 1 ? -4 : 4, 12);
      setHeadTilt(dir === 1 ? -0.09 : 0.09);
      setTimeout(() => { if (!typingActive) setHeadTilt(0); }, 900);
    } else {
      setHeadTilt(dir === 1 ? -0.08 : 0.08);
      spawnFx('?', '#c4b5fd', dir === 1 ? -10 : 10, 8);
      setTimeout(() => { if (!typingActive) setHeadTilt(0); }, 700);
    }
  }

  function maybeTriggerSpeciesReaction(now) {
    if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden || isAgentStreaming()) return;
    if (now < nextSpeciesFxAt) return;
    const list = findPrismMascots();
    const special = list.find((m) => {
      const id = String(m.id || '').toLowerCase();
      return id.startsWith('dragon') || id.startsWith('whale');
    });
    if (!special) {
      nextSpeciesFxAt = now + 35000;
      return;
    }
    nextSpeciesFxAt = now + 80000 + Math.random() * 55000;
    const id = String(special.id || '').toLowerCase();
    const { w } = getDisplaySize();
    const dir = special.cx < baseX + w * 0.5 ? 1 : -1;
    animateFlipTo(dir, false);
    clearTimeout(speciesReplyTimer);
    if (id.startsWith('dragon')) {
      if (!callPrismDemo('dragonFlame')) return;
      speciesReplyTimer = setTimeout(() => {
        if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
        triggerGesture('peace', 2200);
        spawnFx('✦', '#fb923c', dir === 1 ? -12 : 12, 8);
      }, 450);
    } else if (id.startsWith('whale')) {
      if (!callPrismDemo('whaleSpout')) return;
      speciesReplyTimer = setTimeout(() => {
        if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
        triggerGesture('hair', 2400);
        spawnFx('💧', '#38bdf8', dir === 1 ? -10 : 10, 6);
      }, 420);
    }
  }

  function hookPrismDualRig() {
    try {
      const mod = globalThis.__agDualMascotRig || window.__agDualMascotRig;
      if (!mod) return;
      for (const fnName of ['mountDualMascotStage', 'createDualMascotRig']) {
        if (typeof mod[fnName] !== 'function') continue;
        const flag = `__agGemcatWrapped_${fnName}`;
        if (!mod[flag]) {
          const orig = mod[fnName];
          mod[fnName] = function (...args) {
            const inst = orig.apply(this, args);
            if (inst) prismRigRef = inst;
            return inst;
          };
          mod[flag] = true;
        }
      }
    } catch {}
  }

  function callPrismDemo(kind) {
    try {
      if (prismRigRef && typeof prismRigRef.triggerDemo === 'function') {
        prismRigRef.triggerDemo(kind);
        return true;
      }
    } catch {}
    return false;
  }

  function findPrismMascots() {
    const out = [];
    try {
      const nodes = document.querySelectorAll('.ag-cs-dual-stage .ag-v2-mascot-actor[data-mascot-id]');
      for (const el of nodes) {
        if (!el || !el.isConnected) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 10 || r.height < 10) continue;
        out.push({ id: el.getAttribute('data-mascot-id'), el, cx: r.left + r.width * 0.5, cy: r.top + r.height * 0.5, rect: r });
      }
    } catch {}
    return out;
  }

  function findNearestPrismMascot() {
    const list = findPrismMascots();
    if (!list.length) return null;
    const { w } = getDisplaySize();
    const myCx = baseX + w * 0.5;
    let best = null, bestDist = Infinity;
    for (const m of list) {
      const d = Math.abs(m.cx - myCx);
      if (d < bestDist) { bestDist = d; best = { ...m, dist: d, dir: m.cx < myCx ? 1 : -1 }; }
    }
    return best;
  }

  function notifyPrismLookAtCatgirl() {
    try {
      if (!prismRigRef || typeof prismRigRef.notify !== 'function') return;
      const stage = document.querySelector('.ag-cs-dual-stage');
      if (!stage) return;
      const sr = stage.getBoundingClientRect();
      const { w } = getDisplaySize();
      prismRigRef.notify('ripple', { x: baseX + w * 0.5 - sr.left });
    } catch {}
  }

  function pokePrismMascot(m) {
    if (!m) return;
    try {
      if (prismRigRef && typeof prismRigRef.poke === 'function') {
        prismRigRef.poke(m.id);
        return;
      }
      // Fallback: synthetic click/pointer tap on the Prism actor DOM
      m.el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: m.cx, clientY: m.cy }));
      m.el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 1, clientX: m.cx, clientY: m.cy }));
    } catch {}
  }

  function pickAutoFeedItem() {
    const hour = new Date().getHours();
    const isLateNight = hour >= 22 || hour < 6;
    if (isLateNight) return Math.random() < 0.7 ? 'coffee' : 'donut';
    return Math.random() < 0.7 ? 'donut' : 'coffee';
  }

  function feedNearestPrismMascot(item = 'auto') {
    const m = findNearestPrismMascot();
    if (!m) return false;
    const chosen = item === 'auto' ? pickAutoFeedItem() : item;
    markActivity();
    animateFlipTo(m.dir, false);
    triggerGesture('magic', 2400);
    const dx = m.dir === 1 ? -14 : 14;
    spawnFx(chosen === 'coffee' ? '☕' : '🍩', chosen === 'coffee' ? '#f59e0b' : '#f472b6', dx, 10);
    spawnFx('✦', '#fbbf24', m.dir === 1 ? -6 : 6, 6);
    try {
      if (prismRigRef && typeof prismRigRef.feed === 'function') {
        prismRigRef.feed(m.id, chosen);
        return true;
      }
      // Fallback: Prism's right-click feeds a donut natively
      m.el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: m.cx, clientY: m.cy }));
      return true;
    } catch { return false; }
  }

  function triggerPrismCheer(force = false) {
    if (!mounted || prefs.hidden || yielded) return false;
    if (!findPrismMascots().length) return false;
    const now = performance.now();
    if (!force && now - lastPrismCheerAt < 45000) return false;
    lastPrismCheerAt = now;
    return callPrismDemo('cheer');
  }

  function schedulePrismContagiousDoze() {
    clearTimeout(prismDozeTimer);
    clearTimeout(prismDozeFollowTimer);
    prismDozeTimer = setTimeout(() => {
      if (!mounted || !dozing || prefs.hidden || yielded || isAgentStreaming()) return;
      if (!findPrismMascots().length) return;
      callPrismDemo('yawn');
      prismDozeFollowTimer = setTimeout(() => {
        if (!mounted || !dozing || prefs.hidden || yielded || isAgentStreaming()) return;
        if (!findPrismMascots().length) return;
        callPrismDemo('doze');
      }, 1400);
    }, 2500 + Math.random() * 1500);
  }

  function wakePrismFromDoze() {
    clearTimeout(prismDozeTimer);
    clearTimeout(prismDozeFollowTimer);
    if (findPrismMascots().length) callPrismDemo('wake');
  }

  function maybePlayWithPrismBuddy() {
    if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return false;
    const now = performance.now();
    if (now - lastPrismPlayAt < 50000) return false;
    const m = findNearestPrismMascot();
    if (!m) return false;
    lastPrismPlayAt = now;
    animateFlipTo(m.dir, false);
    const dx = m.dir === 1 ? -14 : 14;
    spawnFx('✦', '#fbbf24', dx, 8);
    const isCat = String(m.id || '').toLowerCase().startsWith('cat');
    callPrismDemo(isCat ? 'chaseDot' : 'butterfly');
    clearTimeout(prismPlayEndTimer);
    prismPlayEndTimer = setTimeout(() => {
      if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
      spawnFx(Math.random() < 0.5 ? '♥' : '♫', '#f472b6', m.dir === 1 ? -10 : 10, 10);
    }, 2800);
    return true;
  }

  function notifyPrismLiftWatch(initial = false) {
    if (!mounted || prefs.hidden || !prismRigRef) return;
    const now = performance.now();
    if (!initial && now - lastPrismDragLookAt <= 800) return;
    lastPrismDragLookAt = now;
    if (initial) {
      notifyPrismLookAtCatgirl();
      if (now - lastPrismLiftWowAt > 5000) {
        lastPrismLiftWowAt = now;
        callPrismDemo('wow');
      }
      return;
    }
    notifyPrismLookAtCatgirl();
  }

  function checkStreamEndCelebration() {
    const cur = isAgentStreaming();
    if (prevStreamingActive && !cur) {
      prevStreamingActive = false;
      const now = performance.now();
      if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
      if (now - lastPrismCelebrateAt < 4000) return;
      lastPrismCelebrateAt = now;
      clearTimeout(prismCelebrateTimer);
      prismCelebrateTimer = setTimeout(() => {
        if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden || isAgentStreaming()) return;
        markActivity();
        triggerGesture('peace', 2600);
        startSitSwingBout(2000);
        spawnFx('✦', '#fbbf24', -10, 8);
        spawnFx('♥', '#f472b6', 10, 10);
        const m = findNearestPrismMascot();
        if (m) {
          animateFlipTo(m.dir, false);
          callPrismDemo('salute');
        }
      }, 280);
      return;
    }
    prevStreamingActive = cur;
  }

  function checkPrismProximityInteraction(fromLanding = false) {
    if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
    if (resolvePrismCollision(fromLanding) && fromLanding) return;
    const m = findNearestPrismMascot();
    if (!m) return;
    const now = performance.now();
    const minSep = getPrismMinSeparation();
    if (fromLanding && m.dist < minSep + 14 && now - lastPrismBumpAt > 2000) {
      lastPrismBumpAt = now;
      animateFlipTo(m.dir, false);
      triggerGesture('paw', 2000);
      spawnFx('!', '#f472b6', 8, 8);
      pokePrismMascot(m);
      return;
    }
    if (!fromLanding && m.dist < minSep + 46 && now >= lastPrismWhisperAt) {
      lastPrismWhisperAt = now + 30000 + Math.random() * 15000;
      animateFlipTo(m.dir, false);
      const pool = ['paw', 'peace', 'hair'];
      triggerGesture(pool[Math.floor(Math.random() * pool.length)], 2400);
      spawnFx(Math.random() < 0.5 ? '✦' : '♫', '#c4b5fd', m.dir === 1 ? -10 : 10, 10);
      notifyPrismLookAtCatgirl();
      clearTimeout(prismWhisperTimer);
      prismWhisperTimer = setTimeout(() => {
        if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden) return;
        if (!findPrismMascots().length) return;
        callPrismDemo(Math.random() < 0.65 ? 'chatGreet' : 'wave');
      }, 650);
    }
  }

  function emitAuroraRipple(strength = 0.72) {
    try {
      const ma = window.__agMusicAurora;
      if (!ma || typeof ma.triggerRippleAt !== 'function') return;
      const { w } = getDisplaySize();
      ma.triggerRippleAt(baseX + w * 0.5, strength);
    } catch {}
  }

  // Luminous 3-beat conductor baton arc drawn right from her raised right fingertips
  function drawConductorArc(ctx, now) {
    if (!conductorAnim.active) return;
    const p = clamp((now - conductorAnim.start) / conductorAnim.dur, 0, 1);
    const fade = p < 0.12 ? p / 0.12 : p > 0.82 ? (1 - p) / 0.18 : 1;
    if (fade <= 0.01) return;

    // Anchor near her raised right hand (viewer's left in STAGE_W x STAGE_H)
    const cx = 196;
    const cy = 152;
    const rx = 56;
    const ry = 36;
    const colA = musicColors[0] || '#fbbf24';
    const colB = musicColors[2] || '#f472b6';

    // Trace a graceful 3-beat figure-8 / conductor sweep trail
    const pts = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const sp = Math.max(0, p - (steps - i) * 0.013);
      const ang = sp * Math.PI * 3.2 - Math.PI * 0.5;
      const px = cx + Math.sin(ang) * rx;
      const py = cy + Math.sin(ang * 2) * ry * 0.55 - Math.cos(ang) * ry * 0.45;
      pts.push([px, py, i / steps]);
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1, frac] = pts[i];
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.strokeStyle = i > pts.length * 0.55 ? colA : colB;
      ctx.globalAlpha = frac * frac * fade * 0.85;
      ctx.lineWidth = 1.5 + frac * 4.5;
      ctx.stroke();
    }

    // Glowing 4-point conductor star tip
    const [tx, ty] = pts[pts.length - 1];
    ctx.translate(tx, ty);
    ctx.rotate(p * Math.PI * 2.5);
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#fffbeb';
    ctx.shadowColor = colA;
    ctx.shadowBlur = 14;
    const rOuter = 11;
    const rInner = 3.2;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? rOuter : rInner;
      const a = (i * Math.PI) / 4;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function triggerConductorGesture() {
    if (!mounted || dragging || airborne || prefs.hidden) return;
    markActivity();
    const useSprite = sprites.conductor ? 'conductor' : 'magic';
    triggerGesture(useSprite, 2100);
    conductorAnim = { active: true, start: performance.now(), dur: 1950 };
    spawnFx('♫', musicColors[0] || '#fbbf24', -14, 6);
    spawnFx('✦', musicColors[2] || '#f472b6', 14, 10);
    emitAuroraRipple(0.85);
    triggerPrismCheer(true);
    if (conductorRafId) return;
    const step = (now) => {
      if (!mounted || !conductorAnim.active || celMode !== 'sit') {
        conductorAnim.active = false;
        conductorRafId = 0;
        if (!typingActive) setHeadTilt(0);
        if (mounted) renderFrame();
        return;
      }
      const p = clamp((now - conductorAnim.start) / conductorAnim.dur, 0, 1);
      // Proud rhythmic 3-beat conducting head sway
      if (!typingActive) {
        headAngle = Math.sin(p * Math.PI * 3.2) * 0.068 * Math.sin(p * Math.PI);
      }
      renderFrame();
      if (p < 1) {
        conductorRafId = requestAnimationFrame(step);
      } else {
        conductorAnim.active = false;
        conductorRafId = 0;
        if (!typingActive) setHeadTilt(0);
        renderFrame();
      }
    };
    conductorRafId = requestAnimationFrame(step);
  }

  function stopMusicLoop() {
    musicPlaying = false;
    if (musicRafId) { cancelAnimationFrame(musicRafId); musicRafId = 0; }
    applyMusicGlow(null, 0);
    if (songPillEl) songPillEl.classList.remove('is-visible');
    if (celMode === 'sit' && !sitSwing.active) {
      sitAngleL = 0;
      sitAngleR = 0;
      if (!typingActive && !conductorAnim.active) setHeadTilt(0);
      renderFrame();
    }
  }

  function startMusicLoop() {
    if (musicRafId || !mounted) return;
    let lastT = performance.now();
    const step = (now) => {
      if (!mounted) { musicRafId = 0; return; }
      const ma = window.__agMusicAurora;
      const f = ma && typeof ma.getAudioFrame === 'function' ? ma.getAudioFrame() : null;
      if (!f || !f.playing) {
        stopMusicLoop();
        return;
      }
      musicPlaying = true;
      musicTitle = f.title || musicTitle;
      musicArtist = f.artist || musicArtist;
      if (Array.isArray(f.colors) && f.colors.length >= 3) musicColors = f.colors;

      const dt = Math.min(32, Math.max(8, now - lastT)) / 16.67;
      lastT = now;

      if (!document.hidden && !prefs.hidden && !yielded) {
        // Album-dyed rim glow breathing with music energy
        applyMusicGlow(musicColors[0], f.e);

        if (celMode === 'sit' && !dragging && !airborne) {
          if (dozing) markActivity();
          musicEnergySmooth = musicEnergySmooth * 0.92 + clamp(f.e || 0, 0, 1) * 0.08;
          const isSoftMood = musicEnergySmooth < 0.34;
          const isHypeMood = musicEnergySmooth > 0.54;
          // Mood-layered sitting leg swing + gentle neck-only head bob!
          const beatAmp = isSoftMood
            ? clamp(0.022 + f.b * 0.045, 0.018, 0.075)
            : isHypeMood
              ? clamp(0.068 + f.b * 0.115 + f.p * 0.065, 0.06, 0.195)
              : clamp(0.042 + f.b * 0.095 + f.p * 0.055, 0.035, 0.165);
          const speed = isSoftMood
            ? 0.032 + f.b * 0.025
            : isHypeMood
              ? 0.058 + f.b * 0.055 + f.m * 0.038
              : 0.045 + f.b * 0.045 + f.m * 0.032;
          musicPhase += dt * speed;
          sitAngleL = Math.sin(musicPhase) * beatAmp;
          sitAngleR = Math.sin(musicPhase * 1.04 + Math.PI * 0.9) * (beatAmp * 1.08);
          if (!typingActive && !conductorAnim.active) {
            const headAmp = isSoftMood
              ? clamp(0.028 + f.m * 0.025, 0.02, 0.055)
              : clamp(0.02 + f.b * 0.035 + f.p * 0.02, 0.015, 0.065);
            headAngle = Math.sin(musicPhase * (isSoftMood ? 0.38 : 0.5)) * headAmp;
          }
          renderFrame();

          // Soft ballad mood: occasional gentle hair-twirling immersion
          if (isSoftMood && !conductorAnim.active && now - lastSoftHairAt > 16000) {
            lastSoftHairAt = now;
            if (sprites.hair && Math.random() < 0.6) {
              triggerGesture('hair', 3200);
              spawnFx('♪', musicColors[1] || '#c4b5fd', -10, 12);
            }
          }

          // Chorus / high-energy floating album-colored musical notes
          const noteCooldown = isHypeMood ? 3000 : 4600;
          if ((isHypeMood || (f.e > 0.56 && f.t > 0.34)) && now - lastChorusNoteAt > noteCooldown) {
            lastChorusNoteAt = now;
            const syms = isHypeMood ? ['♪', '♫', '✦'] : ['♪', '✦'];
            spawnFx(syms[Math.floor(Math.random() * syms.length)], musicColors[Math.floor(Math.random() * 3)] || '#c4b5fd', (Math.random() - 0.5) * 18, 10);
            if (isHypeMood) {
              spawnFx('✧', musicColors[(Math.floor(Math.random() * 3))] || '#f472b6', (Math.random() - 0.5) * 26, 6);
            }
            if (Math.random() < (isHypeMood ? 0.32 : 0.22)) triggerPrismCheer(false);
          }
        }
      }
      musicRafId = requestAnimationFrame(step);
    };
    musicRafId = requestAnimationFrame(step);
  }

  function renderFrame() {
    if (!imgEl) return;
    const ctx = imgEl.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, STAGE_W, STAGE_H);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (celMode === 'dangle' && dangleParts) {
      const { w, pivots } = dangleParts;
      const drawScale = 1.07;
      const ox = (STAGE_W - w * drawScale) * 0.5;
      const oy = 18;
      const now = performance.now();
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(drawScale, drawScale);
      drawRotatedPart(ctx, dangleParts.tail, 0, 0, pivots.tail.x, pivots.tail.y, partsPhys.tail.a);
      drawFluffyHair(ctx, dangleParts.hairL, 'L', partsPhys.hairL.a, partsPhys.hairL.v, vy, now);
      drawFluffyHair(ctx, dangleParts.hairR, 'R', partsPhys.hairR.a, partsPhys.hairR.v, vy, now);
      drawRotatedPart(ctx, dangleParts.legL, 0, 0, pivots.legL.x, pivots.legL.y, partsPhys.legL.a);
      drawRotatedPart(ctx, dangleParts.legR, 0, 0, pivots.legR.x, pivots.legR.y, partsPhys.legR.a);
      ctx.drawImage(dangleParts.core, 0, 0);
      ctx.restore();
      return;
    }

    if (celMode === 'lift' && sprites.lift) {
      const cv = sprites.lift;
      const drawScale = 1.04;
      const ox = (STAGE_W - cv.width * drawScale) * 0.5;
      const oy = 16;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(drawScale, drawScale);
      ctx.drawImage(cv, 0, 0);
      ctx.restore();
      return;
    }

    if (varBlend < 0.995 && prevSitVariant !== sitVariant) {
      drawSingleSitVariant(ctx, prevSitVariant, 1 - varBlend);
      drawSingleSitVariant(ctx, sitVariant, varBlend);
    } else {
      drawSingleSitVariant(ctx, sitVariant, 1);
    }
    if (conductorAnim.active) {
      drawConductorArc(ctx, performance.now());
    }
  }

  // Kick the 5 anatomical pendulums from their seated flare angles so legs, hair & tail
  // physically swing continuously from the sitting pose into the vertical dangling pose at 60fps!
  function seedLiftFromSeatedPose() {
    partsPhys.legL.a = 0.24;   partsPhys.legL.v = -0.02;
    partsPhys.legR.a = -0.26;  partsPhys.legR.v = 0.02;
    partsPhys.hairL.a = 0.36;  partsPhys.hairL.v = -0.03;
    partsPhys.hairR.a = -0.36; partsPhys.hairR.v = 0.03;
    partsPhys.tail.a = -0.44;  partsPhys.tail.v = 0.04;
  }

  // Smooth continuous transition: seed dangle pendulums from seated angles so legs/hair/tail
  // visibly swing into place at 60fps instead of jumping between static images!
  function playCelSequence(targetMode, onDone = null) {
    clearTimeout(celTimer);
    if (celMode === targetMode) {
      renderFrame();
      if (onDone) onDone();
      return;
    }
    if (targetMode === 'dangle') {
      seedLiftFromSeatedPose();
      celMode = 'dangle';
      renderFrame();
      if (onDone) onDone();
      return;
    }
    celMode = targetMode;
    renderFrame();
    if (onDone) onDone();
  }

  function stopSitSwing() {
    sitSwing.active = false;
    sitAngleL = 0;
    sitAngleR = 0;
    if (sitSwingRafId) { cancelAnimationFrame(sitSwingRafId); sitSwingRafId = 0; }
  }

  function startSitSwingBout(durMs = 0) {
    if (!mounted || dragging || airborne || dozing || yielded || prefs.hidden || celMode !== 'sit') return;
    const now = performance.now();
    sitSwing = {
      active: true,
      start: now,
      dur: durMs > 0 ? durMs : 2800 + Math.random() * 1800,
      ampL: 0.105 + Math.random() * 0.04,
      ampR: 0.12 + Math.random() * 0.045,
      speed: 0.0046 + Math.random() * 0.0014,
      phase: Math.random() * Math.PI * 2,
    };
    if (sitSwingRafId) return;
    const step = (t) => {
      if (!mounted || !sitSwing.active || dragging || airborne || dozing || yielded || prefs.hidden || celMode !== 'sit') {
        stopSitSwing();
        if (mounted && celMode === 'sit') renderFrame();
        return;
      }
      const p = clamp((t - sitSwing.start) / sitSwing.dur, 0, 1);
      const env = Math.sin(p * Math.PI);
      const elapsed = t - sitSwing.start;
      sitAngleL = Math.sin(elapsed * sitSwing.speed + sitSwing.phase) * sitSwing.ampL * env;
      sitAngleR = Math.sin(elapsed * sitSwing.speed * 1.07 + sitSwing.phase + Math.PI * 0.88) * sitSwing.ampR * env;
      renderFrame();
      if (p < 1) {
        sitSwingRafId = requestAnimationFrame(step);
      } else {
        stopSitSwing();
        nextSitSwingAt = t + 7500 + Math.random() * 7500;
        renderFrame();
      }
    };
    sitSwingRafId = requestAnimationFrame(step);
  }

  function getDisplaySize() {
    const h = prefs.height;
    return { w: Math.round(h * (STAGE_W / STAGE_H)), h };
  }

  function findActiveComposer() {
    const nodes = Array.from(document.querySelectorAll(COMPOSER_SEL));
    let best = null, bestArea = 0;
    for (const el of nodes) {
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 180 || r.height < 36) continue;
      if (r.bottom <= 0 || r.top >= window.innerHeight) continue;
      const area = r.width * r.height;
      if (area > bestArea) { bestArea = area; best = { el, rect: r }; }
    }
    return best;
  }

  function computePerchPosition() {
    const { w, h } = getDisplaySize();
    const comp = findActiveComposer();
    const seatPx = h * ((18 + 560 * SEAT_RATIO) / STAGE_H);
    if (comp) {
      const r = comp.rect;
      const usableW = Math.max(20, r.width - w - 16);
      const x = Math.round(r.left + 8 + usableW * prefs.xRatio);
      const y = Math.round(r.top - seatPx);
      return { x: clamp(x, 4, window.innerWidth - w - 4), y: clamp(y, 8, window.innerHeight - h - 4), anchored: true, rect: r };
    }
    const x = Math.round(clamp(window.innerWidth - w - 28, 8, window.innerWidth - w - 8));
    const y = Math.round(clamp(window.innerHeight - h - 20, 8, window.innerHeight - h - 8));
    return { x, y, anchored: false, rect: null };
  }

  function animateFlipTo(targetFacing, persist = false) {
    const next = targetFacing === -1 ? -1 : 1;
    if (prefs.facing === next && Math.abs(visualFlip - next) < 0.01) return;
    prefs.facing = next;
    if (persist) savePrefs(prefs);
    if (flipRafId) cancelAnimationFrame(flipRafId);
    const from = visualFlip;
    const start = performance.now();
    const dur = 220;
    const step = (now) => {
      if (!mounted) { flipRafId = 0; return; }
      const t = clamp((now - start) / dur, 0, 1);
      // Smooth ease-in-out cubic so she turns gracefully across the midpoint
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      visualFlip = from + (next - from) * eased;
      // Avoid exact 0 scaleX which can briefly hide canvas in some compositors
      if (Math.abs(visualFlip) < 0.04) visualFlip = visualFlip >= 0 ? 0.04 : -0.04;
      applyTransform();
      if (t < 1) {
        flipRafId = requestAnimationFrame(step);
      } else {
        visualFlip = next;
        flipRafId = 0;
        applyTransform();
      }
    };
    flipRafId = requestAnimationFrame(step);
  }

  function applyTransform() {
    if (!actorEl) return;
    const x = Math.round(baseX);
    const y = Math.round(baseY + offY);
    const r = Math.abs(rot) > 0.12 ? rot.toFixed(1) : '0';
    // Keep actorEl un-flipped so text overlays (song pill, Zzz, !, ?) NEVER mirror backward!
    actorEl.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${r}deg)`;
    if (imgEl) {
      const sx = Math.abs(visualFlip - 1) < 0.005 ? '1' : Math.abs(visualFlip + 1) < 0.005 ? '-1' : visualFlip.toFixed(3);
      imgEl.style.transform = sx === '1' ? '' : `scaleX(${sx})`;
    }
  }

  function shouldYieldForPopup() {
    if (dragging || airborne) return false;
    const html = document.documentElement;
    if (html) {
      if (html.getAttribute('data-ag-cs-model-menu') === '1' ||
          html.getAttribute('data-ag-pp-open') === '1' ||
          html.getAttribute('data-ag-cs-takeover-open') === '1') {
        return true;
      }
    }
    if (document.querySelector('.ag-cs-dual-stage[data-ag-mascot-peek="1"]')) return true;

    const { w, h } = getDisplaySize();
    const aL = baseX, aR = baseX + w, aT = baseY, aB = baseY + h;
    for (const el of document.querySelectorAll(OVERLAY_MENU_SEL)) {
      if (!el || !el.isConnected || el.id === MENU_ID || el.id === ROOT_ID) continue;
      if (el.getAttribute('aria-hidden') === 'true') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 40 || r.height < 24) continue;
      if (r.left < aR + 12 && r.right > aL - 12 && r.top < aB + 12 && r.bottom > aT - 12) return true;
    }
    return false;
  }

  function syncYieldState() {
    if (!mounted || !actorEl) return;
    const next = shouldYieldForPopup();
    if (next !== yielded) {
      yielded = next;
      actorEl.classList.toggle('is-yielded', yielded);
      if (yielded) closeMenu();
    }
  }

  function syncPerch() {
    if (!mounted || dragging || airborne || prefs.hidden) return;
    syncLayerHost();
    if (collisionRafId) {
      syncYieldState();
      return;
    }
    if (imgEl) imgEl.style.setProperty('--ag-gemcat-h', `${prefs.height}px`);
    const pos = computePerchPosition();
    const prevY = baseY;
    const dy = pos.y - prevY;
    baseX = pos.x;
    baseY = pos.y;
    if (hasInitialPerch && !yielded && dy >= 12 && dy <= 320) {
      offY = -dy;
      vx = 0;
      vy = 0;
      applyTransform();
      startFallPhysicsLoop();
      syncYieldState();
      return;
    }
    if (hasInitialPerch && !yielded && dy <= -12 && dy >= -320) {
      setTempClass('is-happy', 420);
    }
    hasInitialPerch = true;
    offY = 0;
    rot = 0;
    applyTransform();
    syncYieldState();
  }

  function spawnFx(symbol, color, dx = 0, topPct = 14, opts = null) {
    if (!fxEl || prefs.hidden) return;
    const sp = document.createElement('span');
    const isBang = Boolean(opts && opts.bang);
    sp.className = isBang ? 'ag-gemcat-spark is-bang' : 'ag-gemcat-spark';
    sp.textContent = symbol;
    sp.style.left = isBang ? '66%' : `${44 + Math.round((Math.random() - 0.5) * 32)}%`;
    sp.style.top = `${topPct}%`;
    sp.style.color = color;
    sp.style.setProperty('--ag-dx', `${dx}px`);
    fxEl.appendChild(sp);
    setTimeout(() => sp.remove(), isBang ? 1600 : 980);
  }

  function setTempClass(cls, ms) {
    if (!actorEl) return;
    clearTimeout(stateTimer);
    actorEl.classList.remove('is-settle', 'is-happy', 'is-tilt');
    void actorEl.offsetWidth;
    actorEl.classList.add(cls);
    stateTimer = setTimeout(() => { actorEl?.classList.remove(cls); }, ms);
  }

  function markActivity() {
    lastActivityAt = performance.now();
    if (dozing) {
      dozing = false;
      actorEl?.classList.remove('is-dozing');
      wakePrismFromDoze();
      renderFrame();
    }
  }

  function startDragPhysicsLoop() {
    if (dragRafId) return;
    let lastT = performance.now();
    const tick = (now) => {
      if (!mounted || !dragging) { dragRafId = 0; return; }
      const dt = Math.min(32, Math.max(8, now - lastT)) / 16.67;
      lastT = now;

      vx *= Math.pow(0.84, dt);
      vy *= Math.pow(0.84, dt);
      stepPartsPhysics(dt, vx, vy, now);
      rot = clamp(-vx * 0.42, -9, 9);
      renderFrame();
      applyTransform();
      dragRafId = requestAnimationFrame(tick);
    };
    dragRafId = requestAnimationFrame(tick);
  }

  function startFallPhysicsLoop() {
    if (rafId) return;
    stopCollisionSlide();
    airborne = true;
    syncLayerHost();
    stopSitSwing();
    actorEl?.classList.add('is-airborne');
    playCelSequence('dangle');
    let lastT = performance.now();
    const step = (now) => {
      if (!mounted || dragging) {
        rafId = 0;
        airborne = false;
        actorEl?.classList.remove('is-airborne');
        return;
      }
      const dt = Math.min(32, Math.max(8, now - lastT)) / 16.67;
      lastT = now;

      vy += 0.68 * dt;
      baseX += vx * dt;
      offY += vy * dt;
      vx *= Math.pow(0.95, dt);

      stepPartsPhysics(dt, vx, vy, now);
      rot = clamp(-vx * 0.65, -12, 12);

      const { w } = getDisplaySize();
      const comp = findActiveComposer();
      const minX = comp ? Math.max(4, comp.rect.left - 12) : 4;
      const maxX = comp ? Math.min(window.innerWidth - w - 4, comp.rect.right - w + 12) : window.innerWidth - w - 4;
      if (baseX < minX) { baseX = minX; vx = -vx * 0.45; }
      if (baseX > maxX) { baseX = maxX; vx = -vx * 0.45; }

      if (offY >= 0) {
        offY = 0;
        if (Math.abs(vy) > 3.6) {
          vy = -vy * 0.28;
          vx *= 0.72;
        } else {
          vy = 0;
          vx = 0;
          rot = 0;
          airborne = false;
          actorEl?.classList.remove('is-airborne');
          if (comp) {
            const usableW = Math.max(20, comp.rect.width - w - 16);
            prefs.xRatio = clamp((baseX - (comp.rect.left + 8)) / usableW, 0.03, 0.92);
            savePrefs(prefs);
          }
          syncPerch();
          emitAuroraRipple(0.84);
          notifyPrismLookAtCatgirl();
          playCelSequence('sit', () => {
            resetPartsPhysics();
            setTempClass('is-settle', 240);
            checkPrismProximityInteraction(true);
            gazeTowardCaret(null, true);
          });
          rafId = 0;
          return;
        }
      }
      renderFrame();
      applyTransform();
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  function triggerGesture(name, ms = 2600) {
    if (!sprites[name]) name = 'magic';
    activeGesture = name;
    gestureUntil = performance.now() + ms;
    if (celMode === 'sit') transitionSitVariant(resolveSitVariant());
  }

  function pickRandomGesture() {
    const pool = ['magic', 'peace', 'paw', 'hair'].filter((k) => Boolean(sprites[k]));
    if (!pool.length) return 'magic';
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function triggerPoke() {
    const now = performance.now();
    markActivity();
    emitAuroraRipple(0.54);
    notifyPrismLookAtCatgirl();
    if (now - lastPokeAt > 4200) pokeCount = 0;
    pokeCount = (pokeCount % 4) + 1;
    lastPokeAt = now;

    if (pokeCount === 1) {
      triggerGesture('peace', 2400);
      startSitSwingBout(2000);
      spawnFx('✦', '#60a5fa', -10);
      spawnFx('✧', '#f472b6', 12, 8);
    } else if (pokeCount === 2) {
      triggerGesture('paw', 2200);
      spawnFx('♪', '#fbbf24', 8);
    } else if (pokeCount === 3) {
      setHeadTilt(-0.115);
      setTimeout(() => setHeadTilt(0), 750);
      spawnFx('?', '#c4b5fd', 10);
    } else {
      triggerGesture('magic', 2400);
      startSitSwingBout(1800);
      spawnFx('♥', '#f43f5e', -8);
      spawnFx('♥', '#fbbf24', 10, 6);
    }
  }

  function closeMenu() { menuEl?.classList.remove('is-open'); }

  function openMenu(clientX, clientY) {
    if (!menuEl) return;
    menuEl.querySelectorAll('.ag-gemcat-size-btn').forEach((b) => {
      const sz = Number(b.dataset.size);
      b.classList.toggle('is-active', Math.abs(prefs.height - sz) <= 12);
    });
    menuEl.classList.add('is-open');
    const mw = menuEl.offsetWidth || 160;
    const mh = menuEl.offsetHeight || 160;
    menuEl.style.left = `${clamp(clientX, 8, window.innerWidth - mw - 8)}px`;
    menuEl.style.top = `${clamp(clientY - mh, 8, window.innerHeight - mh - 8)}px`;
  }

  function setHeight(h) {
    prefs.height = clamp(Math.round(h), 84, 240);
    savePrefs(prefs);
    if (imgEl) imgEl.style.setProperty('--ag-gemcat-h', `${prefs.height}px`);
    syncPerch();
  }

  function setHidden(hide) {
    prefs.hidden = Boolean(hide);
    savePrefs(prefs);
    rootEl?.classList.toggle('is-hidden', prefs.hidden);
    if (!prefs.hidden) { markActivity(); syncPerch(); }
  }

  function bindEvents() {
    let downX = 0, downY = 0, startBaseX = 0, startOffY = 0;
    let lastX = 0, lastY = 0, lastT = 0, moved = false, petTimer = 0, petActive = false;

    const onPointerDown = (ev) => {
      if (ev.button !== 0) return;
      closeMenu();
      ev.preventDefault();
      ev.stopPropagation();
      try { hitboxEl.setPointerCapture(ev.pointerId); } catch {}
      markActivity();
      downX = lastX = ev.clientX;
      downY = lastY = ev.clientY;
      startBaseX = baseX;
      startOffY = offY;
      lastT = performance.now();
      moved = false;
      petActive = false;

      clearTimeout(petTimer);
      petTimer = setTimeout(() => {
        if (!moved && mounted) {
          petActive = true;
          actorEl?.classList.add('is-pet');
          triggerGesture('paw', 2200);
          spawnFx('♥', '#f472b6', -6);
          clearInterval(petHeartTimer);
          petHeartTimer = setInterval(() => {
            if (!petActive || !mounted) { clearInterval(petHeartTimer); return; }
            spawnFx(Math.random() < 0.5 ? '♥' : '✦', Math.random() < 0.5 ? '#f43f5e' : '#fbbf24', (Math.random() - 0.5) * 20);
          }, 420);
        }
      }, 340);
    };

    const onPointerMove = (ev) => {
      if (!lastT) return;
      const dx = ev.clientX - downX;
      const dy = ev.clientY - downY;
      if (!moved && Math.hypot(dx, dy) > 6) {
        moved = true;
        clearTimeout(petTimer);
        clearInterval(petHeartTimer);
        petActive = false;
        actorEl?.classList.remove('is-pet', 'is-typing');
        stopSitSwing();
        stopCollisionSlide();
        dragging = true;
        airborne = false;
        syncLayerHost();
        if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
        actorEl?.classList.add('is-dragging');
        spawnFx('！', '#fb7185', 8, 2, { bang: true });
        notifyPrismLiftWatch(true);
        playCelSequence('dangle');
        startDragPhysicsLoop();
      }
      if (!moved) return;
      ev.stopPropagation();
      const now = performance.now();
      const dt = Math.max(4, now - lastT);
      vx = vx * 0.35 + (((ev.clientX - lastX) / dt) * 16) * 0.65;
      vy = vy * 0.35 + (((ev.clientY - lastY) / dt) * 16) * 0.65;
      lastX = ev.clientX;
      lastY = ev.clientY;
      lastT = now;

      const { w } = getDisplaySize();
      baseX = clamp(startBaseX + dx, -20, window.innerWidth - w + 20);
      offY = clamp(startOffY + dy, -260, 24);
      applyTransform();
      notifyPrismLiftWatch(false);
    };

    const onPointerUp = (ev) => {
      if (!lastT) return;
      clearTimeout(petTimer);
      clearInterval(petHeartTimer);
      try { hitboxEl.releasePointerCapture(ev.pointerId); } catch {}
      const prevT = lastT;
      lastT = 0;

      if (petActive) {
        petActive = false;
        actorEl?.classList.remove('is-pet');
        return;
      }
      if (moved) {
        dragging = false;
        if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
        actorEl?.classList.remove('is-dragging');
        if (performance.now() - prevT > 40) { vx = 0; vy = 0; }
        vx *= 0.8;
        vy *= 0.8;
        startFallPhysicsLoop();
        return;
      }
      triggerPoke();
    };

    const onDblClick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      animateFlipTo(prefs.facing === 1 ? -1 : 1, true);
      spawnFx('✦', '#c4b5fd', 0);
    };

    const onSelectionChange = () => {
      const ae = document.activeElement;
      if (!ae || !ae.closest?.(INPUT_SEL)) return;
      gazeTowardCaret(ae);
    };

    const onContextMenu = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openMenu(ev.clientX, ev.clientY);
    };

    const onWheel = (ev) => {
      if (!ev.ctrlKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      setHeight(prefs.height + (ev.deltaY < 0 ? 10 : -10));
    };

    const onDocClick = (ev) => {
      if (menuEl && menuEl.classList.contains('is-open') && !menuEl.contains(ev.target)) closeMenu();
      const buddyEl = ev.target && ev.target.closest?.('.ag-v2-mascot-actor[data-mascot-id]');
      if (buddyEl) handleBuddyJealousy(buddyEl);
    };

    const onKeyDown = (ev) => {
      if (ev.altKey && ev.shiftKey && ev.code === 'KeyG') {
        ev.preventDefault();
        setHidden(!prefs.hidden);
      }
    };

    const onPaste = (ev) => {
      if (prefs.hidden || dragging || airborne || yielded) return;
      if (!ev.target || !ev.target.closest?.(INPUT_SEL)) return;
      const text = ev.clipboardData?.getData?.('text') || '';
      const now = performance.now();
      if (text.length >= 280 && now - lastPasteFxAt > 5000) {
        lastPasteFxAt = now;
        markActivity();
        gazeTowardCaret(ev.target, true);
        setHeadTilt(-0.12);
        spawnFx('！', '#fb7185', 8, 4, { bang: true });
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => { typingActive = false; setHeadTilt(0); }, 1100);
      }
    };

    // Natural neck-only head tilt + auto-gaze toward typing caret + keyword/slash resonance
    const onInput = (ev) => {
      if (prefs.hidden || dragging || airborne) return;
      if (!ev.target || !ev.target.closest?.(INPUT_SEL)) return;
      markActivity();
      typingActive = true;
      gazeTowardCaret(ev.target);
      const val = String(ev.target.value ?? ev.target.textContent ?? '').trimEnd();
      const lastChar = val.slice(-1);
      const tail = val.slice(-24).toLowerCase();
      const now = performance.now();
      if (now - lastKeywordFxAt > 6000) {
        if (/(?:^|\s)\/(?:plan|goal|boost|schedule|grill-me|learn|teamwork|compact|browser)\b/i.test(tail)) {
          lastKeywordFxAt = now;
          triggerGesture('magic', 2400);
          spawnFx('✦', '#fbbf24', -8, 8);
          setHeadTilt(0.05);
        } else if (/(?:bug|报错|error|crash|崩溃|异常|挂了|failed)$/i.test(tail)) {
          lastKeywordFxAt = now;
          setHeadTilt(-0.125);
          spawnFx('💧', '#38bdf8', 10, 8);
          if (findPrismMascots().length) callPrismDemo('worry');
        } else if (/(?:搞定|完美|谢谢|赞美|太棒了|牛逼|nice|awesome|thanks|thank you)$/i.test(tail)) {
          lastKeywordFxAt = now;
          triggerGesture('peace', 2500);
          startSitSwingBout(1800);
          spawnFx('♥', '#f472b6', -8, 8);
          spawnFx('✦', '#fbbf24', 10, 6);
          if (findPrismMascots().length) callPrismDemo('chatGreet');
        }
      }
      if (lastChar === '?' || lastChar === '？') {
        setHeadTilt(-0.115); // ~-6.5 deg curious head tilt
        spawnFx('?', '#c4b5fd', 8);
      } else if (lastChar === '!' || lastChar === '！') {
        setHeadTilt(0.04);
        triggerGesture('magic', 1800);
        spawnFx('✦', '#fbbf24', 10);
      } else {
        setHeadTilt(-0.062); // gentle ~-3.5 deg attentive head tilt
        if (!sitSwing.active && !musicPlaying && Math.random() < 0.08) startSitSwingBout(2200);
      }
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => { typingActive = false; setHeadTilt(0); }, 950);
    };

    const onAuroraTrack = (ev) => {
      const d = ev && ev.detail;
      if (!d || !mounted) return;
      if (Array.isArray(d.colors) && d.colors.length >= 3) musicColors = d.colors;
      const prevT = musicTitle;
      if (d.title) musicTitle = d.title;
      musicArtist = d.artist || '';
      if (songPillEl && musicTitle) {
        songPillEl.textContent = musicArtist ? `♪ ${musicTitle} · ${musicArtist}` : `♪ ${musicTitle}`;
      }
      const changed = Boolean(d.trackChanged || (d.title && prevT && d.title !== prevT));
      if (d.playing || changed) {
        if (d.playing) startMusicLoop();
        if (changed && celMode === 'sit' && !dragging && !airborne && !prefs.hidden) {
          if (d.manual) {
            triggerConductorGesture();
          } else {
            triggerGesture(Math.random() < 0.5 ? 'peace' : 'magic', 2400);
            spawnFx('♪', musicColors[0] || '#c4b5fd', -8, 10);
          }
        }
      } else {
        stopMusicLoop();
      }
    };

    const onHitboxEnter = () => {
      clearTimeout(songHoverTimer);
      if (!musicPlaying || !musicTitle || !songPillEl) return;
      songPillEl.textContent = musicArtist ? `♪ ${musicTitle} · ${musicArtist}` : `♪ ${musicTitle}`;
      songHoverTimer = setTimeout(() => {
        if (musicPlaying && songPillEl && !dragging) songPillEl.classList.add('is-visible');
      }, 420);
    };

    const onHitboxLeave = () => {
      clearTimeout(songHoverTimer);
      if (songPillEl) songPillEl.classList.remove('is-visible');
    };

    const onResize = () => syncPerch();

    hitboxEl.addEventListener('pointerdown', onPointerDown);
    hitboxEl.addEventListener('pointermove', onPointerMove);
    hitboxEl.addEventListener('pointerup', onPointerUp);
    hitboxEl.addEventListener('pointercancel', onPointerUp);
    hitboxEl.addEventListener('pointerenter', onHitboxEnter);
    hitboxEl.addEventListener('pointerleave', onHitboxLeave);
    hitboxEl.addEventListener('dblclick', onDblClick);
    hitboxEl.addEventListener('contextmenu', onContextMenu);
    hitboxEl.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('pointerdown', onDocClick, true);
    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('paste', onPaste, true);
    window.addEventListener('ag-music-aurora:track', onAuroraTrack);
    window.addEventListener('resize', onResize);

    const yieldMo = new MutationObserver(() => {
      syncYieldState();
      checkStreamEndCelebration();
      if (celMode === 'sit') transitionSitVariant(resolveSitVariant());
    });
    try {
      yieldMo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-ag-cs-model-menu', 'data-ag-pp-open', 'data-ag-cs-takeover-open', 'data-ag-cs-stream-active'],
      });
      yieldMo.observe(document.body, { childList: true, subtree: false });
    } catch {}

    cleanups.push(() => {
      clearTimeout(petTimer);
      clearTimeout(typingTimer);
      clearTimeout(songHoverTimer);
      clearInterval(petHeartTimer);
      try { yieldMo.disconnect(); } catch {}
      hitboxEl?.removeEventListener('pointerdown', onPointerDown);
      hitboxEl?.removeEventListener('pointermove', onPointerMove);
      hitboxEl?.removeEventListener('pointerup', onPointerUp);
      hitboxEl?.removeEventListener('pointercancel', onPointerUp);
      hitboxEl?.removeEventListener('pointerenter', onHitboxEnter);
      hitboxEl?.removeEventListener('pointerleave', onHitboxLeave);
      hitboxEl?.removeEventListener('dblclick', onDblClick);
      hitboxEl?.removeEventListener('contextmenu', onContextMenu);
      hitboxEl?.removeEventListener('wheel', onWheel);
      document.removeEventListener('pointerdown', onDocClick, true);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('paste', onPaste, true);
      window.removeEventListener('ag-music-aurora:track', onAuroraTrack);
      window.removeEventListener('resize', onResize);
    });
  }

  function buildMenu() {
    menuEl = markOwned(document.createElement('div'));
    menuEl.id = MENU_ID;

    const title = document.createElement('div');
    title.className = 'ag-gemcat-menu-title';
    title.textContent = '✦ Gemini 猫猫';
    menuEl.appendChild(title);

    const sizeRow = document.createElement('div');
    sizeRow.className = 'ag-gemcat-menu-row';
    for (const [label, sz] of [['小', 112], ['中', 148], ['大', 188]]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ag-gemcat-size-btn';
      b.dataset.size = String(sz);
      b.textContent = label;
      b.addEventListener('click', () => { setHeight(sz); closeMenu(); });
      sizeRow.appendChild(b);
    }
    menuEl.appendChild(sizeRow);

    const addBtn = (label, shortcut, fn) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ag-gemcat-menu-item';
      const l = document.createElement('span');
      l.textContent = label;
      const r = document.createElement('span');
      r.style.opacity = '0.55';
      r.style.fontSize = '10px';
      r.textContent = shortcut;
      btn.append(l, r);
      btn.addEventListener('click', () => { fn(); closeMenu(); });
      menuEl.appendChild(btn);
    };

    addBtn('随机手势', '', () => { triggerGesture(pickRandomGesture(), 3000); startSitSwingBout(2200); });
    addBtn('指挥家手势', '', () => { triggerConductorGesture(); });
    addBtn('镜像转身', '双击', () => {
      animateFlipTo(prefs.facing === 1 ? -1 : 1, true);
    });
    addBtn('重置位置', '', () => {
      prefs.xRatio = DEFAULT_PREFS.xRatio;
      prefs.height = DEFAULT_PREFS.height;
      prefs.facing = 1;
      savePrefs(prefs);
      if (imgEl) imgEl.style.setProperty('--ag-gemcat-h', `${prefs.height}px`);
      syncPerch();
    });
    addBtn('暂时隐藏', 'Alt+Shift+G', () => setHidden(true));

    document.body.appendChild(menuEl);
  }

  function mount(payload) {
    if (!payload || !document.body) return;
    const map = typeof payload === 'string' ? { sit: payload } : payload;
    if (!map.sit) return;

    const key = Object.entries(map).map(([k, v]) => `${k}:${v ? v.length : 0}`).join('|');
    if (mounted && spriteKey === key && rootEl && rootEl.isConnected) {
      syncPerch();
      return;
    }
    destroy();
    spriteKey = key;

    styleEl = markOwned(document.createElement('style'));
    styleEl.id = STYLE_ID;
    styleEl.textContent = CSS_TEXT;
    document.head.appendChild(styleEl);

    rootEl = markOwned(document.createElement('div'));
    rootEl.id = ROOT_ID;
    if (prefs.hidden) rootEl.classList.add('is-hidden');

    actorEl = markOwned(document.createElement('div'));
    actorEl.className = 'ag-gemcat-actor';

    bodyEl = document.createElement('div');
    bodyEl.className = 'ag-gemcat-body';

    const aura = document.createElement('div');
    aura.className = 'ag-gemcat-aura';

    const shadow = document.createElement('div');
    shadow.className = 'ag-gemcat-shadow';

    imgEl = document.createElement('canvas');
    imgEl.className = 'ag-gemcat-img';
    imgEl.width = STAGE_W;
    imgEl.height = STAGE_H;
    imgEl.style.setProperty('--ag-gemcat-h', `${prefs.height}px`);

    hitboxEl = document.createElement('div');
    hitboxEl.className = 'ag-gemcat-hitbox';
    hitboxEl.setAttribute('role', 'button');
    hitboxEl.setAttribute('aria-label', 'Gemini Catgirl Pet');

    fxEl = document.createElement('div');
    fxEl.className = 'ag-gemcat-fx';

    const zzz = document.createElement('span');
    zzz.className = 'ag-gemcat-zzz';
    zzz.textContent = 'Zzz';

    songPillEl = document.createElement('div');
    songPillEl.className = 'ag-gemcat-song-pill';

    toastEl = document.createElement('div');
    toastEl.className = 'ag-gemcat-toast';

    bodyEl.append(aura, shadow, imgEl, hitboxEl, fxEl, zzz, songPillEl, toastEl);
    actorEl.appendChild(bodyEl);
    rootEl.appendChild(actorEl);
    document.body.appendChild(rootEl);

    buildMenu();
    bindEvents();
    hookPrismDualRig();
    mounted = true;
    celMode = 'sit';
    prevStreamingActive = isAgentStreaming();
    const mountNow = performance.now();
    sessionActiveStartAt = mountNow;
    nextPrismAutoFeedAt = mountNow + 35000 + Math.random() * 35000;
    lastPrismWhisperAt = mountNow + 12000;
    nextSpeciesFxAt = mountNow + 55000 + Math.random() * 40000;
    markActivity();

    Promise.all([
      decodePngToOffscreen(map.sit),
      decodePngToOffscreen(map.magic),
      decodePngToOffscreen(map.peace),
      decodePngToOffscreen(map.paw),
      decodePngToOffscreen(map.hair),
      decodePngToOffscreen(map.conductor),
      decodePngToOffscreen(map.sleep),
      decodePngToOffscreen(map.lift),
      decodePngToOffscreen(map.dangle),
    ]).then(([sitCv, magicCv, peaceCv, pawCv, hairCv, condCv, sleepCv, liftCv, danCv]) => {
      if (!mounted) return;
      sprites.sit = sitCv;
      sprites.magic = magicCv || sitCv;
      sprites.peace = peaceCv || sitCv;
      sprites.paw = pawCv || sitCv;
      sprites.hair = hairCv || sitCv;
      sprites.conductor = condCv || null;
      sprites.sleep = sleepCv || sitCv;
      sprites.lift = liftCv || null;
      sprites.dangle = danCv || sitCv;
      for (const k of ['sit', 'magic', 'peace', 'paw', 'hair', 'conductor', 'sleep']) {
        if (sprites[k]) sitPartsMap[k] = buildSitParts(sprites[k]);
      }
      dangleParts = buildDangleParts(sprites.dangle);
      nextSitSwingAt = performance.now() + 2500;
      nextIdleGestureAt = performance.now() + 6500;
      renderFrame();
      syncPerch();
      // Auto-attach to Music Aurora if already playing
      try {
        const f = window.__agMusicAurora?.getAudioFrame?.();
        if (f && f.playing) startMusicLoop();
      } catch {}
    }).catch(() => {});

    anchorTimer = setInterval(() => {
      if (!mounted || document.hidden) return;
      if (!prismRigRef) hookPrismDualRig();
      syncPerch();
      checkStreamEndCelebration();
      const now = performance.now();
      checkHourlyChimeAndCare(now);
      // Detect Music Aurora starting even if event fired before mount
      if (!musicPlaying) {
        try {
          const f = window.__agMusicAurora?.getAudioFrame?.();
          if (f && f.playing) startMusicLoop();
        } catch {}
      }
      if (!dozing && !dragging && !airborne && !musicPlaying && !isAgentStreaming() && now - lastActivityAt > 45000) {
        dozing = true;
        activeGesture = null;
        stopSitSwing();
        setHeadTilt(0);
        actorEl?.classList.add('is-dozing');
        transitionSitVariant(resolveSitVariant());
        schedulePrismContagiousDoze();
      } else if (celMode === 'sit') {
        if (!dozing && !dragging && !airborne && !yielded && !prefs.hidden && !conductorAnim.active && now >= nextIdleGestureAt) {
          nextIdleGestureAt = now + 11000 + Math.random() * 11000;
          const nextG = pickRandomGesture();
          triggerGesture(nextG, 2800 + Math.random() * 1600);
          if (nextG === 'magic' && Math.random() < 0.45) {
            maybePlayWithPrismBuddy();
          }
        }
        if (!dozing && !dragging && !airborne && !yielded && !prefs.hidden && !conductorAnim.active && !isAgentStreaming() && now >= nextPrismAutoFeedAt) {
          if (findPrismMascots().length > 0) {
            feedNearestPrismMascot('auto');
            nextPrismAutoFeedAt = now + 65000 + Math.random() * 65000;
          } else {
            nextPrismAutoFeedAt = now + 20000;
          }
        }
        transitionSitVariant(resolveSitVariant());
        checkPrismProximityInteraction(false);
        maybeTriggerSpeciesReaction(now);
        if (!dozing && !dragging && !airborne && !yielded && !prefs.hidden && !musicPlaying && !sitSwing.active && now >= nextSitSwingAt) {
          startSitSwingBout();
        }
      }
    }, 250);
  }

  function destroy() {
    mounted = false;
    clearInterval(anchorTimer);
    clearTimeout(stateTimer);
    clearTimeout(celTimer);
    clearTimeout(typingTimer);
    clearTimeout(prismDozeTimer);
    clearTimeout(prismDozeFollowTimer);
    clearTimeout(prismWhisperTimer);
    clearTimeout(prismPlayEndTimer);
    clearTimeout(prismCelebrateTimer);
    clearTimeout(toastTimer);
    clearTimeout(speciesReplyTimer);
    clearInterval(petHeartTimer);
    prevStreamingActive = false;
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    if (dragRafId) { cancelAnimationFrame(dragRafId); dragRafId = 0; }
    if (headRafId) { cancelAnimationFrame(headRafId); headRafId = 0; }
    if (varBlendRafId) { cancelAnimationFrame(varBlendRafId); varBlendRafId = 0; }
    if (flipRafId) { cancelAnimationFrame(flipRafId); flipRafId = 0; }
    if (musicRafId) { cancelAnimationFrame(musicRafId); musicRafId = 0; }
    if (conductorRafId) { cancelAnimationFrame(conductorRafId); conductorRafId = 0; }
    conductorAnim.active = false;
    musicPlaying = false;
    stopSitSwing();
    stopCollisionSlide();
    while (cleanups.length) {
      try { cleanups.pop()(); } catch {}
    }
    try { rootEl?.remove(); } catch {}
    try { menuEl?.remove(); } catch {}
    try { styleEl?.remove(); } catch {}
    rootEl = actorEl = bodyEl = imgEl = hitboxEl = fxEl = songPillEl = toastEl = menuEl = styleEl = null;
    sprites.sit = sprites.magic = sprites.peace = sprites.paw = sprites.hair = sprites.conductor = sprites.sleep = sprites.lift = sprites.dangle = null;
    sitPartsMap.sit = sitPartsMap.magic = sitPartsMap.peace = sitPartsMap.paw = sitPartsMap.hair = sitPartsMap.conductor = sitPartsMap.sleep = null;
    dangleParts = null;
    yielded = false;
    hasInitialPerch = false;
  }

  window.__agGeminiCatgirl = {
    __v: VERSION,
    mount,
    destroy,
    syncPerch,
    poke: triggerPoke,
    gesture: triggerGesture,
    conduct: triggerConductorGesture,
    feedBuddy: feedNearestPrismMascot,
    chime: triggerHourlyChime,
    toast: showToast,
    setHeight,
    setHidden,
    getState() {
      return {
        version: VERSION,
        mounted,
        celMode,
        sitVariant,
        prefs: { ...prefs },
        baseX,
        baseY,
        offY,
        dragging,
        airborne,
        dozing,
      };
    },
  };
})();

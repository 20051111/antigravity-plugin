// Music Aurora — Soft Album-Cover Dyed Audio-Reactive Horizon Overlay + Typing Feedback
(function (root) {
  'use strict';
  const W = root || (typeof window !== 'undefined' ? window : globalThis);
  const D = W && W.document;
  if (!W || !D) return;

  const VERSION = '0.2.3';
  const HOST_CLASS = 'ag-music-aurora-host';
  const CANVAS_CLASS = 'ag-music-aurora-canvas';
  const TYPING_BAR_CLASS = 'ag-music-typing-bar';
  const STYLE_ID = 'ag-music-aurora-css';

  // Clean up previous instance if hot-reloaded
  if (W.__agMusicAurora && typeof W.__agMusicAurora.destroy === 'function') {
    try { W.__agMusicAurora.destroy(); } catch {}
  }

  function hexToRgb01(hex, fb) {
    if (typeof hex !== 'string') return fb;
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return fb;
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function rgb01ToCss(c, a) {
    const r = Math.round(Math.max(0, Math.min(1, c[0])) * 255);
    const g = Math.round(Math.max(0, Math.min(1, c[1])) * 255);
    const b = Math.round(Math.max(0, Math.min(1, c[2])) * 255);
    return a === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a.toFixed(3)})`;
  }

  function ensureStyle() {
    let el = D.getElementById(STYLE_ID);
    if (el) return el;
    el = D.createElement('style');
    el.id = STYLE_ID;
    el.textContent = [
      '.' + HOST_CLASS + '{position:absolute;inset:auto 0 0;height:36%;z-index:0;overflow:hidden;pointer-events:none;opacity:0;transition:opacity 520ms cubic-bezier(.16,1,.3,1);contain:layout paint size;}',
      '.' + HOST_CLASS + '[data-active="1"]{opacity:1;}',
      '.' + CANVAS_CLASS + '{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;}',
      'html[data-ag-music-aurora-active="1"] .ag-cs-conv-aura-host{opacity:0 !important;transition:opacity 480ms ease !important;}',
      'body[data-has-browser-hole="true"] .' + HOST_CLASS + ',body[data-has-drawer-browser-hole="true"] .' + HOST_CLASS + '{display:none !important;}',
      '.' + TYPING_BAR_CLASS + '{position:absolute;left:14px;right:14px;bottom:0;height:2px;border-radius:999px;pointer-events:none;z-index:8;opacity:0;overflow:visible;will-change:opacity,transform;}',
      '.' + TYPING_BAR_CLASS + '::before{content:"";position:absolute;inset:0;border-radius:999px;background:radial-gradient(closest-side at var(--ag-ma-cx,50%) 50%,var(--ag-ma-c3,var(--primary,#669DF6)) 0%,var(--ag-ma-c1,var(--primary,#669DF6)) 52%,transparent 100%);transform:scaleX(var(--ag-ma-sx,0.45));transform-origin:var(--ag-ma-cx,50%) 50%;}',
      '.' + TYPING_BAR_CLASS + '::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:10px;border-radius:999px;background:radial-gradient(ellipse 36% 100% at var(--ag-ma-cx,50%) 100%,var(--ag-ma-c2,var(--primary,#669DF6)) 0%,transparent 75%);opacity:0.55;filter:blur(4px);}',
      '@keyframes ag-ma-send-sweep{0%{opacity:0;transform:translateX(-45%) scaleX(0.35);}28%{opacity:0.95;}100%{opacity:0;transform:translateX(55%) scaleX(1.15);}}',
      '.' + TYPING_BAR_CLASS + '[data-sweep="1"]::before{animation:ag-ma-send-sweep 460ms cubic-bezier(.16,1,.3,1) both;}'
    ].join('\n');
    (D.head || D.documentElement).appendChild(el);
    return el;
  }

  function isLightTheme() {
    const de = D.documentElement;
    if (de && de.getAttribute('data-ag-cs-theme') === 'light') return true;
    const cls = String(D.body && D.body.className || '');
    return /(?:^|\s)(?:theme-light|light-theme|light)(?:\s|$)/.test(cls);
  }

  function findSeatContainer() {
    const prismSeat = D.querySelector('[data-ag-cs-conv-seat="1"]');
    if (prismSeat) return prismSeat;
    const convView = D.querySelector('[data-testid="conversation-view"]');
    if (convView && convView.parentElement) return convView.parentElement;
    const home = D.querySelector('.agy-home');
    if (home) return home;
    return null;
  }

  function findComposerBox(fromEl) {
    const anchor = (fromEl && fromEl.closest) ? fromEl : D.querySelector('[data-lexical-editor="true"]');
    if (!anchor || !anchor.closest) return null;
    const card = anchor.closest('.surface-composer-card, [data-ag-cs-prism-box="1"], form');
    if (card) return card;
    let cur = anchor.parentElement;
    for (let i = 0; i < 6 && cur && cur !== D.body; i++) {
      const r = cur.getBoundingClientRect ? cur.getBoundingClientRect() : null;
      if (r && r.width > 240 && r.height >= 44 && r.height < 360) {
        const cs = W.getComputedStyle(cur);
        if (cs && (parseFloat(cs.borderRadius) >= 8 || parseFloat(cs.borderWidth) > 0)) return cur;
      }
      cur = cur.parentElement;
    }
    return anchor.parentElement;
  }

  function isComposerInputTarget(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest('[data-lexical-editor="true"]')) return true;
    if (el.isContentEditable) return true;
    const tag = String(el.tagName || '').toUpperCase();
    return tag === 'TEXTAREA';
  }

  function readCaretClientX(targetEl) {
    try {
      const sel = W.getSelection && W.getSelection();
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0).cloneRange();
        range.collapse(true);
        const rects = range.getClientRects ? range.getClientRects() : null;
        if (rects && rects.length > 0 && rects[0].left > 0) return rects[0].left;
        const br = range.getBoundingClientRect ? range.getBoundingClientRect() : null;
        if (br && br.left > 0) return br.left;
      }
    } catch {}
    if (targetEl && targetEl.getBoundingClientRect) {
      const r = targetEl.getBoundingClientRect();
      if (r && r.width > 0) return r.left + r.width * 0.5;
    }
    return W.innerWidth * 0.5;
  }

  // ── WebGL2 Soft Aurora + Typing Water-Ripple Shader ──────────────────
  const VERT_SRC = `#version 300 es
  precision highp float;
  const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
  out vec2 vUv;
  void main() {
    vec2 p = P[gl_VertexID];
    vUv = p * 0.5 + 0.5;
    gl_Position = vec4(p, 0.0, 1.0);
  }`;

  const FRAG_SRC = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;

  uniform vec2 uRes;
  uniform float uTime;
  uniform float uDark;
  uniform float uAlpha;
  uniform vec3 uC1;
  uniform vec3 uC2;
  uniform vec3 uC3;
  uniform float uBass;
  uniform float uMid;
  uniform float uTreble;
  uniform float uEnergy;
  uniform float uPulse;
  uniform float uTypeX;
  uniform float uTypeGlow;
  uniform float uRippleX;
  uniform float uRippleAge;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.82, 0.57, -0.57, 0.82);
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = rot * p * 1.92 + vec2(1.7, 0.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float x = uv.x;
    float y = uv.y;

    float sideFade = smoothstep(0.0, 0.16, x) * smoothstep(1.0, 0.84, x);
    float topFade = smoothstep(1.0, 0.55, y);

    float t = uTime;
    float breathe = 1.0 + uBass * 0.34 + uPulse * 0.22;
    float waveAmp = 0.045 + uBass * 0.055 + uMid * 0.032;

    float w1 = sin(x * 3.14159 * 1.45 + t * 0.62) * waveAmp
             + sin(x * 3.14159 * 2.8 - t * 0.41) * (waveAmp * 0.45);
    float w2 = cos(x * 3.14159 * 1.85 - t * 0.51 + 1.1) * (waveAmp * 0.85)
             + sin(x * 3.14159 * 3.6 + t * 0.78) * (0.015 + uTreble * 0.025);

    float n1 = fbm(vec2(x * 2.4 + t * 0.14, y * 1.8 - t * 0.09));
    float n2 = fbm(vec2(x * 3.3 - t * 0.18 + 3.1, y * 2.2 - t * 0.12));

    float reach1 = (0.30 + uEnergy * 0.15 + uBass * 0.12) * breathe;
    float reach2 = (0.22 + uMid * 0.14 + uPulse * 0.10) * breathe;

    float d1 = max(0.0, y - (0.04 + w1 * 0.55));
    float d2 = max(0.0, y - (0.06 + w2 * 0.65));

    float band1 = exp(-pow(d1 / max(0.14, reach1), 1.65)) * (0.72 + 0.42 * n1);
    float band2 = exp(-pow(d2 / max(0.11, reach2), 1.85)) * (0.65 + 0.48 * n2);

    float crestY = 0.11 + w1 * 0.65 + (n1 - 0.5) * 0.09 + uBass * 0.07;
    float crest = exp(-pow((y - crestY) / (0.055 + uMid * 0.035), 2.0)) * (0.36 + uTreble * 0.34 + uPulse * 0.28);

    // ── Idea 1: Soft water-surface typing spotlight & horizontal ripple ──
    float dxCaret = (x - uTypeX) / 0.15;
    float dyCaret = (y - (0.14 + w1 * 0.45)) / 0.20;
    float typeBloom = exp(-(dxCaret * dxCaret + dyCaret * dyCaret)) * uTypeGlow;

    float ripFade = (1.0 - clamp(uRippleAge, 0.0, 1.0));
    ripFade = ripFade * ripFade;
    float ripRadius = uRippleAge * 0.36;
    float distRip = abs(x - uRippleX) - ripRadius;
    float ripRing = exp(-pow(distRip / (0.048 + uRippleAge * 0.04), 2.0))
                  * exp(-pow((y - (crestY + 0.03)) / 0.13, 2.0))
                  * ripFade;

    float colorShift = clamp(x * 0.78 + (n1 - 0.5) * 0.38 + sin(t * 0.28) * 0.12, 0.0, 1.0);
    vec3 colA = mix(uC1, uC2, smoothstep(0.08, 0.92, colorShift));
    vec3 colB = mix(uC2, uC3, smoothstep(0.12, 0.88, 1.0 - colorShift + (n2 - 0.5) * 0.25));
    vec3 typeTint = mix(mix(uC2, uC3, 0.55), vec3(1.0), 0.28);

    vec3 rgb = colA * (band1 * 0.78)
             + colB * (band2 * 0.62)
             + mix(uC3, vec3(1.0), 0.22) * (crest * 0.55)
             + typeTint * (typeBloom * 0.44 + ripRing * 0.52);

    float intensity = (0.36 + uEnergy * 0.28 + uBass * 0.22 + uPulse * 0.16);
    float modeScale = uDark > 0.5 ? 1.0 : 0.72;
    float musicA = (band1 * 0.56 + band2 * 0.44 + crest * 0.38) * intensity;
    float typeA = (typeBloom * 0.34 + ripRing * 0.38);
    float alpha = clamp((musicA + typeA) * modeScale * sideFade * topFade * uAlpha, 0.0, 0.90);

    fragColor = vec4(rgb * alpha, alpha);
  }`;

  function createGlRenderer(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) return null;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }

    const vao = gl.createVertexArray();
    const u = {};
    for (const k of ['uRes', 'uTime', 'uDark', 'uAlpha', 'uC1', 'uC2', 'uC3', 'uBass', 'uMid', 'uTreble', 'uEnergy', 'uPulse', 'uTypeX', 'uTypeGlow', 'uRippleX', 'uRippleAge']) {
      u[k] = gl.getUniformLocation(prog, k);
    }

    return {
      kind: 'webgl2',
      draw(w, h, dpr, st) {
        const bw = Math.max(2, Math.round(w * dpr));
        const bh = Math.max(2, Math.round(h * dpr));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        gl.viewport(0, 0, bw, bh);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(prog);
        gl.bindVertexArray(vao);
        gl.uniform2f(u.uRes, bw, bh);
        gl.uniform1f(u.uTime, st.time);
        gl.uniform1f(u.uDark, st.dark ? 1.0 : 0.0);
        gl.uniform1f(u.uAlpha, st.alpha);
        gl.uniform3f(u.uC1, st.c1[0], st.c1[1], st.c1[2]);
        gl.uniform3f(u.uC2, st.c2[0], st.c2[1], st.c2[2]);
        gl.uniform3f(u.uC3, st.c3[0], st.c3[1], st.c3[2]);
        gl.uniform1f(u.uBass, st.b);
        gl.uniform1f(u.uMid, st.m);
        gl.uniform1f(u.uTreble, st.t);
        gl.uniform1f(u.uEnergy, st.e);
        gl.uniform1f(u.uPulse, st.p);
        gl.uniform1f(u.uTypeX, st.typeX);
        gl.uniform1f(u.uTypeGlow, st.typeGlow);
        gl.uniform1f(u.uRippleX, st.rippleX);
        gl.uniform1f(u.uRippleAge, st.rippleAge);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose() {
        try {
          gl.deleteVertexArray(vao);
          gl.deleteProgram(prog);
        } catch {}
      }
    };
  }

  function create2DRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    return {
      kind: '2d',
      draw(w, h, dpr, st) {
        const bw = Math.max(2, Math.round(w * dpr));
        const bh = Math.max(2, Math.round(h * dpr));
        if (canvas.width !== bw || canvas.height !== bh) {
          canvas.width = bw;
          canvas.height = bh;
        }
        ctx.clearRect(0, 0, bw, bh);
        const reach = bh * (0.48 + st.b * 0.24 + st.p * 0.14);
        const shiftX = Math.sin(st.time * 0.45) * bw * 0.14;
        const g1 = ctx.createRadialGradient(bw * 0.35 + shiftX, bh * 1.05, 8, bw * 0.35 + shiftX, bh, reach * 1.15);
        g1.addColorStop(0, rgb01ToCss(st.c1, (0.36 + st.e * 0.24) * st.alpha));
        g1.addColorStop(0.55, rgb01ToCss(st.c2, (0.18 + st.m * 0.14) * st.alpha));
        g1.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g1;
        ctx.fillRect(0, 0, bw, bh);

        const g2 = ctx.createRadialGradient(bw * 0.68 - shiftX, bh * 1.05, 8, bw * 0.68 - shiftX, bh, reach);
        g2.addColorStop(0, rgb01ToCss(st.c3, (0.32 + st.b * 0.20) * st.alpha));
        g2.addColorStop(0.6, rgb01ToCss(st.c2, (0.14 + st.t * 0.14) * st.alpha));
        g2.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, bw, bh);

        if (st.typeGlow > 0.01) {
          const tx = bw * st.typeX;
          const gt = ctx.createRadialGradient(tx, bh * 0.92, 4, tx, bh * 0.88, bh * 0.62);
          gt.addColorStop(0, rgb01ToCss(st.c3, 0.38 * st.typeGlow * st.alpha));
          gt.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = gt;
          ctx.fillRect(0, 0, bw, bh);
        }
      },
      dispose() {}
    };
  }

  // ── Controller State ─────────────────────────────────────────────────
  const state = {
    playing: false,
    title: '',
    artist: '',
    targetC1: [0.31, 0.55, 1.0],
    targetC2: [0.55, 0.36, 0.96],
    targetC3: [0.22, 0.74, 0.97],
    c1: [0.31, 0.55, 1.0],
    c2: [0.55, 0.36, 0.96],
    c3: [0.22, 0.74, 0.97],
    tb: 0, tm: 0, tt: 0, te: 0, tp: 0,
    b: 0, m: 0, t: 0, e: 0, p: 0,
    // Typing feedback states (Idea 1 + Idea 2)
    targetTypeX: 0.5,
    typeX: 0.5,
    typeGlow: 0,
    rippleX: 0.5,
    rippleAge: 1.0,
    barCaretPct: 50,
    barEnergy: 0,
    alpha: 0,
    time: 0,
    dark: true,
    lastAudioAt: 0,
    lastFrameAt: 0,
    rafId: 0,
    destroyed: false
  };

  let hostEl = null;
  let canvasEl = null;
  let renderer = null;
  let seatEl = null;
  let composerEl = null;
  let typingBarEl = null;
  let sweepTimer = 0;
  let mountCheckTimer = 0;

  function ensureMounted() {
    if (state.destroyed) return false;
    ensureStyle();
    const targetSeat = findSeatContainer();
    if (!targetSeat) return false;

    if (seatEl !== targetSeat || !hostEl || !hostEl.isConnected) {
      if (hostEl && hostEl.parentElement) {
        try { hostEl.remove(); } catch {}
      }
      if (renderer) {
        try { renderer.dispose(); } catch {}
        renderer = null;
      }
      seatEl = targetSeat;
      const cs = W.getComputedStyle(seatEl);
      if (cs && cs.position === 'static') {
        seatEl.style.position = 'relative';
      }
      hostEl = D.createElement('div');
      hostEl.className = HOST_CLASS;
      hostEl.setAttribute('aria-hidden', 'true');
      canvasEl = D.createElement('canvas');
      canvasEl.className = CANVAS_CLASS;
      hostEl.appendChild(canvasEl);
      seatEl.insertBefore(hostEl, seatEl.firstChild);
      renderer = createGlRenderer(canvasEl) || create2DRenderer(canvasEl);
    }
    return Boolean(hostEl && canvasEl && renderer);
  }

  function ensureTypingBar(fromEl) {
    if (state.destroyed) return null;
    ensureStyle();
    const box = findComposerBox(fromEl);
    if (!box) return null;
    if (composerEl !== box || !typingBarEl || !typingBarEl.isConnected) {
      if (typingBarEl && typingBarEl.parentElement) {
        try { typingBarEl.remove(); } catch {}
      }
      composerEl = box;
      const cs = W.getComputedStyle(composerEl);
      if (cs && cs.position === 'static') {
        composerEl.style.position = 'relative';
      }
      typingBarEl = D.createElement('div');
      typingBarEl.className = TYPING_BAR_CLASS;
      typingBarEl.setAttribute('aria-hidden', 'true');
      composerEl.appendChild(typingBarEl);
    }
    return typingBarEl;
  }

  function updateTypingBarVisual() {
    if (!typingBarEl || !typingBarEl.isConnected) return;
    const e = state.barEnergy;
    const isSweeping = typingBarEl.getAttribute('data-sweep') === '1';
    if (e < 0.008 && !isSweeping) {
      typingBarEl.style.opacity = '0';
      return;
    }
    if (state.playing) {
      typingBarEl.style.setProperty('--ag-ma-c1', rgb01ToCss(state.c1));
      typingBarEl.style.setProperty('--ag-ma-c2', rgb01ToCss(state.c2));
      typingBarEl.style.setProperty('--ag-ma-c3', rgb01ToCss(state.c3));
    } else {
      typingBarEl.style.removeProperty('--ag-ma-c1');
      typingBarEl.style.removeProperty('--ag-ma-c2');
      typingBarEl.style.removeProperty('--ag-ma-c3');
    }
    typingBarEl.style.setProperty('--ag-ma-cx', state.barCaretPct.toFixed(1) + '%');
    typingBarEl.style.setProperty('--ag-ma-sx', (0.38 + e * 0.62).toFixed(3));
    typingBarEl.style.opacity = isSweeping ? '0.95' : Math.min(0.92, e * 0.92).toFixed(3);
  }

  function triggerTypingPulse(targetEl, isSend) {
    if (state.destroyed) return;
    const caretX = readCaretClientX(targetEl);

    if (hostEl && hostEl.isConnected) {
      const hr = hostEl.getBoundingClientRect();
      if (hr.width > 10) {
        const nx = Math.max(0.06, Math.min(0.94, (caretX - hr.left) / hr.width));
        state.targetTypeX = nx;
        state.rippleX = nx;
        state.rippleAge = 0.0;
      }
    }

    const bar = ensureTypingBar(targetEl);
    if (bar && composerEl) {
      const cr = composerEl.getBoundingClientRect();
      if (cr.width > 10) {
        state.barCaretPct = Math.max(8, Math.min(92, ((caretX - cr.left) / cr.width) * 100));
      }
      if (isSend) {
        bar.setAttribute('data-sweep', '1');
        if (sweepTimer) clearTimeout(sweepTimer);
        sweepTimer = setTimeout(() => {
          sweepTimer = 0;
          if (typingBarEl) typingBarEl.removeAttribute('data-sweep');
        }, 480);
      }
    }

    state.typeGlow = Math.min(1.0, Math.max(state.typeGlow + 0.42, 0.58));
    state.barEnergy = Math.min(1.0, Math.max(state.barEnergy + 0.52, 0.72));
    startLoop();
  }

  function onKeyDown(ev) {
    if (state.destroyed || !isComposerInputTarget(ev.target)) return;
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const k = ev.key || '';
    if (k === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      triggerTypingPulse(ev.target, true);
      return;
    }
    if (k.length === 1 || k === 'Backspace' || k === 'Delete' || k === 'Process') {
      triggerTypingPulse(ev.target, false);
    }
  }

  function onInput(ev) {
    if (state.destroyed || !isComposerInputTarget(ev.target)) return;
    triggerTypingPulse(ev.target, false);
  }

  function setPrismYield(active) {
    const de = D.documentElement;
    if (!de) return;
    if (active) de.setAttribute('data-ag-music-aurora-active', '1');
    else de.removeAttribute('data-ag-music-aurora-active');
  }

  function lerpColor(cur, tgt, k) {
    cur[0] += (tgt[0] - cur[0]) * k;
    cur[1] += (tgt[1] - cur[1]) * k;
    cur[2] += (tgt[2] - cur[2]) * k;
  }

  function tick(now) {
    state.rafId = 0;
    if (state.destroyed) return;

    if (D.hidden) {
      state.lastFrameAt = now;
      if (state.playing) state.rafId = W.requestAnimationFrame(tick);
      return;
    }

    const dt = state.lastFrameAt ? Math.min(0.08, Math.max(0.004, (now - state.lastFrameAt) / 1000)) : 0.016;
    state.lastFrameAt = now;

    if (now - state.lastAudioAt > 250) {
      state.tb *= 0.90;
      state.tm *= 0.90;
      state.tt *= 0.90;
      state.te *= 0.90;
      state.tp *= 0.86;
    }

    const colorK = 1 - Math.exp(-dt * 3.8);
    lerpColor(state.c1, state.targetC1, colorK);
    lerpColor(state.c2, state.targetC2, colorK);
    lerpColor(state.c3, state.targetC3, colorK);

    const audK = 1 - Math.exp(-dt * 12.0);
    state.b += (state.tb - state.b) * audK;
    state.m += (state.tm - state.m) * audK;
    state.t += (state.tt - state.t) * audK;
    state.e += (state.te - state.e) * audK;
    state.p += (state.tp - state.p) * audK;

    // Smooth typing feedback decay
    state.typeX += (state.targetTypeX - state.typeX) * (1 - Math.exp(-dt * 14.0));
    state.typeGlow *= Math.exp(-dt * 3.2);
    if (state.typeGlow < 0.004) state.typeGlow = 0;
    if (state.rippleAge < 1.0) {
      state.rippleAge = Math.min(1.0, state.rippleAge + dt * 1.55);
    }
    state.barEnergy *= Math.exp(-dt * 4.6);
    if (state.barEnergy < 0.004) state.barEnergy = 0;

    const targetAlpha = state.playing ? 1.0 : 0.0;
    const alphaK = 1 - Math.exp(-dt * (state.playing ? 3.5 : 4.2));
    state.alpha += (targetAlpha - state.alpha) * alphaK;

    state.time += dt * (0.42 + state.m * 0.52 + state.e * 0.25);
    state.dark = !isLightTheme();

    if (ensureMounted()) {
      const active = state.alpha > 0.015;
      hostEl.setAttribute('data-active', active ? '1' : '0');
      setPrismYield(state.playing);

      if (active) {
        const rect = hostEl.getBoundingClientRect();
        if (rect.width > 10 && rect.height > 10) {
          if (hostEl.style.clipPath) hostEl.style.clipPath = '';
          const dpr = Math.min(1.5, Math.max(1, W.devicePixelRatio || 1));
          renderer.draw(rect.width, rect.height, dpr, state);
        }
      }
    }

    updateTypingBarVisual();

    const needsMoreFrames =
      state.playing ||
      state.alpha > 0.015 ||
      state.typeGlow > 0.004 ||
      state.rippleAge < 1.0 ||
      state.barEnergy > 0.004;

    if (needsMoreFrames) {
      state.rafId = W.requestAnimationFrame(tick);
    } else {
      setPrismYield(false);
      if (canvasEl) {
        canvasEl.width = 1;
        canvasEl.height = 1;
      }
    }
  }

  function startLoop() {
    if (state.destroyed || state.rafId) return;
    state.lastFrameAt = performance.now();
    state.rafId = W.requestAnimationFrame(tick);
  }

  function rgb01ToHex(c) {
    const h = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
    return `#${h(c[0])}${h(c[1])}${h(c[2])}`;
  }

  let lastTrackStartAt = 0;
  let lastNonEmptyTitle = '';
  let lastMediaKeyAt = 0;

  function onGlobalMediaKey(ev) {
    if (ev.key === 'MediaTrackNext' || ev.key === 'MediaTrackPrevious') {
      lastMediaKeyAt = performance.now();
    }
  }
  W.addEventListener('keydown', onGlobalMediaKey, true);

  function triggerRippleAtClientX(clientX, strength = 0.72) {
    if (state.destroyed || !Number.isFinite(clientX)) return false;
    if (hostEl && hostEl.isConnected) {
      const hr = hostEl.getBoundingClientRect();
      if (hr.width > 10) {
        const nx = Math.max(0.06, Math.min(0.94, (clientX - hr.left) / hr.width));
        state.targetTypeX = nx;
        state.rippleX = nx;
        state.rippleAge = 0.0;
      }
    }
    const s = Math.max(0.2, Math.min(1.0, Number(strength) || 0.72));
    state.typeGlow = Math.min(1.0, Math.max(state.typeGlow + s * 0.55, s));
    startLoop();
    return true;
  }

  const api = {
    version: VERSION,
    onTrack(payload) {
      if (!payload || typeof payload !== 'object') return;
      const prevPlaying = state.playing;
      state.playing = Boolean(payload.playing);
      if (typeof payload.title === 'string') state.title = payload.title;
      if (typeof payload.artist === 'string') state.artist = payload.artist;
      if (Array.isArray(payload.colors) && payload.colors.length >= 3) {
        state.targetC1 = hexToRgb01(payload.colors[0], state.targetC1);
        state.targetC2 = hexToRgb01(payload.colors[1], state.targetC2);
        state.targetC3 = hexToRgb01(payload.colors[2], state.targetC3);
      }
      const now = performance.now();
      const curTitle = String(state.title || '').trim();
      const trackChanged = Boolean(curTitle && lastNonEmptyTitle && curTitle !== lastNonEmptyTitle);
      const elapsedSec = lastTrackStartAt > 0 ? (now - lastTrackStartAt) / 1000 : 999;
      // Media key pressed recently, or skipped mid-song (< 90s into previous track) => manual switch
      const manual = trackChanged && (now - lastMediaKeyAt < 5000 || elapsedSec < 90);
      if (curTitle && curTitle !== lastNonEmptyTitle) {
        lastNonEmptyTitle = curTitle;
        lastTrackStartAt = now;
      } else if (curTitle && !lastTrackStartAt) {
        lastTrackStartAt = now;
      }

      if (state.playing) {
        ensureMounted();
        startLoop();
      } else {
        state.tb = state.tm = state.tt = state.te = state.tp = 0;
        startLoop();
      }
      try {
        W.dispatchEvent(new CustomEvent('ag-music-aurora:track', {
          detail: {
            playing: state.playing,
            title: state.title,
            artist: state.artist,
            colors: [rgb01ToHex(state.targetC1), rgb01ToHex(state.targetC2), rgb01ToHex(state.targetC3)],
            trackChanged,
            manual,
          },
        }));
      } catch {}
    },
    onAudio(b, m, t, e, p) {
      state.tb = Number(b) || 0;
      state.tm = Number(m) || 0;
      state.tt = Number(t) || 0;
      state.te = Number(e) || 0;
      state.tp = Number(p) || 0;
      state.lastAudioAt = performance.now();
      if (state.playing) startLoop();
    },
    getAudioFrame() {
      return {
        playing: state.playing,
        title: state.title,
        artist: state.artist,
        colors: [rgb01ToHex(state.c1), rgb01ToHex(state.c2), rgb01ToHex(state.c3)],
        b: state.b,
        m: state.m,
        t: state.t,
        e: state.e,
        p: state.p,
        alpha: state.alpha,
      };
    },
    triggerRippleAt: triggerRippleAtClientX,
    getState() {
      return {
        version: VERSION,
        playing: state.playing,
        title: state.title,
        artist: state.artist,
        mounted: Boolean(hostEl && hostEl.isConnected),
        typingBarMounted: Boolean(typingBarEl && typingBarEl.isConnected),
        renderer: renderer ? renderer.kind : null,
        alpha: Number(state.alpha.toFixed(3))
      };
    },
    destroy() {
      state.destroyed = true;
      W.removeEventListener('keydown', onGlobalMediaKey, true);
      D.removeEventListener('keydown', onKeyDown, true);
      D.removeEventListener('input', onInput, true);
      if (state.rafId) {
        try { W.cancelAnimationFrame(state.rafId); } catch {}
        state.rafId = 0;
      }
      if (sweepTimer) {
        clearTimeout(sweepTimer);
        sweepTimer = 0;
      }
      if (mountCheckTimer) {
        clearInterval(mountCheckTimer);
        mountCheckTimer = 0;
      }
      setPrismYield(false);
      if (renderer) {
        try { renderer.dispose(); } catch {}
        renderer = null;
      }
      if (hostEl) {
        try { hostEl.remove(); } catch {}
        hostEl = null;
      }
      if (typingBarEl) {
        try { typingBarEl.remove(); } catch {}
        typingBarEl = null;
      }
      const st = D.getElementById(STYLE_ID);
      if (st) {
        try { st.remove(); } catch {}
      }
      delete W.__agMusicAurora;
    }
  };

  D.addEventListener('keydown', onKeyDown, true);
  D.addEventListener('input', onInput, true);

  mountCheckTimer = setInterval(() => {
    if (state.destroyed) return;
    if (state.playing && (!hostEl || !hostEl.isConnected || seatEl !== findSeatContainer())) {
      ensureMounted();
    }
  }, 1200);

  ensureStyle();
  W.__agMusicAurora = api;
})(typeof window !== 'undefined' ? window : globalThis);

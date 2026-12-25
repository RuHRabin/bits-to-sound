/* Bits to Sound
   Every sound on this page is calculated in the browser with the Web Audio API.
   Every picture is drawn from the same numbers on a 2D canvas. No libraries. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const SR = 44100;
const fmt = n => n.toLocaleString('en-US');
const bin16 = q => { const u = q & 0xffff; let s = ''; for (let i = 15; i >= 0; i--) { s += (u >> i) & 1; if (i % 4 === 0 && i) s += ' '; } return s; };
const fmtHz = f => f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + ' kHz' : Math.round(f) + ' Hz';
const q16 = v => Math.round(Math.max(-1, Math.min(1, v)) * 32767);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

/* ---------------- theme ---------------- */
const root = document.documentElement;
const MODES = ['system', 'light', 'dark'];
const mq = matchMedia('(prefers-color-scheme: light)');
let P = {};
function readPalette() {
  const cs = getComputedStyle(root), g = k => cs.getPropertyValue(k).trim();
  P = { bg: g('--bg'), bg2: g('--bg2'), line: g('--line'), ink: g('--ink'), mute: g('--mute'), dim: g('--dim'), acc: g('--acc'), acc2: g('--acc2'), blue: g('--blue') };
}
function applyTheme(mode) {
  const t = mode === 'system' ? (mq.matches ? 'light' : 'dark') : mode;
  root.dataset.theme = t; root.dataset.mode = mode; store.set('bts-theme', mode);
  document.querySelector('meta[name=theme-color]').setAttribute('content', t === 'light' ? '#ffffff' : '#0a0a0a');
  document.querySelectorAll('#themes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === mode));
  readPalette();
}
applyTheme(store.get('bts-theme') || 'system');
mq.addEventListener?.('change', () => { if (root.dataset.mode === 'system') applyTheme('system'); });
$('themes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) applyTheme(b.dataset.m); });
$('themeBtn').addEventListener('click', () => applyTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));

/* ---------------- audio core ---------------- */
let ac = null, out, an, muted = false, tbuf;
function A() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createGain(); out.gain.value = muted ? 0 : .9;
    an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .78;
    const comp = ac.createDynamicsCompressor();
    out.connect(an); an.connect(comp); comp.connect(ac.destination);
    tbuf = new Float32Array(an.fftSize);
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
  return ac;
}
$('snd').addEventListener('click', () => {
  muted = !muted; $('snd').setAttribute('aria-pressed', !muted); $('snd').lastElementChild.textContent = muted ? 'Sound off' : 'Sound on';
  if (ac) out.gain.setTargetAtTime(muted ? 0 : .9, ac.currentTime, .03);
});
function playBuf(data, gain = 1) {
  A(); const b = ac.createBuffer(1, data.length, ac.sampleRate); b.copyToChannel(data, 0);
  const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = gain; s.buffer = b; s.connect(g); g.connect(out); s.start(); return s;
}
// A loop plays samples that this script calculates itself, quantised to 16 bits.
function makeLoop() {
  let src = null, g = null;
  return {
    play(gen, f) {
      A(); const sr = ac.sampleRate, cyc = Math.max(1, Math.round(f * .4)), len = Math.round(sr * cyc / f), b = ac.createBuffer(1, len, sr), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = q16(gen((i * cyc / len) % 1)) / 32767 * .5;
      const s = ac.createBufferSource(), ng = ac.createGain(); s.buffer = b; s.loop = true;
      ng.gain.setValueAtTime(0, ac.currentTime); ng.gain.linearRampToValueAtTime(1, ac.currentTime + .03);
      s.connect(ng); ng.connect(out); s.start(); this.stop(); src = s; g = ng;
    },
    stop() { if (!src) return; const t = ac.currentTime; g.gain.setTargetAtTime(0, t, .015); src.stop(t + .1); src = null; },
    get on() { return !!src; }
  };
}
const loops = { wave: makeLoop(), shape: makeLoop(), hero: makeLoop(), sReal: makeLoop(), sStore: makeLoop() };
const LB = { wave: 'wplay', shape: 'splay', sReal: 'sp1', sStore: 'sp2' };
const stoppers = {}, live = new Set();
function quiet(except) {
  for (const k in loops) if (k !== except && loops[k].on) { loops[k].stop(); if (LB[k]) $(LB[k]).setAttribute('aria-pressed', 'false'); }
  if (except !== 'song' && playing) stopSong();
  if (except !== 'bit') endBuzz();
  for (const k in stoppers) if (k !== except) stoppers[k]();
}

/* ---------------- canvas registry ---------------- */
const views = [];
const io = new IntersectionObserver(es => es.forEach(e => { const v = views.find(v => v.c === e.target); if (v) v.vis = e.isIntersecting; }));
function view(id, draw) {
  const c = $(id), v = { c, g: c.getContext('2d'), w: 0, h: 0, vis: false, draw, mx: -1, my: -1, frame: 0 };
  const ro = new ResizeObserver(() => { const d = Math.min(devicePixelRatio || 1, 2); v.w = c.clientWidth; v.h = c.clientHeight; c.width = v.w * d; c.height = v.h * d; v.g.setTransform(d, 0, 0, d, 0, 0); });
  ro.observe(c); io.observe(c);
  c.addEventListener('pointermove', e => { const r = c.getBoundingClientRect(); v.mx = e.clientX - r.left; v.my = e.clientY - r.top; });
  c.addEventListener('pointerleave', () => { v.mx = -1; });
  views.push(v); return v;
}

/* ---------------- the bit tape ---------------- */
let liveUntil = 0;
function samples(t, n) {
  const isLive = ac && an && (playing || Object.values(loops).some(l => l.on) || live.size > 0 || buzzing || Date.now() < liveUntil);
  if (isLive) { an.getFloatTimeDomainData(tbuf); return { d: tbuf, live: true }; }
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = .55 * Math.sin(i * .045 + t * .0024) + .22 * Math.sin(i * .17 - t * .0013) + .08 * Math.sin(i * .6 + t * .004);
  return { d, live: false };
}
const tapeGeo = h => { const cell = Math.max(3, Math.min(12, (h * .62 - 8) / 16)); return { cell, top: h - cell * 16 - 8 }; };
function tape(v, t, dark, valId, statId) {
  const { g, w, h } = v; g.clearRect(0, 0, w, h);
  const ink = dark ? '#ededed' : P.ink, faint = dark ? '#262626' : P.line, sig = dark ? '#f6821f' : P.acc, hi = dark ? '#ff4d6d' : P.blue;
  const cell = dark ? Math.max(3, Math.min(10, (h - 14) / 16)) : tapeGeo(h).cell;
  const top = dark ? h - cell * 16 - 7 : tapeGeo(h).top;
  const cols = Math.floor(w / cell), { d, live } = samples(t, cols * 6), stride = Math.max(1, Math.floor(d.length / cols));
  const hov = v.mx >= 0 ? Math.floor(v.mx / cell) : -1;
  if (!dark) {
    g.strokeStyle = faint; g.lineWidth = 1; g.setLineDash([3, 4]); g.beginPath(); g.moveTo(0, top / 2); g.lineTo(w, top / 2); g.stroke(); g.setLineDash([]);
    const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
    g.beginPath();
    if (drawn) { for (let i = 0; i < DN; i++) { const x = i / (DN - 1) * w, y = top / 2 - drawn[i] * (top / 2 - 12); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.lineWidth = 3; }
    else { for (let c = 0; c < cols; c++) { const s = d[c * stride], y = top / 2 - s * (top / 2 - 12); c ? g.lineTo(c * cell + cell / 2, y) : g.moveTo(cell / 2, y); } g.lineWidth = 2; }
    g.strokeStyle = grd; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
  }
  for (let c = 0; c < cols; c++) {
    const u = q16(d[c * stride]) & 0xffff, x = c * cell;
    for (let r = 0; r < 16; r++) {
      const bit = (u >> (15 - r)) & 1, y = top + r * cell;
      if (bit) { g.fillStyle = c === hov ? hi : (r === 0 ? sig : ink); g.fillRect(x + .5, y + .5, cell - 1.5, cell - 1.5); }
      else { g.fillStyle = faint; g.fillRect(x + cell / 2 - .75, y + cell / 2 - .75, 1.5, 1.5); }
    }
  }
  if (v.frame++ % 6 === 0) {
    const c = hov >= 0 && hov < cols ? hov : cols - 1, q = q16(d[c * stride]);
    $(valId).innerHTML = `${hov >= 0 ? 'under pointer' : 'newest'}: <b>${bin16(q)}</b> = ${fmt(q)}`;
    if (statId) { $(statId).classList.toggle('live', live); $('tlive').textContent = live ? 'Live' : 'Preview'; }
  }
}
view('tape1', (v, t) => tape(v, t, false, 'tval1', 'tstat'));

/* draw-a-sound */
const DN = 200; let drawn = null, dragging = false, lastI = -1, heroF = 110, hT = 0;
const heroGen = () => { const d = drawn.slice(); return p => { const f = p * DN, i = Math.floor(f) % DN, k = f - Math.floor(f); return d[i] * (1 - k) + d[(i + 1) % DN] * k; }; };
function heroPlay() { if (!drawn) return; quiet('hero'); loops.hero.play(heroGen(), heroF); }
function drawAt(e) {
  const r = $('tape1').getBoundingClientRect(), { top } = tapeGeo(r.height), x = (e.clientX - r.left) / r.width;
  const val = Math.max(-1, Math.min(1, (top / 2 - (e.clientY - r.top)) / (top / 2 - 12))), i = Math.max(0, Math.min(DN - 1, Math.round(x * (DN - 1))));
  if (lastI < 0) drawn[i] = val;
  else { const a = Math.min(lastI, i), b = Math.max(lastI, i), va = lastI < i ? drawn[lastI] : val, vb = lastI < i ? val : drawn[lastI]; for (let j = a; j <= b; j++) drawn[j] = b === a ? val : va + (vb - va) * (j - a) / (b - a); }
  lastI = i; const now = performance.now(); if (now - hT > 70) { hT = now; heroPlay(); }
}
function setPitchBtn() { $('hlow').classList.toggle('on', heroF === 110); $('hhigh').classList.toggle('on', heroF === 330); }
$('tape1').addEventListener('pointerdown', e => {
  A(); if (!drawn) { drawn = new Float32Array(DN); for (let i = 0; i < DN; i++) drawn[i] = Math.sin(2 * Math.PI * i / DN) * .6; }
  dragging = true; lastI = -1; $('tape1').setPointerCapture(e.pointerId); $('tape').classList.add('drew'); $('tb').classList.add('drew'); setPitchBtn(); drawAt(e);
});
$('tape1').addEventListener('pointermove', e => { if (dragging) drawAt(e); });
['pointerup', 'pointercancel'].forEach(k => $('tape1').addEventListener(k, () => { if (dragging) { dragging = false; heroPlay(); } }));
$('hlow').addEventListener('click', () => { heroF = 110; setPitchBtn(); heroPlay(); });
$('hhigh').addEventListener('click', () => { heroF = 330; setPitchBtn(); heroPlay(); });
$('hstop').addEventListener('click', () => { loops.hero.stop(); drawn = null; $('tape').classList.remove('drew'); $('tb').classList.remove('drew'); });

/* ---------------- stage 1: one bit ---------------- */
let bit = 0, buzzing = null; const tr = [];
let spkPos = -.4, spkT = -.4;
function showBit(b) { $('sw').textContent = b; $('sw').classList.toggle('one', !!b); spkT = b ? 1 : -.4; }
function setBit(b, click) {
  bit = b; showBit(b);
  if (click) {
    A(); quiet('bit'); const n = Math.round(ac.sampleRate * .04), d = new Float32Array(n);
    for (let i = 0; i < n; i++) d[i] = (b ? 1 : -1) * .6 * Math.exp(-i / 180);
    playBuf(d); liveUntil = Date.now() + 300;
    $('bitnote').textContent = b ? '1 → cone pushed out. Click.' : '0 → cone pulled in. Click.';
  }
}

view('spk', v => {
  const { g, w, h } = v; spkPos += (spkT - spkPos) * .35; g.clearRect(0, 0, w, h);
  const S = Math.min(w * .9, h) * .38, cx = w * .44, cy = h / 2, dx = spkPos * S * .2, rx = cx + S * .3 + dx;
  g.fillStyle = P.ink; g.beginPath(); (g.roundRect ? g.roundRect(cx - S * .98, cy - S * .55, S * .44, S * 1.1, 6) : g.rect(cx - S * .98, cy - S * .55, S * .44, S * 1.1)); g.fill();
  g.beginPath(); g.moveTo(cx - S * .54, cy - S * .4); g.lineTo(rx, cy - S * .95); g.lineTo(rx, cy + S * .95); g.lineTo(cx - S * .54, cy + S * .4); g.closePath();
  g.fillStyle = P.bg2; g.fill(); g.strokeStyle = P.ink; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
  g.beginPath(); g.ellipse(rx, cy, S * .12, S * .95, 0, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.ellipse(rx, cy, S * .05, S * .24, 0, 0, 7); g.fillStyle = P.acc; g.fill();
  const push = Math.max(0, spkPos);
  if (push > .05) { g.strokeStyle = P.acc; g.lineWidth = 2; for (let i = 1; i <= 3; i++) { g.globalAlpha = push * (1 - i / 4); g.beginPath(); g.arc(rx, cy, S * .3 + i * S * .24, -.55, .55); g.stroke(); } g.globalAlpha = 1; }
  g.fillStyle = P.dim; g.font = '12px "Geist Mono",monospace'; g.fillText(spkT > 0 ? 'cone pushed out' : 'cone pulled in', 14, h - 14);
});
$('sw').addEventListener('click', () => setBit(bit ? 0 : 1, true));
$('sw').addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); setBit(bit ? 0 : 1, true); } });
function startBuzz(e) {
  e.preventDefault(); A(); quiet('bit'); if (buzzing) return;
  const o = ac.createOscillator(), gg = ac.createGain(); o.type = 'square'; o.frequency.value = 220; gg.gain.value = .12; o.connect(gg); gg.connect(out); o.start(); buzzing = o;
  $('bitnote').textContent = '0,1,0,1… 440 flips a second = a 220 Hz note.';
}
function endBuzz() { if (!buzzing) return; buzzing.stop(); buzzing = null; setBit(0); }
$('buzz').addEventListener('pointerdown', startBuzz);
['pointerup', 'pointerleave', 'pointercancel'].forEach(k => $('buzz').addEventListener(k, endBuzz));
view('trace', v => {
  const { g, w, h } = v;
  if (buzzing && v.frame++ % 4 === 0) { bit = bit ? 0 : 1; showBit(bit); }
  tr.push(bit); if (tr.length > w / 2) tr.shift(); g.clearRect(0, 0, w, h);
  g.strokeStyle = P.line; g.lineWidth = 1; [.28, .72].forEach(f => { g.beginPath(); g.moveTo(0, h * f); g.lineTo(w, h * f); g.stroke(); });
  g.fillStyle = P.dim; g.font = '12px "Geist Mono",monospace'; g.fillText('1', 10, h * .28 - 7); g.fillText('0', 10, h * .72 - 7);
  g.beginPath(); tr.forEach((b, i) => { const x = w - (tr.length - i) * 2, y = h * (b ? .28 : .72); if (!i) g.moveTo(x, y); else { g.lineTo(x, h * (tr[i - 1] ? .28 : .72)); g.lineTo(x, y); } });
  g.strokeStyle = P.acc; g.lineWidth = 2; g.stroke();
});

/* ---------------- stage 2: a number ---------------- */
const B = [...'0101101000110101'].map(Number); let flick = null;
$('bits').innerHTML = B.map((b, i) => `<button data-i="${i}" aria-label="bit ${16 - i}">${b}</button>`).join('');
const valOf = () => { let u = 0; B.forEach(b => u = u * 2 + b); return u >= 32768 ? u - 65536 : u; };
function paintBits(q) {
  const u = q & 0xffff;
  [...$('bits').children].forEach((el, i) => { const b = (u >> (15 - i)) & 1; el.textContent = b; el.classList.toggle('on', !!b); });
  $('num').textContent = fmt(q); $('mk').style.left = ((q + 32768) / 65535 * 100) + '%';
}
paintBits(valOf());
$('bits').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || flick) return; const i = +b.dataset.i; B[i] ^= 1; paintBits(valOf());
  A(); const n = Math.round(ac.sampleRate * .03), d = new Float32Array(n); for (let k = 0; k < n; k++) d[k] = (B[i] ? .5 : -.5) * Math.exp(-k / 150); playBuf(d, .6); $('numnote').textContent = '';
});
$('hold').addEventListener('click', () => {
  A(); quiet('number'); const n = ac.sampleRate, d = new Float32Array(n), v = valOf() / 32768 * .35;
  for (let i = 0; i < n; i++) d[i] = v * Math.min(1, i / 400, (n - i) / 400);
  playBuf(d); liveUntil = Date.now() + 1000;
  $('numnote').textContent = `44,100 copies of ${fmt(valOf())}… and almost nothing to hear. A number that never changes is silence.`;
});
$('noise').addEventListener('click', () => {
  A(); quiet('number'); const n = ac.sampleRate, d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * .3 * Math.min(1, (n - i) / 800);
  playBuf(d); liveUntil = Date.now() + 1000; const end = performance.now() + 1000;
  flick = () => {
    if (performance.now() > end) { flick = null; paintBits(valOf()); [...$('bits').children].forEach(el => el.classList.remove('flick')); return; }
    paintBits(Math.round((Math.random() * 2 - 1) * 32767)); [...$('bits').children].forEach(el => el.classList.toggle('flick', el.classList.contains('on')));
  };
  $('numnote').textContent = "Random numbers make noise, a hiss. Numbers that follow a pattern make a note. That's next.";
});

/* ---------------- stage 3: a wave ---------------- */
const fOf = () => 55 * Math.pow(32, $('wf').value / 1000), zOf = () => Math.round(24 * Math.pow(2048 / 24, $('wz').value / 1000));
view('wcv', v => {
  const { g, w, h } = v, f = fOf(), N = zOf(), mid = h / 2, amp = h * .38; g.clearRect(0, 0, w, h);
  g.strokeStyle = P.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
  const hov = v.mx >= 0 ? Math.round(v.mx / w * (N - 1)) : -1;
  if (N > 180) {
    const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
    g.beginPath(); for (let n = 0; n < N; n++) { const s = q16(Math.sin(2 * Math.PI * f * n / SR)) / 32767, x = n / (N - 1) * w, y = mid - s * amp; n ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = grd; g.lineWidth = 2; g.stroke();
  } else for (let n = 0; n < N; n++) {
    const s = q16(Math.sin(2 * Math.PI * f * n / SR)) / 32767, x = n / (N - 1) * w, y = mid - s * amp, on = n === hov;
    g.strokeStyle = on ? P.acc : P.dim; g.lineWidth = on ? 2 : 1; g.beginPath(); g.moveTo(x, mid); g.lineTo(x, y); g.stroke();
    g.fillStyle = on ? P.acc : P.ink; g.beginPath(); g.arc(x, y, on ? 5 : Math.max(1.5, Math.min(3.5, w / N / 3)), 0, 7); g.fill();
  }
  if (hov >= 0 && v.frame++ % 3 === 0) { const q = q16(Math.sin(2 * Math.PI * f * hov / SR)); $('wnote').textContent = `#${hov} → ${bin16(q)} = ${fmt(q)}`; }
});
// the sound may have been stopped while a timer waited, so each one checks before it plays
let rT = null;
function wUpd() {
  $('wfo').textContent = Math.round(fOf()) + ' Hz'; $('wzo').textContent = zOf() + ' samples';
  if (loops.wave.on) { clearTimeout(rT); rT = setTimeout(() => { if (loops.wave.on) loops.wave.play(p => Math.sin(2 * Math.PI * p), fOf()); }, 40); }
}
$('wf').addEventListener('input', wUpd); $('wz').addEventListener('input', wUpd); wUpd();
$('wplay').addEventListener('click', () => {
  if (loops.wave.on) { loops.wave.stop(); $('wplay').setAttribute('aria-pressed', 'false'); return; }
  quiet('wave'); loops.wave.play(p => Math.sin(2 * Math.PI * p), fOf()); $('wplay').setAttribute('aria-pressed', 'true');
});

/* ---------------- stage 4: shape ---------------- */
const SH = [p => Math.sin(2 * Math.PI * p), p => 1 - 4 * Math.abs(((p + .25) % 1) - .5), p => .8 * (2 * ((p + .5) % 1) - 1), p => .6 * (p < .5 ? 1 : -1)];
const SN = ['sine', 'triangle', 'saw', 'square'];
const morph = () => $('sm').value / 1000;
const shapeFn = m => { const i = Math.min(2, Math.floor(m)), k = m - i; return p => SH[i](p) * (1 - k) + SH[i + 1](p) * k; };
let harm = new Float32Array(16);
function sUpd() {
  const m = morph(), fn = shapeFn(m);
  $('smo').textContent = Number.isInteger(m) ? SN[m] : SN[Math.floor(m)] + ' → ' + SN[Math.ceil(m)];
  [...$('shapes').children].forEach(b => b.classList.toggle('on', +b.dataset.v === Math.round(m) && Math.abs(m - Math.round(m)) < .05));
  const M = 256, x = []; for (let i = 0; i < M; i++) x.push(fn(i / M)); let mx = 0;
  for (let k = 1; k <= 16; k++) { let re = 0, im = 0; for (let i = 0; i < M; i++) { re += x[i] * Math.cos(2 * Math.PI * k * i / M); im += x[i] * Math.sin(2 * Math.PI * k * i / M); } harm[k - 1] = Math.hypot(re, im); mx = Math.max(mx, harm[k - 1]); }
  harm = harm.map(v => v / (mx || 1));
  if (loops.shape.on) { clearTimeout(rT); rT = setTimeout(() => { if (loops.shape.on) loops.shape.play(fn, 220); }, 40); }
}
$('sm').addEventListener('input', sUpd);
$('shapes').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const from = morph(), to = +b.dataset.v, t0 = performance.now();
  const step = () => { const k = Math.min(1, (performance.now() - t0) / 450), e2 = 1 - Math.pow(1 - k, 3); $('sm').value = (from + (to - from) * e2) * 1000; sUpd(); if (k < 1) requestAnimationFrame(step); };
  step();
});
$('splay').addEventListener('click', () => {
  if (loops.shape.on) { loops.shape.stop(); $('splay').setAttribute('aria-pressed', 'false'); return; }
  quiet('shape'); loops.shape.play(shapeFn(morph()), 220); $('splay').setAttribute('aria-pressed', 'true');
});
sUpd();
view('scv', v => {
  const { g, w, h } = v, fn = shapeFn(morph()), mid = h / 2, amp = h * .36; g.clearRect(0, 0, w, h);
  g.strokeStyle = P.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
  g.beginPath(); for (let x = 0; x <= w; x++) { const y = mid - fn((x / w * 2) % 1) * amp; x ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.strokeStyle = grd; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke();
});
view('hcv', v => {
  const { g, w, h } = v; g.clearRect(0, 0, w, h); const bw = w / 16; g.font = '11px "Geist Mono",monospace';
  for (let k = 0; k < 16; k++) {
    const bh = (h - 34) * harm[k], x = k * bw + bw * .22;
    g.fillStyle = k ? P.ink : P.acc; g.globalAlpha = k ? .25 + .75 * harm[k] : 1; g.fillRect(x, h - 22 - bh, bw * .56, Math.max(1, bh)); g.globalAlpha = 1;
    if (w > 420 || k % 3 === 0) { g.fillStyle = P.dim; g.fillText(k ? '×' + (k + 1) : 'base', x, h - 7); }
  }
});


/* ---------------- physics: air ---------------- */
const afOf = () => 40 * Math.pow(25, $('af').value / 1000);
const aaOf = () => Math.pow(10, ($('aa').value / 1000 - 1) * 2);
const parts = []; { const r = rng(7); for (let i = 0; i < 900; i++) parts.push({ x: r(), y: r(), t: i % 45 === 0 }); }
const fmtLen = m => m >= 1 ? m.toFixed(2) + ' m' : (m * 100).toFixed(m < .1 ? 1 : 0) + ' cm';
let airOsc = null, airG = null;
function airStop() { if (!airOsc) return; airG.gain.setTargetAtTime(0, ac.currentTime, .02); airOsc.stop(ac.currentTime + .1); airOsc = null; live.delete('air'); $('aplay').setAttribute('aria-pressed', 'false'); $('aplay').textContent = 'Play this sound'; }
stoppers.air = airStop;
function airUpd() {
  const f = afOf(), a = aaOf(); $('afo').textContent = Math.round(f) + ' Hz'; $('aao').textContent = (20 * Math.log10(a)).toFixed(0) + ' dBFS';
  $('aread').textContent = `λ = ${fmtLen(343 / f)} · one push every ${(1000 / f).toFixed(2)} ms`;
  if (airOsc) { airOsc.frequency.setTargetAtTime(f, ac.currentTime, .03); airG.gain.setTargetAtTime(a * .3, ac.currentTime, .03); }
}
$('af').addEventListener('input', airUpd); $('aa').addEventListener('input', airUpd); airUpd();
$('aplay').addEventListener('click', () => {
  if (airOsc) { airStop(); return; } A(); quiet('air');
  airOsc = ac.createOscillator(); airG = ac.createGain(); airOsc.frequency.value = afOf();
  airG.gain.setValueAtTime(0, ac.currentTime); airG.gain.linearRampToValueAtTime(aaOf() * .3, ac.currentTime + .05);
  airOsc.connect(airG); airG.connect(out); airOsc.start(); live.add('air'); $('aplay').setAttribute('aria-pressed', 'true'); $('aplay').textContent = 'Stop';
});
view('acv', (v, t) => {
  const { g, w, h } = v; g.clearRect(0, 0, w, h);
  const f = afOf(), a = aaOf(), x0 = 58, fw = w - x0 - 8, lamPx = (343 / f) / 3 * fw, k = 2 * Math.PI / lamPx, shift = 70 * t / 1000;
  const ph = x => k * (x - shift), amp = a * Math.min(9, lamPx * .13);
  const fT = 12, fH = h * .66 - fT, pT = h * .74, pH = h * .22;
  for (let x = x0; x < w; x += 3) { const p = -Math.cos(ph(x - x0)); if (p > 0) { g.globalAlpha = p * a * .16; g.fillStyle = P.acc; g.fillRect(x, fT, 3, fH); } }
  g.globalAlpha = 1;
  for (const q of parts) { const bx = x0 + q.x * fw, y = fT + q.y * fH, dx = amp * Math.sin(ph(bx - x0)); g.globalAlpha = q.t ? 1 : .5; g.fillStyle = q.t ? P.acc : P.ink; g.beginPath(); g.arc(bx + dx, y, q.t ? 3.2 : 1.4, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  const s0 = amp * Math.sin(ph(0)), mid = fT + fH / 2;
  g.fillStyle = P.ink; g.fillRect(6, mid - fH * .26, 14, fH * .52);
  g.beginPath(); g.moveTo(20, mid - fH * .16); g.lineTo(40 + s0, mid - fH * .38); g.lineTo(40 + s0, mid + fH * .38); g.lineTo(20, mid + fH * .16); g.closePath();
  g.fillStyle = P.bg2; g.fill(); g.strokeStyle = P.ink; g.lineWidth = 2; g.stroke(); g.fillStyle = P.acc; g.fillRect(38 + s0, mid - fH * .1, 4, fH * .2);
  // wavelength bracket between two compressions
  const n = Math.ceil(((20 - shift % lamPx) * k - Math.PI) / (2 * Math.PI)), xa = x0 + shift % lamPx + (Math.PI + 2 * Math.PI * n) / k, yb = fT + fH + 10;
  g.strokeStyle = P.ink; g.fillStyle = P.ink; g.lineWidth = 1; g.font = '12px "Geist Mono",monospace';
  if (lamPx < fw - 30 && xa + lamPx < w - 6) {
    g.beginPath(); g.moveTo(xa, yb - 5); g.lineTo(xa, yb + 5); g.moveTo(xa, yb); g.lineTo(xa + lamPx, yb); g.moveTo(xa + lamPx, yb - 5); g.lineTo(xa + lamPx, yb + 5); g.stroke();
    const lab = 'λ ' + fmtLen(343 / f), tw = g.measureText(lab).width; if (lamPx > tw + 12) { g.fillStyle = P.bg2; g.fillRect(xa + lamPx / 2 - tw / 2 - 4, yb - 8, tw + 8, 16); g.fillStyle = P.ink; g.fillText(lab, xa + lamPx / 2 - tw / 2, yb + 4); }
  } else { g.fillStyle = P.dim; g.fillText(`λ ${fmtLen(343 / f)}: longer than this 3 m strip`, x0, yb + 4); }
  g.strokeStyle = P.line; g.beginPath(); g.moveTo(x0, pT + pH / 2); g.lineTo(w, pT + pH / 2); g.stroke();
  const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
  g.beginPath(); for (let x = x0; x <= w; x += 2) { const y = pT + pH / 2 + Math.cos(ph(x - x0)) * a * pH * .46; x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
  g.strokeStyle = grd; g.lineWidth = 2; g.stroke();
  g.fillStyle = P.dim; g.fillText('high', 8, pT + 10); g.fillText('low', 8, pT + pH - 2);
});

/* hearing test: an exponential sweep from 1 kHz to 20 kHz */
let hOsc = null, hG = null, hT0 = 0; const HD = 16;
const hFreq = () => Math.min(20000, 1000 * Math.pow(20, (ac.currentTime - hT0) / HD));
const hMark = f => { $('hmk').style.left = (Math.log10(f / 20) / 3 * 100) + '%'; };
function hearStop(why) {
  if (!hOsc) return; const f = hFreq(); hG.gain.setTargetAtTime(0, ac.currentTime, .02); hOsc.stop(ac.currentTime + .1); hOsc = null; live.delete('hear');
  $('hend').disabled = true; $('hrun').disabled = false; $('hrun').textContent = 'Try again';
  if (why === 'user') { $('hf').textContent = fmtHz(f); $('hsub').textContent = 'where it vanished for you'; hMark(f);
    $('hnote').textContent = `It disappeared around ${fmtHz(f)}. Young ears often reach 17 kHz or more, and the top end slowly drops with age. Laptop speakers and some headphones also stop near 15–16 kHz, so this tests your setup as well as your ears.`; }
  else if (why === 'end') { $('hf').textContent = '20 kHz'; $('hsub').textContent = 'all the way to the top'; hMark(20000); $('hnote').textContent = "You (or your speakers) heard it to 20 kHz, the usual edge of human hearing. That's why CD audio only needs to capture up to about 20 kHz."; }
  else $('hnote').textContent = 'Sweep stopped.';
}
stoppers.hear = () => hearStop('quiet');
function hearTick() { const f = hFreq(); $('hf').textContent = fmtHz(f); hMark(f); if (ac.currentTime - hT0 >= HD) hearStop('end'); }
$('hrun').addEventListener('click', () => {
  A(); quiet('hear'); hOsc = ac.createOscillator(); hG = ac.createGain(); hT0 = ac.currentTime + .05;
  hOsc.frequency.setValueAtTime(1000, hT0); hOsc.frequency.exponentialRampToValueAtTime(20000, hT0 + HD);
  hG.gain.setValueAtTime(0, ac.currentTime); hG.gain.linearRampToValueAtTime(.08, hT0 + .1);
  hOsc.connect(hG); hG.connect(out); hOsc.start(); live.add('hear');
  $('hrun').disabled = true; $('hend').disabled = false; $('hsub').textContent = 'climbing…'; $('hnote').textContent = 'Listen closely. Press the button as soon as the tone vanishes.';
});
$('hend').addEventListener('click', () => hearStop('user'));

/* ---------------- physics: interference ---------------- */
const bf2 = () => $('bf').value / 10;
let bO = null, bT0 = 0, game = null;
function beatsStop() { if (!bO) return; bO.forEach(o => o.stop(ac.currentTime + .05)); bO = null; live.delete('beats'); $('bplay').setAttribute('aria-pressed', 'false'); $('bplay').textContent = 'Play both notes'; }
stoppers.beats = beatsStop;
function beatsUpd() {
  const f2 = bf2(), d = Math.abs(f2 - 440), br = $('bb').parentElement;
  $('bfo').textContent = game && !game.done ? '??? Hz' : f2.toFixed(1) + ' Hz';
  if (game && !game.done) {
    $('bb').textContent = '?'; $('bsub').textContent = 'use your ears: tune until the throbbing stops';
    if (d < .25) { game.done = true; br.classList.add('good', 'tuned'); $('bb').textContent = d.toFixed(1); $('bsub').textContent = 'beats per second · in tune'; $('bfo').textContent = f2.toFixed(1) + ' Hz';
      $('bnote').textContent = `Nailed it. You started ${Math.abs(game.off).toFixed(1)} Hz out and got within ${d.toFixed(2)} Hz, by ear alone.`; $('bgame').textContent = 'Play again'; }
  } else if (!game || game.done) { if (!game) { br.classList.remove('good', 'tuned'); } $('bb').textContent = d.toFixed(1); $('bsub').textContent = d < .05 ? 'beats per second · perfectly in tune' : 'beats per second'; }
  if (bO) bO[1].frequency.setTargetAtTime(f2, ac.currentTime, .02);
}
function beatsStart() {
  A(); quiet('beats'); if (bO) return; const g = ac.createGain(); g.gain.value = .1; g.connect(out); bT0 = ac.currentTime;
  bO = [440, bf2()].map(f => { const o = ac.createOscillator(); o.frequency.value = f; o.connect(g); o.start(bT0); return o; });
  live.add('beats'); $('bplay').setAttribute('aria-pressed', 'true'); $('bplay').textContent = 'Stop';
}
$('bf').addEventListener('input', beatsUpd);
$('bplay').addEventListener('click', () => bO ? beatsStop() : beatsStart());
$('bgame').addEventListener('click', () => {
  const off = (1.5 + Math.random() * 4) * (Math.random() < .5 ? -1 : 1); game = { off, done: false };
  $('bf').value = Math.round((440 + off) * 10); $('bb').parentElement.classList.remove('good', 'tuned');
  $('bnote').textContent = 'The second note is out of tune and the numbers are hidden. Drag the slider until the pulsing slows to nothing.';
  $('bgame').textContent = 'New challenge'; beatsUpd(); beatsStart();
});
beatsUpd();
view('bcv', (v, t) => {
  const { g, w, h } = v; g.clearRect(0, 0, w, h);
  const f2 = bf2(), d = Math.abs(f2 - 440), T = bO ? ac.currentTime - bT0 : 1, rh = h / 3, amp = rh * .32;
  g.font = '12px "Geist Mono",monospace';
  const hide = game && !game.done;
  [[0, '440 Hz'], [1, hide ? '??? Hz' : f2.toFixed(1) + ' Hz']].forEach(([i, lab]) => {
    const m = rh * i + rh / 2; g.fillStyle = P.ink; g.globalAlpha = .07; g.fillRect(0, m - amp, w, amp * 2); g.globalAlpha = 1;
    g.strokeStyle = P.ink; g.globalAlpha = .35; g.lineWidth = 1; g.beginPath(); g.moveTo(0, m - amp); g.lineTo(w, m - amp); g.moveTo(0, m + amp); g.lineTo(w, m + amp); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = P.dim; g.fillText(lab, 10, rh * i + 16);
  });
  const m3 = rh * 2.5, a3 = rh * .42, env = x => Math.abs(Math.cos(Math.PI * d * (T - 1 + x / w)));
  const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
  g.beginPath(); for (let x = 0; x <= w; x += 2) g.lineTo(x, m3 - env(x) * a3); for (let x = w; x >= 0; x -= 2) g.lineTo(x, m3 + env(x) * a3); g.closePath();
  g.fillStyle = grd; g.globalAlpha = .85; g.fill(); g.globalAlpha = 1;
  g.fillStyle = P.dim; g.fillText('sum', 10, rh * 2 + 16);
  g.strokeStyle = P.line; g.beginPath(); g.moveTo(0, rh); g.lineTo(w, rh); g.moveTo(0, rh * 2); g.lineTo(w, rh * 2); g.stroke();
  if (bO) { g.fillStyle = P.ink; g.fillRect(w - 2, 0, 2, h); }
  if (v.mx >= 0 && v.my > rh * 2) {
    const bw = Math.min(200, w * .45), bh = 86, bx = Math.min(w - bw - 6, Math.max(6, v.mx - bw / 2)), by = Math.max(6, rh * 2 - bh - 8), t0 = T - 1 + v.mx / w;
    g.fillStyle = P.bg; g.strokeStyle = P.dim; g.lineWidth = 1; g.fillRect(bx, by, bw, bh); g.strokeRect(bx + .5, by + .5, bw - 1, bh - 1);
    g.beginPath(); for (let i = 0; i <= bw; i++) { const tt = t0 + (i / bw - .5) * .02, y = by + bh / 2 - (Math.sin(2 * Math.PI * 440 * tt) + Math.sin(2 * Math.PI * f2 * tt)) * bh * .22; i ? g.lineTo(bx + i, y) : g.moveTo(bx, y); }
    g.strokeStyle = P.acc; g.lineWidth = 1.5; g.stroke(); g.fillStyle = P.dim; g.fillText('20 ms zoom', bx + 6, by + 14);
    g.strokeStyle = P.dim; g.beginPath(); g.moveTo(v.mx, by + bh); g.lineTo(v.mx, rh * 2 + 4); g.stroke();
  }
});

/* ---------------- signal chain ---------------- */
{ const btns = [...$('chain').children]; let ci = 0, hold = false;
  const show = (i, user) => { btns.forEach((b, j) => { b.classList.toggle('on', user && j === i); b.classList.toggle('pulse', !user && j === i); }); $('chainnote').textContent = btns[i].dataset.t; };
  btns.forEach((b, i) => { ['pointerenter', 'focus', 'click'].forEach(k => b.addEventListener(k, () => { hold = true; show(i, true); })); b.addEventListener('pointerleave', () => { hold = false; }); });
  setInterval(() => { if (hold || document.hidden) return; const r = $('chain').getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return; ci = (ci + 1) % btns.length; show(ci, false); }, 1600);
}

/* ---------------- computer science: sampling ---------------- */
let fsV = 8000; const sfOf = () => 100 * Math.pow(200, $('sf').value / 1000);
const aliasOf = (f, fs) => Math.abs(f - Math.round(f / fs) * fs);
let sCache = null, sT = null;
function sampUpd() {
  const f = sfOf(), fa = aliasOf(f, fsV), ok = f < fsV / 2;
  $('sfo').textContent = fmtHz(f); $('snyq').textContent = `Nyquist limit: ${fmtHz(fsV / 2)}`;
  [...$('fsSeg').children].forEach(b => b.classList.toggle('on', +b.dataset.v === fsV));
  $('sstat').innerHTML = ok ? `<span class="pill ok">captured</span><span>${fmtHz(f)} is under half the sample rate, so it can be rebuilt exactly.</span>`
    : `<span class="pill bad">aliased</span><span>${fmtHz(f)} is over the ${fmtHz(fsV / 2)} limit. The samples fit <b>${fa < 20 ? 'almost no wave at all' : fmtHz(fa)}</b> instead, so that's what plays back.</span>`;
  sCache = null;
  clearTimeout(sT); sT = setTimeout(() => { if (loops.sReal.on) loops.sReal.play(p => Math.sin(2 * Math.PI * p), f); if (loops.sStore.on) { if (fa >= 20) loops.sStore.play(p => Math.sin(2 * Math.PI * p), fa); else loops.sStore.stop(); } }, 50);
}
$('sf').addEventListener('input', sampUpd);
$('fsSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fsV = +b.dataset.v; sampUpd(); });
const sToggle = (k, fFn) => { if (loops[k].on) { loops[k].stop(); $(LB[k]).setAttribute('aria-pressed', 'false'); return; } const f = fFn(); if (f < 20) { $('sstat').querySelector('span:last-child').textContent = 'The samples all land on the same value, so you would hear silence.'; return; } quiet(k); loops[k].play(p => Math.sin(2 * Math.PI * p), f); $(LB[k]).setAttribute('aria-pressed', 'true'); };
$('sp1').addEventListener('click', () => sToggle('sReal', sfOf));
$('sp2').addEventListener('click', () => sToggle('sStore', () => aliasOf(sfOf(), fsV)));
sampUpd();
view('scv2', v => {
  const { g, w, h } = v, f = sfOf(), N = 24, mid = h / 2, amp = h * .36, phi = .7;
  if (!sCache || sCache.w !== w) {
    const S = []; for (let n = -60; n <= 84; n++) S.push([n, Math.sin(2 * Math.PI * f * n / fsV + phi)]);
    const rb = []; for (let x = 0; x <= w; x += 2) { const u = x / w * N; let y = 0; for (const [n, s] of S) { const z = Math.PI * (u - n); y += s * (Math.abs(z) < 1e-6 ? 1 : Math.sin(z) / z); } rb.push(y); }
    sCache = { w, rb };
  }
  g.clearRect(0, 0, w, h); g.strokeStyle = P.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, mid); g.lineTo(w, mid); g.stroke();
  g.beginPath(); for (let x = 0; x <= w; x++) { const t = x / w * N / fsV, y = mid - Math.sin(2 * Math.PI * f * t + phi) * amp; x ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.strokeStyle = P.dim; g.globalAlpha = .7; g.stroke(); g.globalAlpha = 1;
  const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
  g.beginPath(); sCache.rb.forEach((y, i) => { const x = i * 2, yy = mid - y * amp; i ? g.lineTo(x, yy) : g.moveTo(x, yy); }); g.strokeStyle = grd; g.lineWidth = 3; g.stroke();
  for (let n = 0; n <= N; n++) { const x = n / N * w, y = mid - Math.sin(2 * Math.PI * f * n / fsV + phi) * amp; g.strokeStyle = P.ink; g.lineWidth = 1; g.beginPath(); g.moveTo(x, mid); g.lineTo(x, y); g.stroke(); g.fillStyle = P.ink; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  g.fillStyle = P.dim; g.font = '12px "Geist Mono",monospace'; g.fillText(`${N} samples · ${(N / fsV * 1000).toFixed(2)} ms`, 10, h - 10);
});

/* ---------------- computer science: bit depth ---------------- */
const qN = () => +$('qb').value;
const quant = (v, N) => { if (N === 1) return v >= 0 ? 1 : -1; const st = 2 / (Math.pow(2, N) - 1); return Math.round((v + 1) / st) * st - 1; };
const qFeel = N => N === 1 ? 'a harsh square buzz' : N <= 3 ? 'crunchy and broken' : N <= 6 ? 'gritty, old-game fuzz' : N <= 8 ? '8-bit hiss' : N <= 12 ? 'faint background hiss' : 'clean, CD-like';
let qSrc = null, qGain = null, qT = null;
function qBuffer(N) {
  A(); const sr = ac.sampleRate, len = Math.round(sr * 2.4), b = ac.createBuffer(1, len, sr), d = b.getChannelData(0), notes = [220, 277.18, 329.63, 440, 329.63, 277.18];
  for (let i = 0; i < len; i++) { const t = i / sr, k = Math.floor(t / .4), tt = t - k * .4, f = notes[k % 6], e = .85 * Math.exp(-tt * 4) * Math.min(1, tt * 200);
    d[i] = quant(e * (Math.sin(2 * Math.PI * f * tt) * .8 + Math.sin(4 * Math.PI * f * tt) * .2), N) * .45; }
  return b;
}
function qStop() { if (!qSrc) return; qGain.gain.setTargetAtTime(0, ac.currentTime, .02); qSrc.stop(ac.currentTime + .1); qSrc = null; live.delete('depth'); $('qplay').setAttribute('aria-pressed', 'false'); $('qplay').textContent = 'Play at this bit depth'; }
stoppers.depth = qStop;
function qStart() { const old = qSrc; A(); const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = qBuffer(qN()); s.loop = true; g.gain.value = 1; s.connect(g); g.connect(out); s.start(); if (old) { qGain.gain.setTargetAtTime(0, ac.currentTime, .01); old.stop(ac.currentTime + .05); } qSrc = s; qGain = g; live.add('depth'); $('qplay').setAttribute('aria-pressed', 'true'); $('qplay').textContent = 'Stop'; }
function qUpd() {
  const N = qN(), L = Math.pow(2, N); $('qbo').textContent = N + (N === 1 ? ' bit' : ' bits'); $('ql').textContent = fmt(L); $('qs').textContent = (6.02 * N + 1.76).toFixed(1) + ' dB'; $('qq').textContent = qFeel(N);
  $('qread').textContent = N === 16 ? 'CD quality' : N === 8 ? 'early computers and consoles' : '';
  if (qSrc) { clearTimeout(qT); qT = setTimeout(() => { if (qSrc) qStart(); }, 60); }
}
$('qb').addEventListener('input', qUpd);
$('qplay').addEventListener('click', () => { if (qSrc) { qStop(); return; } quiet('depth'); qStart(); });
qUpd();
view('qcv', v => {
  const { g, w, h } = v, N = qN(), L = Math.pow(2, N), top = h * .66, mid = top / 2 + 4, amp = top * .42, eT = top + 18, eH = h - eT - 12, em = eT + eH / 2;
  g.clearRect(0, 0, w, h);
  if (L <= 32) { g.strokeStyle = P.line; g.lineWidth = 1; for (let i = 0; i < L; i++) { const y = mid - (N === 1 ? (i ? 1 : -1) : (i / (L - 1) * 2 - 1)) * amp; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }
  const sig = x => Math.sin(2 * Math.PI * 2 * x / w) * .92;
  g.beginPath(); for (let x = 0; x <= w; x++) { const y = mid - sig(x) * amp; x ? g.lineTo(x, y) : g.moveTo(x, y); } g.strokeStyle = P.dim; g.lineWidth = 1.5; g.stroke();
  const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, P.acc); grd.addColorStop(1, P.acc2);
  const stepPx = Math.max(1, w / 180);
  g.beginPath(); for (let x = 0; x <= w; x += stepPx) { const y = mid - quant(sig(x), N) * amp; x ? (g.lineTo(x, g._py ?? y), g.lineTo(x, y)) : g.moveTo(x, y); g._py = y; } g._py = undefined;
  g.strokeStyle = grd; g.lineWidth = 2.5; g.lineJoin = 'miter'; g.stroke();
  g.strokeStyle = P.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, em); g.lineTo(w, em); g.stroke();
  const zoom = N === 1 ? 1 : (L - 1);
  g.beginPath(); for (let x = 0; x <= w; x += stepPx) { const e = (quant(sig(x), N) - sig(x)) * zoom / (N === 1 ? 1 : 1); const y = em - Math.max(-1, Math.min(1, e)) * eH * .45; x ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.strokeStyle = P.ink; g.globalAlpha = .7; g.lineWidth = 1.2; g.stroke(); g.globalAlpha = 1;
  g.fillStyle = P.dim; g.font = '12px "Geist Mono",monospace'; g.fillText(`rounding error, zoomed ×${fmt(zoom)}`, 10, eT + 2);
});

/* file size calculator */
const Z = { r: 44100, b: 16, c: 2 };
function zUpd() {
  ['r', 'b', 'c'].forEach(k => [...$('z' + k).children].forEach(b => b.classList.toggle('on', +b.dataset.v === Z[k])));
  const m = +$('zm').value, bps = Z.r * Z.b * Z.c, mb = bps * m * 60 / 8 / 1e6;
  $('zmo').textContent = m + ' min'; $('zsize').textContent = (mb >= 100 ? mb.toFixed(0) : mb.toFixed(1)) + ' MB';
  $('zsub').textContent = `${fmt(Math.round(bps / 1000))} kbps uncompressed · ≈ ${(256000 * m * 60 / 8 / 1e6).toFixed(1)} MB as 256 kbps AAC`;
}
['r', 'b', 'c'].forEach(k => $('z' + k).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; Z[k] = +b.dataset.v; zUpd(); }));
$('zm').addEventListener('input', zUpd); zUpd();

/* ---------------- stage 5: the song ---------------- */
const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const MOODS = {
  Bright: { scale: [0, 2, 4, 5, 7, 9, 11], sname: 'major', bpm: 112, progs: [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 4], [3, 4, 0, 5]] },
  Wistful: { scale: [0, 2, 3, 5, 7, 8, 10], sname: 'minor', bpm: 84, progs: [[0, 5, 2, 6], [0, 3, 6, 5], [5, 6, 0, 0], [0, 6, 5, 6]] },
  Dreamy: { scale: [0, 2, 3, 5, 7, 9, 10], sname: 'dorian', bpm: 94, progs: [[0, 3, 0, 3], [0, 6, 3, 0], [0, 3, 6, 4]] },
  Sunny: { scale: [0, 2, 4, 5, 7, 9, 10], sname: 'mixolydian', bpm: 120, progs: [[0, 6, 3, 0], [0, 3, 6, 3], [0, 6, 0, 3]] }
};
let mood = 'Dreamy', bpm = 94, seed = Math.floor(Math.random() * 90000) + 10000, song = null, playing = false, timer = null, nextTime = 0, step = 0, verb = null, noiseBuf = null;
const queue = [], vq = [];
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function compose() {
  const M = MOODS[mood], r = rng(seed + mood.length * 7919), pick = a => a[Math.floor(r() * a.length)];
  const key = Math.floor(r() * 12), sc = M.scale, prog = pick(M.progs), bars = [...prog, ...prog];
  const midi = (deg, base) => base + key + 12 * Math.floor(deg / 7) + sc[((deg % 7) + 7) % 7], cd = d => [d, d + 2, d + 4];
  const quality = d => { const t = (sc[(d + 2) % 7] - sc[d % 7] + 12) % 12, f = (sc[(d + 4) % 7] - sc[d % 7] + 12) % 12; return f === 6 ? 'dim' : t === 3 ? 'm' : ''; };
  const notes = [], motif = [];
  for (let s = 0; s < 32; s++) { const p = s % 8 === 0 ? .85 : s % 4 === 0 ? .6 : s % 2 === 0 ? .32 : .1; if (r() < p) motif.push(s); }
  if (motif[0] !== 0) motif.unshift(0);
  let deg = 7 + cd(bars[0])[Math.floor(r() * 3)]; const steps = [-2, -1, -1, 0, 1, 1, 2, 3, -3, -1, 1];
  const phrase = (sb, reuse) => {
    const o = [];
    motif.forEach((s, i) => {
      const nx = motif[i + 1] ?? 32; deg = reuse ? reuse[i] : deg + pick(steps); deg = Math.max(5, Math.min(17, deg));
      if (s % 4 === 0) { const ct = cd(bars[sb + Math.floor(s / 16)]).flatMap(c => [c + 7, c + 14]); deg = ct.reduce((a, b) => Math.abs(b - deg) < Math.abs(a - deg) ? b : a); }
      o.push(deg); notes.push({ p: 'mel', t: sb * 16 + s, d: Math.min(nx - s, 6), m: midi(deg, 60) });
    });
    return o;
  };
  const A1 = phrase(0); phrase(2); phrase(4, A1); phrase(6);
  for (let i = notes.length - 1; i >= 0; i--) if (notes[i].t >= 112) notes.splice(i, 1);
  notes.push({ p: 'mel', t: 112, d: 12, m: midi(14, 60) });
  bars.forEach((d, b) => {
    notes.push({ p: 'pad', t: b * 16, d: 16, ms: [...cd(d), d + 6].map(x => midi(x, 48)) });
    const root = midi(d, 36); notes.push({ p: 'bass', t: b * 16, d: 6, m: root }, { p: 'bass', t: b * 16 + 8, d: 4, m: root });
    if (r() < .6) notes.push({ p: 'bass', t: b * 16 + 14, d: 2, m: midi(d + 4, 36) });
  });
  const kicks = [0, 8, ...(r() < .5 ? [10] : [])], he = mood === 'Wistful' ? 4 : 2;
  for (let b = 0; b < 8; b++) for (let s = 0; s < 16; s++) {
    const t = b * 16 + s;
    if (kicks.includes(s)) notes.push({ p: 'dr', t, k: 'kick' });
    if (s === 4 || s === 12) notes.push({ p: 'dr', t, k: 'snare' });
    if (s % he === 0 && s !== 4 && s !== 12) notes.push({ p: 'dr', t, k: 'hat' });
  }
  song = { key, sc, notes, midi, lo: midi(5, 60), hi: midi(17, 60), names: bars.map(d => NAMES[(key + sc[d % 7]) % 12] + quality(d)), M };
  rebuild();
  $('chords').innerHTML = song.names.map(n => `<span>${n}</span>`).join('');
}
function rebuild() {
  song.by = Array.from({ length: 128 }, () => []); song.notes.forEach(n => song.by[n.t].push(n));
  const y = song.notes.filter(n => n.you).length;
  $('meta').innerHTML = `song <b>#${seed}</b> · ${NAMES[song.key]} ${song.M.sname} · ${bpm} bpm${y ? ` · <b>${y}</b> of your notes` : ''}`;
}
function fx() {
  if (verb) return; A(); verb = ac.createConvolver(); const len = ac.sampleRate * 2.4, ir = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = .3; verb.connect(vg); vg.connect(out);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
}
const hz = m => 440 * Math.pow(2, (m - 69) / 12);
function voice(type, f, t, dur, pk, cut, wet) {
  const o = ac.createOscillator(), fl = ac.createBiquadFilter(), e = ac.createGain(); o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = cut;
  e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(pk, t + .012); e.gain.setTargetAtTime(pk * .55, t + .012, dur); e.gain.setTargetAtTime(0.0001, t + dur, .12);
  o.connect(fl); fl.connect(e); e.connect(out); if (wet) e.connect(verb); o.start(t); o.stop(t + dur + 1);
}
function padv(ms, t, dur) {
  ms.forEach(m => [-7, 7].forEach(dt => {
    const o = ac.createOscillator(), fl = ac.createBiquadFilter(), e = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = dt; fl.type = 'lowpass'; fl.frequency.value = 900;
    e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(.025, t + .35); e.gain.setTargetAtTime(0.0001, t + dur - .1, .25);
    o.connect(fl); fl.connect(e); e.connect(out); e.connect(verb); o.start(t); o.stop(t + dur + 1.5);
  }));
}
function nz(t, hp, pk, dc, wet) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), e = ac.createGain(); s.buffer = noiseBuf; f.type = 'highpass'; f.frequency.value = hp;
  e.gain.setValueAtTime(pk, t); e.gain.exponentialRampToValueAtTime(.001, t + dc); s.connect(f); f.connect(e); e.connect(out); if (wet) e.connect(verb); s.start(t); s.stop(t + dc + .05);
}
function lead(m, t, d) { voice('triangle', hz(m), t, d, .2, 3400, true); voice('sine', hz(m + 12), t, d * .6, .04, 4000, true); }
function playStep(s, t) {
  const sd = 60 / bpm / 4;
  for (const n of song.by[s]) {
    if (n.p === 'mel') { lead(n.m, t, n.d * sd * .9); vq.push({ k: 'mel', m: n.m, t, you: n.you }); }
    else if (n.p === 'pad') padv(n.ms, t, n.d * sd);
    else if (n.p === 'bass') { voice('sine', hz(n.m), t, n.d * sd * .85, .32, 600, false); voice('square', hz(n.m), t, n.d * sd * .6, .05, 420, false); }
    else if (n.k === 'kick') {
      const o = ac.createOscillator(), e = ac.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + .14);
      e.gain.setValueAtTime(.9, t); e.gain.exponentialRampToValueAtTime(.001, t + .32); o.connect(e); e.connect(out); o.start(t); o.stop(t + .35); vq.push({ k: 'kick', t });
    }
    else if (n.k === 'snare') { nz(t, 1300, .3, .16, true); voice('triangle', 190, t, .05, .16, 2000, false); }
    else nz(t, 7000, .07, .04, false);
  }
  if (s % 16 === 0) vq.push({ k: 'bar', b: s / 16, t });
}
function tick() { while (nextTime < ac.currentTime + .12) { playStep(step, nextTime); queue.push({ step, time: nextTime }); if (queue.length > 64) queue.shift(); nextTime += 60 / bpm / 4; step = (step + 1) % 128; } }
function startSong() { A(); fx(); quiet('song'); if (playing) return; playing = true; step = 0; queue.length = 0; nextTime = ac.currentTime + .06; timer = setInterval(tick, 25); tick(); $('pp').textContent = 'Pause'; }
function stopSong() { if (!playing) return; playing = false; clearInterval(timer); $('pp').textContent = 'Play'; [...$('chords').children].forEach(c => c.classList.remove('on')); }
function curStep() { let s = -1, t = 0; for (const q of queue) if (q.time <= ac.currentTime) { s = q.step; t = q.time; } return (ac.currentTime - t) > (60 / bpm / 8) ? (s + 1) % 128 : s; }
$('moods').innerHTML = Object.keys(MOODS).map(m => `<button data-m="${m}" aria-pressed="${m === mood}">${m}</button>`).join('');
$('moods').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; mood = b.dataset.m; bpm = MOODS[mood].bpm;
  document.querySelectorAll('#moods button').forEach(x => x.setAttribute('aria-pressed', x === b)); compose();
});
$('pp').addEventListener('click', () => playing ? stopSong() : startSong());
$('nw').addEventListener('click', () => { seed = Math.floor(Math.random() * 90000) + 10000; compose(); startSong(); });

/* the landscape: one ridge per analyser reading, bass in the middle */
const NR = 40, PR = 96, hist = []; for (let i = 0; i < NR; i++) hist.push(new Float32Array(PR));
let fft = null, thump = 0; const sparks = [], rings = [];
const geo = (v, i) => { const d = i / (NR - 1), h0 = v.h * (v.w < 600 ? .42 : .3), base = h0 + (v.h * .94 - h0) * Math.pow(d, 1.6), sc = .35 + .65 * Math.pow(d, 1.2); return { base, width: v.w * 1.04 * sc, amp: v.h * .3 * sc }; };
const win = j => Math.pow(Math.sin(Math.PI * j / (PR - 1)), 1.6);
const xOf = (v, m) => v.w * .5 + (Math.max(0, Math.min(1, (m - song.lo) / (song.hi - song.lo))) - .5) * v.w * .86;
const rv = view('ridge', (v, t) => {
  const { g, w, h } = v;
  if (v.frame++ % 2 === 0) {
    const row = new Float32Array(PR);
    if (ac && (playing || Date.now() < liveUntil)) { fft = fft || new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(fft); for (let j = 0; j < PR; j++) { const u = Math.abs(j / (PR - 1) - .5) * 2; row[j] = Math.pow(fft[Math.floor(2 + Math.pow(u, 1.4) * 150)] / 255, 1.5); } }
    else for (let j = 0; j < PR; j++) { const u = j / (PR - 1); row[j] = .06 + .05 * Math.sin(u * 9 + t * .0011) * Math.sin(u * 23 - t * .0007); }
    hist.shift(); hist.push(row);
  }
  if (ac) while (vq.length && vq[0].t <= ac.currentTime) {
    const e = vq.shift();
    if (e.k === 'mel') { const x = xOf(v, e.m), y = geo(v, NR - 1).base; rings.push({ x, y, r: 6, a: 1, you: e.you }); for (let i = 0; i < 5; i++) sparks.push({ x: x + (Math.random() - .5) * 10, y, vx: (Math.random() - .5) * .6, vy: -1.2 - Math.random() * 2, a: 1, s: 1 + Math.random() * 2 }); }
    else if (e.k === 'kick') thump = 1;
    else if (e.k === 'bar') [...$('chords').children].forEach((c, i) => c.classList.toggle('on', i === e.b));
  }
  thump *= .9; g.clearRect(0, 0, w, h); g.save();
  const s = 1 + thump * .012; g.translate(w / 2, h * .7); g.scale(s, s); g.translate(-w / 2, -h * .7);
  const front = g.createLinearGradient(0, 0, w, 0); front.addColorStop(0, '#f6821f'); front.addColorStop(.5, '#ff4d6d'); front.addColorStop(1, '#f6821f');
  for (let i = 0; i < NR; i++) {
    const { base, width, amp } = geo(v, i), row = hist[i], x0 = w / 2 - width / 2, fr = i === NR - 1;
    g.beginPath(); g.moveTo(x0, base); for (let j = 0; j < PR; j++) g.lineTo(x0 + width * j / (PR - 1), base - row[j] * amp * win(j));
    g.lineTo(x0 + width, h + 4); g.lineTo(x0, h + 4); g.closePath(); g.fillStyle = '#000'; g.fill();
    g.beginPath(); g.moveTo(x0, base); for (let j = 0; j < PR; j++) g.lineTo(x0 + width * j / (PR - 1), base - row[j] * amp * win(j));
    g.lineWidth = fr ? 2.2 : 1; g.strokeStyle = fr ? front : `rgba(237,237,237,${.08 + .6 * Math.pow(i / (NR - 1), 1.4)})`; g.stroke();
  }
  g.restore();
  for (let i = rings.length - 1; i >= 0; i--) { const r = rings[i]; r.r += 2.2; r.a *= .95; if (r.a < .03) { rings.splice(i, 1); continue; } g.beginPath(); g.ellipse(r.x, r.y, r.r, r.r * .28, 0, 0, 7); g.strokeStyle = r.you ? `rgba(237,237,237,${r.a})` : `rgba(246,130,31,${r.a})`; g.lineWidth = 1.5; g.stroke(); }
  for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.x += p.vx; p.y += p.vy; p.vy *= .985; p.a *= .965; if (p.a < .03) { sparks.splice(i, 1); continue; } g.fillStyle = `rgba(255,150,90,${p.a})`; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill(); }
  if (v.mx >= 0 && song) { const f = Math.max(0, Math.min(1, (v.mx - v.w * .07) / (v.w * .86))), m = song.midi(5 + Math.round(f * 12), 60); g.fillStyle = '#ededed'; g.font = '500 12px "Geist Mono",monospace'; g.fillText(NAMES[m % 12], v.mx + 12, v.my - 10); }
});
function addNote(m, x) {
  A(); fx(); if (!playing) startSong(); lead(m, ac.currentTime, .4);
  const y = geo(rv, NR - 1).base, px = x ?? xOf(rv, m); rings.push({ x: px, y, r: 8, a: 1, you: true });
  for (let i = 0; i < 8; i++) sparks.push({ x: px + (Math.random() - .5) * 12, y, vx: (Math.random() - .5) * 1.2, vy: -1.5 - Math.random() * 3, a: 1, s: 1 + Math.random() * 2.4 });
  const st = curStep(); if (st >= 0) { song.notes = song.notes.filter(n => !(n.p === 'mel' && n.t === st)); song.notes.push({ p: 'mel', t: st, d: 2, m, you: true }); rebuild(); }
}
$('ridge').addEventListener('pointerdown', e => { const r = $('ridge').getBoundingClientRect(), x = e.clientX - r.left, f = Math.max(0, Math.min(1, (x - r.width * .07) / (r.width * .86))); addNote(song.midi(5 + Math.round(f * 12), 60), x); });
addEventListener('keydown', e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !rv.vis || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const i = 'asdfghjk'.indexOf(e.key.toLowerCase()); if (i >= 0) addNote(song.midi(7 + i, 60)); });
view('tape2', (v, t) => tape(v, t, true, 'tval2'));
new IntersectionObserver(es => es.forEach(e => { if (!e.isIntersecting) stopSong(); }), { threshold: 0 }).observe($('song'));
compose();

/* ---------------- page chrome ---------------- */
const secs = ['air', 'beats', 'bit', 'number', 'sampling', 'depth', 'wave', 'shape', 'song'].map($);
const rio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) e.target.classList.add('in'); }), { threshold: .2 });
document.querySelectorAll('.reveal').forEach(el => rio.observe(el));
function chrome() {
  const y = scrollY, max = document.documentElement.scrollHeight - innerHeight; $('prog').style.width = (max > 0 ? y / max * 100 : 0) + '%';
  let cur = ''; secs.forEach(s => { if (s.getBoundingClientRect().top < innerHeight * .45) cur = s.id; });
  document.querySelectorAll('#links a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + cur));
}
addEventListener('scroll', chrome, { passive: true }); chrome();
// a tiny synthesized tick when hovering controls, only once sound is running
let lastBlip = 0;
document.addEventListener('pointerover', e => {
  const b = e.target.closest('button,.btn,[role=button]'); if (!b || b.contains(e.relatedTarget) || !ac || muted || ac.state !== 'running') return;
  const now = ac.currentTime; if (now - lastBlip < .05) return; lastBlip = now;
  const o = ac.createOscillator(), gg = ac.createGain(); o.frequency.setValueAtTime(1800 + Math.random() * 500, now); o.frequency.exponentialRampToValueAtTime(900, now + .04);
  gg.gain.setValueAtTime(.03, now); gg.gain.exponentialRampToValueAtTime(.0005, now + .05); o.connect(gg); gg.connect(out); o.start(now); o.stop(now + .06);
});
function loop(t) { requestAnimationFrame(loop); if (flick) flick(); if (hOsc) hearTick(); for (const v of views) if (v.vis && v.w) v.draw(v, t); }
requestAnimationFrame(loop);
})();

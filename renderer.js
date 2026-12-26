'use strict';
/*
 * Jarvis v2 renderer.
 *
 * Display: one canvas + one requestAnimationFrame loop. The detailed HUD
 * emblem is pre-rendered into three offscreen layers (outer / mid / core)
 * once per resize; each frame only rotates/scales those layers, draws a
 * faint drifting grid, a pulse-driven halo, three orbiting dots and the
 * JARVIS lettering. That keeps the animation detailed AND light.
 *
 * Brain: talks to the main process through window.jarvis (preload bridge).
 * Keys live in the main process only — this file never sees an API key
 * after it is saved.
 */
(function () {
  var API = window.jarvis || null;

  // ------------------------------------------------------------ dom ----
  var canvas = document.getElementById('scene');
  var ctx = canvas.getContext('2d');
  var statusEl = document.getElementById('status');
  var clockEl = document.getElementById('clock');
  var clockTimeEl = document.getElementById('clockTime');
  var clockDateEl = document.getElementById('clockDate');
  var replyEl = document.getElementById('reply');
  var actionEl = document.getElementById('actionLog');
  var chatInput = document.getElementById('chatInput');
  var btnSend = document.getElementById('btnSend');
  var btnMic = document.getElementById('btnMic');
  var btnLook = document.getElementById('btnLook');
  var btnSettings = document.getElementById('btnSettings');
  var settingsEl = document.getElementById('settings');
  var camWrap = document.getElementById('camWrap');
  var camVideo = document.getElementById('camVideo');
  var camCanvas = document.getElementById('camCanvas');

  var params = new URLSearchParams(window.location.search);
  if (params.get('icon') === '1') document.body.classList.add('icon');

  // -------------------------------------------------------- palette ----
  var ROSE = '255,45,85';        // #FF2D55
  var ROSE_LT = '255,92,138';    // #FF5C8A
  var ROSE_PALE = '255,170,190';

  // ---------------------------------------------------------- state ----
  var state = 'idle';
  var pulse = 0;
  var glow = 0.35;
  var rotOuter = 0, rotMid = 0;
  var micLevel = 0;
  var forcedPulse = null;
  var speaking = false;
  var busy = false;

  if (params.get('state')) state = params.get('state');
  if (params.get('pulse') === 'peak') forcedPulse = 1;

  var appState = null; // last publicState() from main
  var voiceCfg = { name: '', rate: 1.0, pitch: 0.9 };

  function setStatus(s) { statusEl.textContent = s; }

  window.jarvisState = {
    set: function (s) {
      if (['idle', 'listening', 'thinking', 'talking'].indexOf(s) >= 0) {
        state = s;
        setStatus(s);
      }
      return state;
    },
    get: function () { return state; },
    states: ['idle', 'listening', 'thinking', 'talking']
  };
  setStatus(state);

  window.addEventListener('keydown', function (e) {
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === '1') window.jarvisState.set('idle');
    else if (e.key === '2') window.jarvisState.set('listening');
    else if (e.key === '3') window.jarvisState.set('thinking');
    else if (e.key === '4') window.jarvisState.set('talking');
  });

  canvas.addEventListener('click', function () { chatInput.focus(); });

  // --------------------------------------------------- seeded random ---
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ------------------------------------------------------ grid tile ----
  var gridPattern = null;
  (function makeGrid() {
    var tile = document.createElement('canvas');
    tile.width = 56; tile.height = 56;
    var g = tile.getContext('2d');
    g.strokeStyle = 'rgba(255,255,255,0.05)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0.5, 0); g.lineTo(0.5, 56);
    g.moveTo(0, 0.5); g.lineTo(56, 0.5);
    g.stroke();
    gridPattern = ctx.createPattern(tile, 'repeat');
  })();

  // ------------------------------------------------- emblem layers -----
  var W = 0, H = 0, DPR = 1, R = 100;
  var layerOuter = null, layerMid = null, layerCore = null, layerHalf = 0;

  function makeLayer() {
    var c = document.createElement('canvas');
    var side = Math.ceil(layerHalf * 2 * DPR);
    c.width = side; c.height = side;
    var g = c.getContext('2d');
    g.scale(DPR, DPR);
    g.translate(layerHalf, layerHalf);
    return { canvas: c, g: g };
  }

  function buildOuterLayer() {
    var L = makeLayer(), g = L.g;
    var rnd = mulberry32(1337);

    // thin guide ring
    g.beginPath(); g.arc(0, 0, R * 1.30, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.30)'; g.lineWidth = 1; g.stroke();

    // dashed ring
    g.beginPath(); g.arc(0, 0, R * 1.335, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.45)'; g.lineWidth = Math.max(1, R * 0.014);
    g.setLineDash([R * 0.10, R * 0.065]); g.stroke(); g.setLineDash([]);

    // degree ticks: 120 minor, longer every 10, longest every 30
    for (var i = 0; i < 120; i++) {
      var a = (i / 120) * Math.PI * 2;
      var is30 = i % 30 === 0, is10 = i % 10 === 0;
      var r1 = R * 1.315;
      var r2 = R * (is30 ? 1.475 : (is10 ? 1.44 : 1.375));
      g.beginPath();
      g.strokeStyle = 'rgba(' + ROSE_PALE + ',' + (is30 ? 0.85 : (is10 ? 0.60 : 0.35)) + ')';
      g.lineWidth = is30 ? 2.5 : (is10 ? 2 : 1);
      g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
      g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
      g.stroke();
    }

    // tiny numerals every 30 degrees
    g.fillStyle = 'rgba(' + ROSE_PALE + ',0.55)';
    g.font = '600 ' + Math.max(7, R * 0.070) + 'px "Consolas","SF Mono",monospace';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (var n = 0; n < 12; n++) {
      var na = (n / 12) * Math.PI * 2 - Math.PI / 2;
      var nx = Math.cos(na) * R * 1.565, ny = Math.sin(na) * R * 1.565;
      g.save();
      g.translate(nx, ny);
      g.rotate(na + Math.PI / 2);
      g.fillText(String(n * 30), 0, 0);
      g.restore();
    }

    // satellite HUD marks floating outside the rings
    for (var s = 0; s < 16; s++) {
      var sa = rnd() * Math.PI * 2;
      var sr = R * (1.62 + rnd() * 0.30);
      var sx = Math.cos(sa) * sr, sy = Math.sin(sa) * sr;
      var kind = Math.floor(rnd() * 4);
      var rose = rnd() > 0.45;
      var alpha = 0.30 + rnd() * 0.30;
      g.strokeStyle = rose ? 'rgba(' + ROSE_LT + ',' + alpha + ')' : 'rgba(255,235,240,' + alpha + ')';
      g.fillStyle = g.strokeStyle;
      g.lineWidth = 1.4;
      g.save();
      g.translate(sx, sy);
      g.rotate(rnd() * Math.PI);
      if (kind === 0) { // dot
        g.beginPath(); g.arc(0, 0, 1.6 + rnd() * 1.2, 0, Math.PI * 2); g.fill();
      } else if (kind === 1) { // double dash
        var len = 6 + rnd() * 5;
        g.beginPath();
        g.moveTo(-len / 2, -2.2); g.lineTo(len / 2, -2.2);
        g.moveTo(-len / 2, 2.2); g.lineTo(len / 2, 2.2);
        g.stroke();
      } else if (kind === 2) { // tiny square
        g.strokeRect(-2.6, -2.6, 5.2, 5.2);
      } else { // plus
        g.beginPath();
        g.moveTo(-3.4, 0); g.lineTo(3.4, 0);
        g.moveTo(0, -3.4); g.lineTo(0, 3.4);
        g.stroke();
      }
      g.restore();
    }
    layerOuter = L.canvas;
  }

  function buildMidLayer() {
    var L = makeLayer(), g = L.g;

    g.beginPath(); g.arc(0, 0, R * 1.22, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.22)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.arc(0, 0, R * 1.085, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE + ',0.18)'; g.lineWidth = 1; g.stroke();

    // micro-dot ring
    for (var i = 0; i < 72; i++) {
      var a = (i / 72) * Math.PI * 2;
      g.beginPath();
      g.arc(Math.cos(a) * R * 0.955, Math.sin(a) * R * 0.955, 1.1, 0, Math.PI * 2);
      g.fillStyle = 'rgba(' + ROSE_PALE + ',0.30)';
      g.fill();
    }

    // red tick ring (between core and the broken arcs)
    for (var t = 0; t < 36; t++) {
      var ta = (t / 36) * Math.PI * 2;
      g.beginPath();
      g.strokeStyle = 'rgba(' + ROSE + ',0.65)';
      g.lineWidth = 2;
      g.moveTo(Math.cos(ta) * R * 1.045, Math.sin(ta) * R * 1.045);
      g.lineTo(Math.cos(ta) * R * 1.095, Math.sin(ta) * R * 1.095);
      g.stroke();
    }

    // broken arc segments — mixed white and rose, mixed widths
    var segs = [
      // start(rad), length(rad), width(R), style
      [0.10, 0.85, 0.030, 'w'], [1.15, 0.40, 0.045, 'r'], [1.75, 1.05, 0.030, 'w'],
      [3.00, 0.55, 0.045, 'r'], [3.75, 0.80, 0.030, 'w'], [4.70, 0.38, 0.045, 'r'],
      [5.25, 0.70, 0.030, 'w'], [6.05, 0.16, 0.045, 'r']
    ];
    for (var s2 = 0; s2 < segs.length; s2++) {
      var sg = segs[s2];
      g.beginPath();
      g.arc(0, 0, R * 1.16, sg[0], sg[0] + sg[1]);
      if (sg[3] === 'r') {
        g.strokeStyle = 'rgba(' + ROSE + ',0.90)';
        g.shadowColor = 'rgba(' + ROSE + ',0.85)';
        g.shadowBlur = R * 0.05;
      } else {
        g.strokeStyle = 'rgba(255,240,244,0.82)';
        g.shadowBlur = 0;
      }
      g.lineWidth = Math.max(1.5, R * sg[2]);
      g.lineCap = 'butt';
      g.stroke();
      g.shadowBlur = 0;
      // node dot at the segment end
      var ea = sg[0] + sg[1];
      var ex = Math.cos(ea) * R * 1.16, ey = Math.sin(ea) * R * 1.16;
      g.beginPath(); g.arc(ex, ey, R * 0.028, 0, Math.PI * 2);
      g.fillStyle = 'rgba(' + ROSE + ',0.28)'; g.fill();
      g.beginPath(); g.arc(ex, ey, Math.max(1.6, R * 0.011), 0, Math.PI * 2);
      g.fillStyle = 'rgba(255,245,247,0.95)'; g.fill();
    }
    layerMid = L.canvas;
  }

  function buildCoreLayer() {
    var L = makeLayer(), g = L.g;

    // ---- neon core tube (baked glow) ----
    function tube(r, w, style, blur) {
      g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
      g.strokeStyle = style; g.lineWidth = w;
      g.shadowColor = 'rgba(' + ROSE + ',0.85)';
      g.shadowBlur = blur || 0;
      g.stroke(); g.shadowBlur = 0;
    }
    tube(R, R * 0.20, 'rgba(' + ROSE + ',0.10)', R * 0.20);
    tube(R, R * 0.13, 'rgba(' + ROSE + ',0.22)', R * 0.16);
    tube(R, R * 0.075, 'rgba(' + ROSE + ',0.95)', R * 0.10);
    tube(R, R * 0.034, 'rgba(' + ROSE_LT + ',0.95)', R * 0.05);
    tube(R, R * 0.013, 'rgba(255,216,226,0.90)', 0);
    // inner echo tube
    tube(R * 0.845, R * 0.030, 'rgba(' + ROSE + ',0.45)', R * 0.05);
    tube(R * 0.845, R * 0.010, 'rgba(' + ROSE_PALE + ',0.50)', 0);

    // thin inner rings
    g.beginPath(); g.arc(0, 0, R * 0.72, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.30)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.665, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.18)'; g.lineWidth = 1; g.stroke();

    // faint inner detail arcs
    var arcs = [[0.5, 0.8], [2.2, 0.55], [3.6, 0.9], [5.2, 0.5]];
    for (var i = 0; i < arcs.length; i++) {
      g.beginPath();
      g.arc(0, 0, R * 0.775, arcs[i][0], arcs[i][0] + arcs[i][1]);
      g.strokeStyle = 'rgba(' + ROSE_PALE + ',0.35)';
      g.lineWidth = Math.max(1, R * 0.012);
      g.stroke();
    }

    // crosshair / scope lines (faint, with a gap in the middle)
    g.strokeStyle = 'rgba(255,130,160,0.13)'; g.lineWidth = 1;
    var gap = R * 0.20, reach = R * 1.30;
    g.beginPath();
    g.moveTo(-reach, 0); g.lineTo(-gap, 0);
    g.moveTo(gap, 0); g.lineTo(reach, 0);
    g.moveTo(0, -reach); g.lineTo(0, -gap);
    g.moveTo(0, gap); g.lineTo(0, reach);
    g.stroke();
    g.beginPath(); g.arc(0, 0, R * 0.05, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(' + ROSE_PALE + ',0.40)'; g.stroke();
    g.beginPath(); g.arc(0, 0, 1.6, 0, Math.PI * 2);
    g.fillStyle = 'rgba(' + ROSE_PALE + ',0.55)'; g.fill();

    // corner brackets on an outer square frame (low opacity)
    var B = R * 1.66, arm = R * 0.24;
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.30)';
    g.lineWidth = 2;
    var corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (var c = 0; c < 4; c++) {
      var cx = corners[c][0] * B, cy = corners[c][1] * B;
      g.beginPath();
      g.moveTo(cx - corners[c][0] * arm, cy);
      g.lineTo(cx, cy);
      g.lineTo(cx, cy - corners[c][1] * arm);
      g.stroke();
    }
    // mid-edge ticks on the frame
    g.strokeStyle = 'rgba(' + ROSE_LT + ',0.25)';
    g.lineWidth = 1.5;
    var mids = [[0, -B, 0, -1], [0, B, 0, 1], [-B, 0, -1, 0], [B, 0, 1, 0]];
    for (var m = 0; m < 4; m++) {
      g.beginPath();
      g.moveTo(mids[m][0], mids[m][1]);
      g.lineTo(mids[m][0] + mids[m][2] * R * 0.09, mids[m][1] + mids[m][3] * R * 0.09);
      g.stroke();
    }

    // micro dot row under the emblem
    for (var d = 0; d < 25; d++) {
      var dx = -R * 0.80 + (d / 24) * R * 1.60;
      var da = 0.15 + 0.25 * (0.5 + 0.5 * Math.sin(d * 0.7));
      g.beginPath(); g.arc(dx, R * 1.47, 1.2, 0, Math.PI * 2);
      g.fillStyle = 'rgba(' + ROSE_PALE + ',' + da.toFixed(3) + ')';
      g.fill();
    }
    // small dash groups left / right
    g.strokeStyle = 'rgba(' + ROSE_PALE + ',0.30)'; g.lineWidth = 1.5;
    [-1, 1].forEach(function (side) {
      for (var k = 0; k < 3; k++) {
        g.beginPath();
        g.moveTo(side * R * 1.47 - R * 0.05, -R * 0.07 + k * R * 0.07);
        g.lineTo(side * R * 1.47 + R * 0.05, -R * 0.07 + k * R * 0.07);
        g.stroke();
      }
    });

    layerCore = L.canvas;
  }

  function buildLayers() {
    layerHalf = R * 2.02;
    buildOuterLayer();
    buildMidLayer();
    buildCoreLayer();
  }

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 1.5);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    R = Math.min(W, H) * (document.body.classList.contains('icon') ? 0.27 : 0.205);
    buildLayers();
  }
  window.addEventListener('resize', resize);
  resize();

  // --------------------------------------------------------- energy ----
  function targetEnergy(t) {
    if (forcedPulse !== null) return forcedPulse;
    switch (state) {
      case 'listening': {
        var m = readMic();
        micLevel += (m - micLevel) * 0.35;
        var breath = 0.14 + 0.10 * (0.5 + 0.5 * Math.sin(t * 0.0016));
        return Math.max(breath, micLevel);
      }
      case 'thinking':
        return 0.30 + 0.16 * (0.5 + 0.5 * Math.sin(t * 0.011)) + 0.08 * Math.sin(t * 0.043);
      case 'talking': {
        var cyc = (t % 850) / 850;
        var beat = Math.exp(-Math.pow(cyc * 9, 2)) + 0.55 * Math.exp(-Math.pow((cyc - 0.22) * 10, 2));
        return Math.min(1, beat);
      }
      default:
        return 0.16 + 0.13 * (0.5 + 0.5 * Math.sin(t * 0.0013));
    }
  }

  // ------------------------------------------------------ JARVIS text --
  function drawName(cx, cy, p) {
    var targetW = R * 1.52;
    var fs = R * 0.40;
    ctx.save();
    ctx.font = 'italic 900 ' + fs + 'px "Arial Black","Segoe UI Black","Segoe UI",Arial,sans-serif';
    var w0 = ctx.measureText('JARVIS').width || 1;
    fs = fs * (targetW / (w0 * 1.22));
    ctx.font = 'italic 900 ' + fs + 'px "Arial Black","Segoe UI Black","Segoe UI",Arial,sans-serif';
    try { ctx.letterSpacing = Math.max(1, fs * 0.03) + 'px'; } catch (e) { /* older engines */ }
    ctx.translate(cx, cy + R * 0.015);
    ctx.scale(1.22 * (1 + p * 0.05), 1 + p * 0.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var grad = ctx.createLinearGradient(0, -fs * 0.55, 0, fs * 0.60);
    grad.addColorStop(0, '#FF7A9C');
    grad.addColorStop(0.45, '#FF2D55');
    grad.addColorStop(1, '#C40E35');
    ctx.shadowColor = 'rgba(' + ROSE + ',0.85)';
    ctx.shadowBlur = R * (0.07 + p * 0.08);
    ctx.lineWidth = Math.max(1, fs * 0.02);
    ctx.strokeStyle = 'rgba(110,0,24,0.65)';
    ctx.strokeText('JARVIS', 0, 0);
    ctx.fillStyle = grad;
    ctx.fillText('JARVIS', 0, 0);
    ctx.restore();
    try { ctx.letterSpacing = '0px'; } catch (e) { /* ignore */ }
  }

  // --------------------------------------------------------- frame -----
  var last = performance.now();
  function frame(now) {
    var dt = Math.min(50, now - last); last = now;

    var speedBase = state === 'thinking' ? 0.30 : (state === 'talking' ? 0.09 : 0.05);
    rotOuter += speedBase * dt * 0.001 * 3.0;
    rotMid -= speedBase * dt * 0.001 * 5.1;

    var target = targetEnergy(now);
    pulse += (target - pulse) * (state === 'talking' ? 0.35 : 0.08);
    var glowTarget = state === 'idle' ? 0.35 : (state === 'listening' ? 0.4 + pulse * 0.5 : 0.55 + pulse * 0.45);
    glow += (glowTarget - glow) * 0.08;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(DPR, DPR);

    // faint drifting grid
    if (gridPattern) {
      var gx = (now * 0.004) % 56, gy = (now * 0.0027) % 56;
      ctx.save();
      ctx.translate(-gx, -gy);
      ctx.fillStyle = gridPattern;
      ctx.fillRect(0, 0, W + 56, H + 56);
      ctx.restore();
    }

    var cx = W / 2, cy = H / 2;

    // pulse halo
    var haloR = R * (2.0 + pulse * 0.45);
    var halo = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, haloR);
    halo.addColorStop(0, 'rgba(' + ROSE + ',' + (0.10 + glow * 0.15) + ')');
    halo.addColorStop(0.55, 'rgba(' + ROSE + ',' + (0.04 + glow * 0.06) + ')');
    halo.addColorStop(1, 'rgba(' + ROSE + ',0)');
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(cx, cy, haloR, 0, Math.PI * 2); ctx.fill();

    // emblem layers
    var sAll = 1 + pulse * 0.045;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sAll, sAll);
    ctx.save(); ctx.rotate(rotOuter);
    ctx.drawImage(layerOuter, -layerHalf, -layerHalf, layerHalf * 2, layerHalf * 2);
    ctx.restore();
    ctx.save(); ctx.rotate(rotMid);
    ctx.drawImage(layerMid, -layerHalf, -layerHalf, layerHalf * 2, layerHalf * 2);
    ctx.restore();
    // bloom swell with the pulse
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.16 + pulse * 0.30;
    var bs = 1.02 + pulse * 0.02;
    ctx.scale(bs, bs);
    ctx.drawImage(layerCore, -layerHalf, -layerHalf, layerHalf * 2, layerHalf * 2);
    ctx.restore();
    ctx.drawImage(layerCore, -layerHalf, -layerHalf, layerHalf * 2, layerHalf * 2);

    // three orbiting dots (dynamic)
    var orbits = [
      { r: 1.16, sp: 0.00045, sz: 2.4 },
      { r: 1.335, sp: -0.00028, sz: 2.0 },
      { r: 1.50, sp: 0.00020, sz: 1.7 }
    ];
    for (var o = 0; o < orbits.length; o++) {
      var oa = now * orbits[o].sp + o * 2.3;
      var ox = Math.cos(oa) * R * orbits[o].r, oy = Math.sin(oa) * R * orbits[o].r;
      ctx.beginPath(); ctx.arc(ox, oy, orbits[o].sz * 2.6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(' + ROSE + ',0.25)'; ctx.fill();
      ctx.beginPath(); ctx.arc(ox, oy, orbits[o].sz, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,240,244,0.95)'; ctx.fill();
    }
    ctx.restore();

    drawName(cx, cy, pulse);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ------------------------------------------------------------ mic ----
  var audioCtx = null, analyser = null, micData = null, micOn = false;
  function startMicAnalyser() {
    if (micOn) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = new AC();
      var src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      micData = new Uint8Array(analyser.frequencyBinCount);
      src.connect(analyser);
      micOn = true;
    }).catch(function () { micOn = false; });
  }
  function readMic() {
    if (!micOn || !analyser) return 0;
    analyser.getByteTimeDomainData(micData);
    var sum = 0;
    for (var i = 0; i < micData.length; i++) {
      var v = (micData[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / micData.length) * 3.2);
  }

  // ------------------------------------------------------------ TTS ----
  var voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
    populateVoiceSelect();
  }
  function pickVoice() {
    if (!voices.length) return null;
    if (voiceCfg.name) {
      for (var i = 0; i < voices.length; i++) if (voices[i].name === voiceCfg.name) return voices[i];
    }
    var prefs = [/Aria/i, /Jenny/i, /Guy/i, /Google US English/i, /Natural/i, /Samantha/i];
    for (var p = 0; p < prefs.length; p++) {
      for (var j = 0; j < voices.length; j++) {
        if (prefs[p].test(voices[j].name) && /^en/i.test(voices[j].lang || '')) return voices[j];
      }
    }
    for (var k = 0; k < voices.length; k++) if (/^en[-_]US/i.test(voices[k].lang || '')) return voices[k];
    for (var m = 0; m < voices.length; m++) if (/^en/i.test(voices[m].lang || '')) return voices[m];
    return voices[0];
  }

  var simTimer = null;
  function simulateTalking(ms) {
    window.jarvisState.set('talking');
    clearTimeout(simTimer);
    simTimer = setTimeout(function () {
      speaking = false;
      if (!busy) window.jarvisState.set('idle');
    }, ms || 2400);
  }

  function speak(text, done) {
    var finish = function () { if (done) done(); };
    if (!text) { finish(); return; }
    speaking = true;
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        var u = new SpeechSynthesisUtterance(text);
        var v = pickVoice();
        if (v) u.voice = v;
        u.rate = voiceCfg.rate || 1.0;
        u.pitch = voiceCfg.pitch == null ? 0.9 : voiceCfg.pitch;
        u.onstart = function () { window.jarvisState.set('talking'); };
        u.onend = function () {
          speaking = false;
          if (!busy) window.jarvisState.set('idle');
          finish();
        };
        u.onerror = function () {
          speaking = false;
          simulateTalking(1800);
          setTimeout(finish, 300);
        };
        window.speechSynthesis.speak(u);
        setTimeout(function () {
          if (window.speechSynthesis.speaking && state !== 'talking') window.jarvisState.set('talking');
        }, 250);
        return;
      } catch (e) { /* fall through */ }
    }
    simulateTalking(Math.min(6000, 900 + text.length * 45));
    setTimeout(finish, 400);
  }

  // ---------------------------------------------------- on-screen text -
  var replyTimer = null;
  function showReply(text, holdMs) {
    replyEl.textContent = text || '';
    replyEl.classList.add('show');
    clearTimeout(replyTimer);
    var hold = holdMs || Math.min(12000, 3200 + (text ? text.length * 55 : 0));
    replyTimer = setTimeout(function () { replyEl.classList.remove('show'); }, hold);
  }
  var actionTimer = null;
  function showAction(text) {
    actionEl.textContent = text || '';
    actionEl.classList.add('show');
    clearTimeout(actionTimer);
    actionTimer = setTimeout(function () { actionEl.classList.remove('show'); }, 2600);
  }

  // ---------------------------------------------------------- clock ----
  var clockTimer = null, clockInterval = null;
  function fmtTime(d) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function fmtDate(d) {
    return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }
  function showClock() {
    var tick = function () {
      var now = new Date();
      clockTimeEl.textContent = fmtTime(now);
      clockDateEl.textContent = fmtDate(now);
    };
    tick();
    clockEl.classList.add('show');
    clearInterval(clockInterval);
    clockInterval = setInterval(tick, 1000);
    clearTimeout(clockTimer);
    clockTimer = setTimeout(function () {
      clockEl.classList.remove('show');
      clearInterval(clockInterval);
    }, 6000);
  }

  // --------------------------------------------------------- camera ----
  var camStream = null;
  function startCamera() {
    if (camStream) { camWrap.classList.add('show'); return Promise.resolve(true); }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(false);
    return navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false })
      .then(function (stream) {
        camStream = stream;
        camVideo.srcObject = stream;
        camWrap.classList.add('show');
        return true;
      })
      .catch(function () { return false; });
  }
  function stopCamera() {
    if (camStream) {
      camStream.getTracks().forEach(function (t) { t.stop(); });
      camStream = null;
    }
    camWrap.classList.remove('show');
  }
  document.getElementById('camClose').addEventListener('click', stopCamera);

  function captureFrame() {
    if (!camStream || !camVideo.videoWidth) return null;
    var g = camCanvas.getContext('2d');
    var vw = camVideo.videoWidth, vh = camVideo.videoHeight;
    var targetRatio = 512 / 384, srcRatio = vw / vh;
    var sw, sh, sx, sy;
    if (srcRatio > targetRatio) { sh = vh; sw = vh * targetRatio; sx = (vw - sw) / 2; sy = 0; }
    else { sw = vw; sh = vw / targetRatio; sx = 0; sy = (vh - sh) / 2; }
    g.drawImage(camVideo, sx, sy, sw, sh, 0, 0, 512, 384);
    var url = camCanvas.toDataURL('image/jpeg', 0.72);
    return url.split(',')[1] || null;
  }

  function lookWithCamera(question, userText) {
    if (!API) { speak('The camera is not available in this preview, sir.'); return; }
    showAction('Looking through the camera…');
    window.jarvisState.set('thinking');
    startCamera().then(function (ok) {
      if (!ok) {
        window.jarvisState.set('idle');
        speak('I could not open the camera, sir.');
        showReply('Camera could not be opened.');
        return;
      }
      setTimeout(function () {
        var frameData = captureFrame();
        if (!frameData) {
          window.jarvisState.set('idle');
          speak('The camera did not give me a picture, sir.');
          return;
        }
        API.vision(frameData, question || 'Describe what you see.', userText || '')
          .then(function (res) {
            window.jarvisState.set('idle');
            if (res && res.noKey) {
              speak('I need an API key before I can see, sir. Please add one in Settings.');
              showReply('Add an API key in Settings so Jarvis can use vision.');
              return;
            }
            var text = (res && res.text) || 'I could not make anything out, sir.';
            showReply(text);
            speak(text);
          })
          .catch(function (err) {
            window.jarvisState.set('idle');
            var msg = 'Vision failed: ' + (err && err.message ? err.message : 'unknown error');
            showReply(msg);
            speak('Something went wrong with the camera, sir.');
          });
      }, 500);
    });
  }

  btnLook.addEventListener('click', function () {
    if (!appState || !appState.perms.camera) {
      showReply('Turn on the Camera permission in Settings first.');
      speak('The camera permission is off, sir. You can turn it on in Settings.');
      return;
    }
    lookWithCamera('Describe what you see.', 'What do you see?');
  });

  // ----------------------------------------------------------- chat ----
  function offlineReply(text) {
    var t = text.toLowerCase();
    var now = new Date();
    if (/\b(what time|the time|time is it|current time)\b/.test(t)) {
      showClock();
      return 'It is ' + fmtTime(now) + ', sir.';
    }
    if (/\b(what day|what date|the date|today's date|what is today)\b/.test(t)) {
      showClock();
      return 'Today is ' + fmtDate(now) + ', sir.';
    }
    if (/\b(open settings|settings page|show settings)\b/.test(t)) {
      openSettings();
      return 'Settings are open, sir.';
    }
    return null;
  }

  function askJarvis(rawText) {
    var text = String(rawText || '').trim();
    if (!text || busy) return;
    showReply('');

    // "remember X" — saved locally, no AI needed
    var rem = text.match(/^remember\s+(.+)/i);
    if (rem) {
      var fact = rem[1].trim();
      if (API) {
        API.addFact(fact).then(function (s) { if (s) applyState(s); });
      }
      speak('I will remember that, sir.');
      showReply('Remembered: ' + fact);
      return;
    }
    // auto-save a stated name
    var nameMatch = text.match(/\b(?:my name is|call me)\s+([A-Za-z][A-Za-z ]{0,40})/i);
    if (nameMatch && API) {
      API.addFact('His name is ' + nameMatch[1].trim() + '.');
    }

    var local = offlineReply(text);
    if (local) { speak(local); showReply(local); return; }

    if (!API) {
      var demo = 'My brain is not connected in this preview, sir.';
      speak(demo); showReply(demo);
      return;
    }

    // camera requests go straight to vision when the permission is on
    if (appState && appState.perms.camera &&
        /\b(what do you see|look at|can you see|see me|use the camera|in front of you)\b/i.test(text)) {
      lookWithCamera(text, text);
      return;
    }

    busy = true;
    window.jarvisState.set('thinking');
    showAction('Thinking…');
    API.chat(text).then(function (res) {
      busy = false;
      if (res && res.needCamera) {
        window.jarvisState.set('idle');
        lookWithCamera(res.cameraQuestion, res.pendingUserText || text);
        return;
      }
      window.jarvisState.set('idle');
      if (res && res.noKey) {
        var msg = 'I need an API key to think, sir. Open Settings, pick Gemini, OpenAI or Claude, and paste a key.';
        showReply(msg);
        speak('I need an API key first, sir. Please add one in Settings.');
        return;
      }
      var reply = (res && res.text) || 'I am here, sir.';
      // if he asked the time, pop the clock up while answering
      if (/\b(time|clock)\b/i.test(text)) showClock();
      showReply(reply);
      speak(reply);
    }).catch(function (err) {
      busy = false;
      window.jarvisState.set('idle');
      var msg = 'I could not reach the AI: ' + (err && err.message ? err.message : 'connection problem') +
        '. Check the key in Settings with Test connection.';
      showReply(msg);
      speak('I could not reach the AI, sir. Please check my connection in Settings.');
    });
  }

  function sendChat() {
    var v = chatInput.value;
    chatInput.value = '';
    askJarvis(v);
  }
  btnSend.addEventListener('click', sendChat);
  chatInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') sendChat();
    e.stopPropagation();
  });

  // ------------------------------------------------- speech recog. -----
  var recog = null, recogDisabled = false, listeningUi = false;
  function initRecognition() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { recogDisabled = true; return; }
    try {
      recog = new SR();
      recog.lang = 'en-US';
      recog.interimResults = false;
      recog.maxAlternatives = 1;
      recog.onresult = function (e) {
        var txt = e.results && e.results[0] && e.results[0][0] ? e.results[0][0].transcript : '';
        if (txt) askJarvis(txt);
      };
      recog.onerror = function (e) {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed' ||
            e.error === 'network' || e.error === 'audio-capture') {
          recogDisabled = true;
          setStatus('voice typing unavailable — type instead');
        }
        stopListeningUi();
      };
      recog.onend = function () { stopListeningUi(); };
    } catch (e) {
      recogDisabled = true;
      recog = null;
    }
  }
  function stopListeningUi() {
    listeningUi = false;
    btnMic.classList.remove('on');
    if (state === 'listening' && !speaking && !busy) window.jarvisState.set('idle');
  }
  btnMic.addEventListener('click', function () {
    if (listeningUi) {
      try { if (recog) recog.stop(); } catch (e) { /* ignore */ }
      stopListeningUi();
      return;
    }
    startMicAnalyser();
    window.jarvisState.set('listening');
    btnMic.classList.add('on');
    showAction('Listening…');
    if (recog && !recogDisabled) {
      listeningUi = true;
      try { recog.start(); } catch (e) { listeningUi = false; }
    }
  });
  initRecognition();

  // ------------------------------------------------------- settings ----
  var currentProvider = 'gemini';
  var PROVIDER_LABELS = { gemini: 'Gemini', openai: 'OpenAI', anthropic: 'Claude (Anthropic)' };

  var keyInput = document.getElementById('keyInput');
  var keyLabel = document.getElementById('keyLabel');
  var testResult = document.getElementById('testResult');
  var voiceSelect = document.getElementById('voiceSelect');
  var rateRange = document.getElementById('rateRange');
  var pitchRange = document.getElementById('pitchRange');
  var rateVal = document.getElementById('rateVal');
  var pitchVal = document.getElementById('pitchVal');
  var memInfo = document.getElementById('memInfo');

  function populateVoiceSelect() {
    if (!voiceSelect) return;
    var current = voiceSelect.value;
    voiceSelect.innerHTML = '';
    var names = voices.map(function (v) { return v.name; });
    names.forEach(function (n) {
      var opt = document.createElement('option');
      opt.value = n; opt.textContent = n;
      voiceSelect.appendChild(opt);
    });
    var chosen = pickVoice();
    var want = voiceCfg.name || (chosen ? chosen.name : '') || current;
    if (want && names.indexOf(want) >= 0) voiceSelect.value = want;
  }
  if ('speechSynthesis' in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  function applyState(s) {
    if (!s) return;
    appState = s;
    currentProvider = s.provider || 'gemini';
    voiceCfg = {
      name: (s.voice && s.voice.name) || '',
      rate: (s.voice && s.voice.rate) || 1.0,
      pitch: (s.voice && s.voice.pitch == null ? 0.9 : s.voice.pitch)
    };
    document.querySelectorAll('.provTabs button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-prov') === currentProvider);
    });
    keyLabel.textContent = 'API key for ' + (PROVIDER_LABELS[currentProvider] || currentProvider);
    keyInput.placeholder = s.hasKey[currentProvider]
      ? 'Key saved on this PC ✓ — paste a new one to replace it'
      : 'Paste your ' + (PROVIDER_LABELS[currentProvider] || '') + ' API key here';
    document.getElementById('permApps').checked = !!s.perms.apps;
    document.getElementById('permControl').checked = !!s.perms.control;
    document.getElementById('permCamera').checked = !!s.perms.camera;
    rateRange.value = voiceCfg.rate;
    pitchRange.value = voiceCfg.pitch;
    rateVal.textContent = Number(voiceCfg.rate).toFixed(2);
    pitchVal.textContent = Number(voiceCfg.pitch).toFixed(2);
    populateVoiceSelect();
    if (voiceCfg.name) voiceSelect.value = voiceCfg.name;
    memInfo.textContent = s.memory.facts + ' facts remembered • ' +
      s.memory.history + ' conversation entries saved';
  }

  function openSettings() { settingsEl.classList.add('open'); }
  function closeSettings() { settingsEl.classList.remove('open'); }
  btnSettings.addEventListener('click', function () {
    if (settingsEl.classList.contains('open')) closeSettings();
    else {
      openSettings();
      if (API) API.getState().then(applyState).catch(function () { /* keep last state */ });
    }
  });
  document.getElementById('settingsClose').addEventListener('click', closeSettings);

  document.querySelectorAll('.provTabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = b.getAttribute('data-prov');
      testResult.textContent = '';
      testResult.className = '';
      if (API) API.setProvider(p).then(applyState);
      else { currentProvider = p; }
    });
  });

  document.getElementById('btnSaveKey').addEventListener('click', function () {
    var k = keyInput.value.trim();
    if (!k) {
      testResult.textContent = 'Paste a key first, then Save.';
      testResult.className = 'bad';
      return;
    }
    if (!API) { testResult.textContent = 'Not available in preview.'; return; }
    API.saveKey(currentProvider, k).then(function (res) {
      keyInput.value = '';
      if (res && res.state) applyState(res.state);
      testResult.textContent = 'Key saved — encrypted on this PC.';
      testResult.className = 'ok';
    }).catch(function (err) {
      testResult.textContent = 'Save failed: ' + (err && err.message ? err.message : 'error');
      testResult.className = 'bad';
    });
  });

  document.getElementById('btnGetKey').addEventListener('click', function () {
    if (API) API.openKeyPage(currentProvider);
  });

  document.getElementById('btnTestKey').addEventListener('click', function () {
    if (!API) { testResult.textContent = 'Not available in preview.'; return; }
    testResult.textContent = 'Testing…';
    testResult.className = '';
    API.testConnection(currentProvider).then(function (res) {
      testResult.textContent = res.message || (res.ok ? 'Connected.' : 'Failed.');
      testResult.className = res.ok ? 'ok' : 'bad';
    }).catch(function (err) {
      testResult.textContent = 'Test failed: ' + (err && err.message ? err.message : 'error');
      testResult.className = 'bad';
    });
  });

  function saveVoiceFromUi() {
    voiceCfg = {
      name: voiceSelect.value || '',
      rate: parseFloat(rateRange.value) || 1.0,
      pitch: parseFloat(pitchRange.value) || 0.9
    };
    rateVal.textContent = voiceCfg.rate.toFixed(2);
    pitchVal.textContent = voiceCfg.pitch.toFixed(2);
    if (API) API.saveVoice(voiceCfg).then(applyState).catch(function () { /* ignore */ });
  }
  voiceSelect.addEventListener('change', saveVoiceFromUi);
  rateRange.addEventListener('input', saveVoiceFromUi);
  pitchRange.addEventListener('input', saveVoiceFromUi);
  document.getElementById('btnVoiceTest').addEventListener('click', function () {
    speak('Hello sir, this is how I sound.');
  });

  function savePermsFromUi() {
    var perms = {
      apps: document.getElementById('permApps').checked,
      control: document.getElementById('permControl').checked,
      camera: document.getElementById('permCamera').checked
    };
    if (!perms.camera) stopCamera();
    if (API) API.savePerms(perms).then(applyState).catch(function () { /* ignore */ });
    else if (appState) appState.perms = perms;
  }
  ['permApps', 'permControl', 'permCamera'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', savePermsFromUi);
  });

  // --------------------------------------------------------- memory ----
  var memViewer = document.getElementById('memViewer');
  var memList = document.getElementById('memList');
  document.getElementById('btnMemView').addEventListener('click', function () {
    if (!API) { memList.innerHTML = '<div class="empty">Not available in preview.</div>'; memViewer.classList.add('show'); return; }
    API.getMemory().then(function (mem) {
      if (!mem.facts.length) {
        memList.innerHTML = '<div class="empty">No facts saved yet. Tell Jarvis "remember …" and he will keep it here.</div>';
      } else {
        var ul = document.createElement('ul');
        mem.facts.forEach(function (f) {
          var li = document.createElement('li');
          li.textContent = f;
          ul.appendChild(li);
        });
        memList.innerHTML = '';
        memList.appendChild(ul);
      }
      memViewer.classList.add('show');
    });
  });
  document.getElementById('btnMemClose').addEventListener('click', function () {
    memViewer.classList.remove('show');
  });
  document.getElementById('btnMemClear').addEventListener('click', function () {
    if (!window.confirm('Erase everything Jarvis remembers? This cannot be undone.')) return;
    if (API) API.clearMemory().then(function (s) {
      applyState(s);
      memList.innerHTML = '<div class="empty">Memory cleared.</div>';
    });
  });

  // ---------------------------------------------------------- debug ----
  window.jarvisDebug = {
    showClock: showClock,
    openSettings: openSettings,
    askJarvis: askJarvis
  };

  // ----------------------------------------------------------- boot ----
  if (API) {
    API.getState().then(applyState).catch(function (err) {
      console.error('Jarvis: getState failed: ' + (err && err.message));
    });
    if (API.onAction) API.onAction(function (label) { showAction(label); });
  } else {
    applyState({
      provider: 'gemini',
      hasKey: { gemini: false, openai: false, anthropic: false },
      voice: voiceCfg,
      perms: { control: false, camera: false, apps: false },
      memory: { facts: 0, history: 0 }
    });
  }
})();

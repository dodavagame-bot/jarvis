'use strict';
/*
 * Jarvis v2.2 renderer.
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
  var cardsEl = document.getElementById('cards');
  var actionEl = document.getElementById('actionLog');
  var chatInput = document.getElementById('chatInput');
  var btnSend = document.getElementById('btnSend');
  var btnUpgrade = document.getElementById('btnUpgrade');
  var btnSettings = document.getElementById('btnSettings');
  var settingsEl = document.getElementById('settings');
  var camFull = document.getElementById('camFull');
  var camVideo = document.getElementById('camVideoFull');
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
  var voiceCfg = { name: '', rate: 0.98, pitch: 1.0 };

  // info-panel + mini-mode animation state
  var emblemAlpha = 1, emblemTarget = 1;
  var miniMode = false, miniT = 0;

  window.jarvisState = {
    set: function (s) {
      if (['idle', 'listening', 'thinking', 'talking'].indexOf(s) >= 0) {
        state = s;
      }
      return state;
    },
    get: function () { return state; },
    states: ['idle', 'listening', 'thinking', 'talking']
  };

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
    R = Math.min(W, H) * (document.body.classList.contains('icon') ? 0.27 : 0.16);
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
  // Flowing script signature — "Jarvis" in a script typeface (Segoe Script
  // on Windows), red gradient + glow, stretched slightly wide, swelling
  // with the pulse. Deliberately NOT block capitals.
  var NAME_FONT_STACK = '"Segoe Script","Brush Script MT","Segoe Print","Apple Chancery",cursive';
  function drawName(cx, cy, p, s) {
    s = s || 1;
    var word = 'Jarvis';
    var targetW = R * 1.34 * s;
    var fs = R * 0.52 * s;
    ctx.save();
    ctx.font = fs + 'px ' + NAME_FONT_STACK;
    var w0 = ctx.measureText(word).width || 1;
    fs = fs * (targetW / (w0 * 1.15));
    ctx.font = fs + 'px ' + NAME_FONT_STACK;
    ctx.translate(cx, cy + R * 0.02 * s);
    ctx.scale(1.15 * (1 + p * 0.05), 1 + p * 0.05);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var grad = ctx.createLinearGradient(0, -fs * 0.55, 0, fs * 0.60);
    grad.addColorStop(0, '#FF7A9C');
    grad.addColorStop(0.45, '#FF2D55');
    grad.addColorStop(1, '#C40E35');
    ctx.shadowColor = 'rgba(' + ROSE + ',0.85)';
    ctx.shadowBlur = R * s * (0.07 + p * 0.08);
    ctx.lineWidth = Math.max(1, fs * 0.012);
    ctx.strokeStyle = 'rgba(110,0,24,0.45)';
    ctx.strokeText(word, 0, 0);
    ctx.fillStyle = grad;
    ctx.fillText(word, 0, 0);
    ctx.restore();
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

    // animate the info-mode fade and the mini-mode docking
    emblemAlpha += (emblemTarget - emblemAlpha) * 0.07;
    if (Math.abs(emblemTarget - emblemAlpha) < 0.01) emblemAlpha = emblemTarget;
    miniT += ((miniMode ? 1 : 0) - miniT) * 0.075;
    if (Math.abs((miniMode ? 1 : 0) - miniT) < 0.01) miniT = miniMode ? 1 : 0;
    var ease = miniT * miniT * (3 - 2 * miniT);
    var ghost = ease > 0.35; // window mostly transparent — desktop shows through
    var drawAlpha = miniT > 0.02 ? 1 : emblemAlpha;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ghost) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(DPR, DPR);

    // faint drifting grid (not while the window is transparent)
    if (gridPattern && !ghost) {
      var gx = (now * 0.004) % 56, gy = (now * 0.0027) % 56;
      ctx.save();
      ctx.translate(-gx, -gy);
      ctx.fillStyle = gridPattern;
      ctx.fillRect(0, 0, W + 56, H + 56);
      ctx.restore();
    }

    // emblem center: screen center normally, bottom-right dock in mini mode
    var miniR = R * 0.32;
    var cx = W / 2 + ((W - miniR * 2.3) - W / 2) * ease;
    var cy = H / 2 + ((H - miniR * 2.3) - H / 2) * ease;

    ctx.save();
    ctx.globalAlpha = drawAlpha;

    // pulse halo (not in mini mode)
    if (!ghost) {
      var haloR = R * (2.0 + pulse * 0.45);
      var halo = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, haloR);
      halo.addColorStop(0, 'rgba(' + ROSE + ',' + (0.10 + glow * 0.15) + ')');
      halo.addColorStop(0.55, 'rgba(' + ROSE + ',' + (0.04 + glow * 0.06) + ')');
      halo.addColorStop(1, 'rgba(' + ROSE + ',0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(cx, cy, haloR, 0, Math.PI * 2); ctx.fill();
    }

    // emblem layers
    var sAll = (1 + pulse * 0.045) * (1 - ease * 0.68);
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

    drawName(cx, cy, pulse, 1 - ease * 0.68);
    ctx.restore();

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
    ensureBestVoice();
  }
  // Most natural voices first — exact names, in priority order.
  var VOICE_PRIORITY = [
    'Microsoft Aria Online (Natural)',
    'Microsoft Jenny Online (Natural)',
    'Microsoft Guy Online (Natural)',
    'Google US English',
    'Microsoft Aria',
    'Microsoft Jenny',
    'Microsoft Guy',
    'Microsoft Zira'
  ];
  function pickVoice() {
    if (!voices.length) return null;
    var i, p;
    if (voiceCfg.name) {
      for (i = 0; i < voices.length; i++) if (voices[i].name === voiceCfg.name) return voices[i];
    }
    // exact-name pass
    for (p = 0; p < VOICE_PRIORITY.length; p++) {
      for (i = 0; i < voices.length; i++) if (voices[i].name === VOICE_PRIORITY[p]) return voices[i];
    }
    // contains pass (some builds append " - English (United States)")
    for (p = 0; p < VOICE_PRIORITY.length; p++) {
      for (i = 0; i < voices.length; i++) {
        if (voices[i].name.indexOf(VOICE_PRIORITY[p]) >= 0) return voices[i];
      }
    }
    for (i = 0; i < voices.length; i++) if (/^en[-_]US/i.test(voices[i].lang || '')) return voices[i];
    for (i = 0; i < voices.length; i++) if (/^en/i.test(voices[i].lang || '')) return voices[i];
    return voices[0];
  }
  // First run (no voice chosen yet): actively select the best available
  // voice and SAVE the choice, instead of leaving the robotic default.
  var bestVoiceTried = false;
  function ensureBestVoice() {
    if (bestVoiceTried || !voices.length || !appState) return;
    if (voiceCfg.name) { bestVoiceTried = true; return; }
    var v = pickVoice();
    if (!v) return;
    bestVoiceTried = true;
    voiceCfg.name = v.name;
    populateVoiceSelect();
    if (API) {
      API.saveVoice(voiceCfg).then(function (s) { if (s) applyState(s); })
        .catch(function () { /* keep the local choice */ });
    }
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

  // Strip markdown symbols and URLs so they are never read aloud.
  function sanitizeForSpeech(text) {
    return String(text || '')
      .replace(/https?:\/\/[^\s)]+/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/[*_#`>~]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  // Split into sentence chunks so speech flows naturally instead of one
  // long monotone utterance. Very short fragments merge with the previous.
  function splitSentences(text) {
    var parts = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text];
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      if (out.length && out[out.length - 1].length < 40) out[out.length - 1] += ' ' + p;
      else out.push(p);
    }
    return out.length ? out : [text];
  }

  // Runs when a spoken reply fully ends: the info panel (if open) starts
  // its dismiss countdown, and mini mode (if active) hands the screen back.
  function speechFinished() {
    if (cardsEl.classList.contains('show')) scheduleCardsDismiss(3500);
    if (miniMode && !cameraMode) setMini(false);
  }

  var speakToken = 0;
  function speak(text, done) {
    var finish = function () { if (done) done(); };
    var clean = sanitizeForSpeech(text);
    if (!clean) { finish(); return; }
    speaking = true;
    var my = ++speakToken;
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        var chunks = splitSentences(clean);
        var v = pickVoice();
        var remaining = chunks.length;
        chunks.forEach(function (chunk, idx) {
          var u = new SpeechSynthesisUtterance(chunk);
          if (v) u.voice = v;
          u.rate = voiceCfg.rate || 0.98;
          u.pitch = voiceCfg.pitch == null ? 1.0 : voiceCfg.pitch;
          if (idx === 0) {
            u.onstart = function () {
              if (my === speakToken) window.jarvisState.set('talking');
            };
          }
          var counted = false;
          var doneChunk = function () {
            if (counted || my !== speakToken) return;
            counted = true;
            remaining--;
            if (remaining <= 0) {
              speaking = false;
              if (!busy) window.jarvisState.set('idle');
              speechFinished();
              finish();
            }
          };
          u.onend = doneChunk;
          u.onerror = doneChunk;
          window.speechSynthesis.speak(u);
        });
        setTimeout(function () {
          if (my === speakToken && window.speechSynthesis.speaking && state !== 'talking') {
            window.jarvisState.set('talking');
          }
        }, 250);
        return;
      } catch (e) { /* fall through */ }
    }
    var dur = Math.min(6000, 900 + clean.length * 45);
    simulateTalking(dur);
    setTimeout(function () { speechFinished(); finish(); }, Math.min(dur, 1200));
  }

  // ---------------------------------------------------- on-screen text -
  var actionTimer = null;
  function showAction(text) {
    actionEl.textContent = text || '';
    actionEl.classList.add('show');
    clearTimeout(actionTimer);
    actionTimer = setTimeout(function () { actionEl.classList.remove('show'); }, 2600);
  }

  function fmtTime(d) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function fmtDate(d) {
    return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  // ------------------------------------------------------ info cards ---
  // ROSE-style white cards: when Jarvis answers, the emblem fades out
  // and one or two white-bordered cards (thin white border, see-through
  // black, white text, small caps header) show the answer. There is NO
  // close button — Jarvis dismisses the cards himself: a few seconds
  // after the spoken answer ends (speechFinished restarts the countdown),
  // or when a new question arrives.
  var cardsTimer = null, cardsClockInterval = null, cardsClockEls = null;
  function stopCardsClock() {
    if (cardsClockInterval) { clearInterval(cardsClockInterval); cardsClockInterval = null; }
    cardsClockEls = null;
  }
  function buildCard(spec) {
    var card = document.createElement('div');
    card.className = 'jcard' + (spec.side ? ' side' : ' main');
    if (spec.head) {
      var h = document.createElement('div');
      h.className = 'cardHead';
      h.textContent = spec.head;
      card.appendChild(h);
    }
    var big = null;
    if (spec.big) {
      big = document.createElement('div');
      big.className = 'cardBig';
      big.textContent = spec.big;
      card.appendChild(big);
    }
    var body = null;
    if (spec.text) {
      body = document.createElement('div');
      body.className = 'cardText';
      body.textContent = spec.text;
      card.appendChild(body);
    }
    return { el: card, big: big, body: body };
  }
  function showCards(specs, opts) {
    opts = opts || {};
    stopCardsClock();
    cardsEl.innerHTML = '';
    var built = [];
    specs.forEach(function (spec) {
      var b = buildCard(spec);
      built.push(b);
      cardsEl.appendChild(b.el);
    });
    cardsEl.classList.add('show');
    if (!miniMode) emblemTarget = 0;
    if (opts.clock && built.length) {
      cardsClockEls = built[0];
      var tick = function () {
        var now = new Date();
        if (cardsClockEls.big) cardsClockEls.big.textContent = fmtTime(now);
        if (cardsClockEls.body) cardsClockEls.body.textContent = fmtDate(now);
      };
      tick();
      cardsClockInterval = setInterval(tick, 1000);
    }
    scheduleCardsDismiss(opts.holdMs || 9000);
  }
  function scheduleCardsDismiss(ms) {
    clearTimeout(cardsTimer);
    cardsTimer = setTimeout(hideCards, ms);
  }
  function hideCards() {
    clearTimeout(cardsTimer);
    stopCardsClock();
    cardsEl.classList.remove('show');
    if (!miniMode) emblemTarget = 1;
  }
  // Deterministic split: a reply with a list / several lines puts the
  // first line in the main card and the rest in a DETAILS side card; a
  // long single-block reply splits at a sentence boundary into a MORE
  // card. Short replies stay in one card. No AI-generated layout.
  function splitAnswerCards(title, text) {
    var head = String(title || 'Jarvis').toUpperCase();
    var lines = String(text || '').split('\n')
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return !!s; });
    if (lines.length >= 3) {
      return [
        { head: head, text: lines[0] },
        { head: head + ' // DETAILS', text: lines.slice(1).join('\n'), side: true }
      ];
    }
    var t = lines.join('\n');
    if (t.length > 340) {
      var mid = Math.floor(t.length / 2);
      var cut = -1, m;
      var re = /[.!?]\s+/g;
      while ((m = re.exec(t))) {
        if (m.index <= mid) cut = m.index + 1; else break;
      }
      if (cut > 80 && cut < t.length - 40) {
        return [
          { head: head, text: t.slice(0, cut).trim() },
          { head: head + ' // MORE', text: t.slice(cut).trim(), side: true }
        ];
      }
    }
    return [{ head: head, text: t }];
  }
  function showInfo(opts) {
    opts = opts || {};
    if (opts.clock) {
      showCards(
        [{ head: String(opts.title || 'Time').toUpperCase(), big: fmtTime(new Date()), text: fmtDate(new Date()) }],
        { clock: true, holdMs: opts.holdMs || 30000 });
      return;
    }
    if (opts.cards) { showCards(opts.cards, opts); return; }
    showCards(splitAnswerCards(opts.title || 'Jarvis', opts.text || ''), opts);
  }
  function hideInfo() { hideCards(); }
  function showReply(text, title) {
    showInfo({ title: title || 'Jarvis', text: text || '' });
  }
  function showClock() {
    showInfo({ title: 'Time', clock: true, holdMs: 30000 });
  }

  // ------------------------------------------------------- mini mode ---
  // While Jarvis works the PC, the emblem shrinks to a small docked
  // emblem (bottom-right) and the window goes transparent + click-through
  // so the app he opened fills the screen. Exits when the reply is spoken.
  function setMini(on) {
    if (miniMode === on) return;
    miniMode = on;
    document.body.classList.toggle('mini', on);
    if (on) {
      hideInfo();
      emblemTarget = 1;
    }
    if (API && API.setMini) API.setMini(on);
  }

  // --------------------------------------------------------- weather ---
  // Open-Meteo: free, no API key. Works with no AI key at all.
  var WEATHER_CODES = {
    0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
    45: 'Foggy', 48: 'Foggy', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Drizzle',
    56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain',
    65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow',
    73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers',
    81: 'Showers', 82: 'Violent showers', 85: 'Snow showers', 86: 'Snow showers',
    95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail'
  };
  function isWeatherQuestion(t) {
    return /\b(weather|forecast|radar|temperature outside|how (hot|cold|warm) (is it|outside)|will it rain|is it (raining|snowing))\b/i.test(t);
  }
  function fetchJsonLocal(url, timeoutMs) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 12000);
    return fetch(url, { signal: ctrl.signal })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .finally(function () { clearTimeout(timer); });
  }
  function answerWeather(text) {
    var city = (appState && appState.city) || 'Tampa';
    var m = String(text || '').match(/\bin\s+([A-Za-z][A-Za-z .'-]{1,40})\s*[?.!]*$/i);
    if (m) city = m[1].trim();
    var isRadar = /\bradar\b/i.test(text || '');
    showInfo({ title: 'Weather', text: 'Checking the weather for ' + city + '…' });
    window.jarvisState.set('thinking');
    fetchJsonLocal('https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(city) + '&count=1&language=en&format=json')
      .then(function (g) {
        if (!g || !g.results || !g.results.length) throw new Error('city not found');
        var place = g.results[0];
        var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + place.latitude +
          '&longitude=' + place.longitude +
          '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
          '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
          '&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=1';
        return fetchJsonLocal(url).then(function (w) { return { place: place, w: w }; });
      })
      .then(function (data) {
        var place = data.place, w = data.w;
        if (!w || !w.current || !w.daily) throw new Error('no data');
        var c = w.current, d = w.daily;
        var desc = WEATHER_CODES[c.weather_code] || '—';
        var hi = Math.round(d.temperature_2m_max[0]);
        var lo = Math.round(d.temperature_2m_min[0]);
        var rain = (d.precipitation_probability_max && d.precipitation_probability_max[0] != null)
          ? Math.round(d.precipitation_probability_max[0]) : null;
        var placeName = place.name + (place.admin1 ? ', ' + place.admin1 : '');
        var mainText = desc + ' right now\n' +
          Math.round(c.temperature_2m) + '°F — feels like ' + Math.round(c.apparent_temperature) + '°F';
        if (isRadar) mainText += '\n\nLive radar maps are not built in — these are the fullest current conditions for ' + placeName + '.';
        var detailLines = [
          'High ' + hi + '°F · Low ' + lo + '°F',
          'Humidity: ' + Math.round(c.relative_humidity_2m) + '%',
          'Wind: ' + Math.round(c.wind_speed_10m) + ' mph'
        ];
        if (rain != null) detailLines.splice(1, 0, 'Rain chance: ' + rain + '%');
        window.jarvisState.set('idle');
        showCards([
          { head: (isRadar ? 'CONDITIONS' : 'WEATHER') + ' // ' + placeName.toUpperCase(), text: mainText },
          { head: 'DETAILS', text: detailLines.join('\n'), side: true }
        ]);
        speak('Right now in ' + place.name + ' it is ' + Math.round(c.temperature_2m) +
          ' degrees and ' + desc.toLowerCase() + '. Today the high is ' + hi +
          ' and the low is ' + lo + (rain != null ? ', with a ' + rain + ' percent chance of rain.' : '.'));
      })
      .catch(function () {
        window.jarvisState.set('idle');
        showInfo({
          title: 'Weather',
          text: 'I could not get the weather for ' + city + ' — the weather service did not answer. Check the internet connection and try again.'
        });
        speak('I could not get the weather, sir. The weather service did not answer.');
      });
  }

  // --------------------------------------------------------- camera ----
  // Camera MODE (v2.2): the feed fills the Jarvis screen, the emblem
  // docks MINI at the bottom-right (the v2.1 mini machinery), and white
  // cards overlay the view. Entered from Settings ("Look through the
  // camera"), from typed commands ("activate the camera", "scan this",
  // "look at this", "what is this"), or when the AI asks to look.
  // "Close camera" (command or the on-screen button) stops the feed and
  // brings the emblem back to the center. Frames are NEVER saved.
  var camStream = null;
  var cameraMode = false;
  var camAutoTimer = null;
  var scanQuestion = 'What is this object/device? What can it connect to? Answer briefly.';
  var scanUserText = '';

  function startCamera() {
    if (camStream) return Promise.resolve(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.resolve(false);
    return navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false })
      .then(function (stream) {
        camStream = stream;
        camVideo.srcObject = stream;
        return true;
      })
      .catch(function () { return false; });
  }
  function stopCamera() {
    if (camStream) {
      camStream.getTracks().forEach(function (t) { t.stop(); });
      camStream = null;
    }
    if (camVideo) camVideo.srcObject = null;
  }

  function enterCameraMode(question, userText) {
    if (cameraMode) { scanCamera(); return; }
    if (!appState || !appState.perms.camera) {
      showReply('Turn on the Camera permission in Settings first.', 'Camera');
      speak('The camera permission is off, sir. You can turn it on in Settings.');
      return;
    }
    scanQuestion = question || 'What is this object/device? What can it connect to? Answer briefly.';
    scanUserText = userText || '';
    showAction('Opening the camera…');
    startCamera().then(function (ok) {
      if (!ok) {
        showReply('Camera could not be opened.', 'Camera');
        speak('I could not open the camera, sir.');
        return;
      }
      cameraMode = true;
      document.body.classList.add('camera');
      camFull.classList.add('show');
      setMini(true); // docks the emblem bottom-right + hides the chrome
      if (API && API.setCameraMode) API.setCameraMode(true); // buttons stay clickable
      hideCards();
      clearTimeout(camAutoTimer);
      camAutoTimer = setTimeout(function () { if (cameraMode) scanCamera(); }, 1500);
    });
  }

  function exitCameraMode(silent) {
    if (!cameraMode && !camStream) return;
    clearTimeout(camAutoTimer);
    cameraMode = false;
    document.body.classList.remove('camera');
    camFull.classList.remove('show');
    stopCamera();
    hideCards();
    if (API && API.setCameraMode) API.setCameraMode(false);
    setMini(false);
    if (!silent) showAction('Camera closed');
  }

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

  // Scan: capture one frame, send it to the configured vision provider,
  // show the answer in a white card over the camera view and speak it.
  function scanCamera() {
    if (!cameraMode) return;
    if (!API) {
      showCards([{ head: 'SCAN', text: 'Scanning is not available in this preview.' }]);
      return;
    }
    window.jarvisState.set('thinking');
    showAction('Scanning…');
    setTimeout(function () {
      var frameData = captureFrame();
      window.jarvisState.set('idle');
      if (!frameData) {
        showCards([{ head: 'SCAN', text: 'The camera did not give me a picture. Give it a second and tap Scan again.' }]);
        return;
      }
      API.vision(frameData, scanQuestion, scanUserText)
        .then(function (res) {
          if (res && res.noKey) {
            showCards([{
              head: 'SCAN // SETUP NEEDED',
              text: 'To scan and identify what the camera sees, add an API key in Settings — pick Gemini, OpenAI or Claude and paste a key. The camera view still works without one.'
            }]);
            speak('I need an API key in Settings before I can scan, sir. The camera view still works.');
            return;
          }
          var text = (res && res.text) || 'I could not make anything out.';
          showCards([{ head: 'SCAN RESULT', text: text }]);
          speak(text);
        })
        .catch(function (err) {
          showCards([{ head: 'SCAN', text: 'Scanning failed: ' + (err && err.message ? err.message : 'connection problem') + '. Check the key in Settings with Test connection.' }]);
          speak('Something went wrong with the scan, sir.');
        });
    }, 350);
  }

  // The AI tool path ("what do you see") uses the same camera mode.
  function lookWithCamera(question, userText) {
    enterCameraMode(question, userText);
  }

  document.getElementById('btnCamScan').addEventListener('click', function () { scanCamera(); });
  document.getElementById('btnCamClose').addEventListener('click', function () { exitCameraMode(); });

  // "Look" lives in Settings (the main screen keeps only the emblem, the
  // type bar, Upgrade, and the gear) and enters this same camera mode.
  document.getElementById('btnLookSettings').addEventListener('click', function () {
    if (!appState || !appState.perms.camera) {
      speak('The camera permission is off, sir. It is in the Permissions section below.');
      var row = document.getElementById('permCamera').closest('.toggleRow');
      if (row) {
        row.style.outline = '1px solid rgba(255,45,85,.9)';
        setTimeout(function () { row.style.outline = ''; }, 1800);
      }
      return;
    }
    closeSettings();
    enterCameraMode('Describe what you see.', 'What do you see?');
  });

  // ----------------------------------------------------------- chat ----
  // Local answers that never need an AI key. Returns { say, panel? }.
  function offlineReply(text) {
    var t = text.toLowerCase();
    var now = new Date();
    if (/\b(what time|the time|time is it|current time)\b/.test(t)) {
      return {
        say: 'It is ' + fmtTime(now) + ', sir.',
        panel: { title: 'Time', clock: true, holdMs: 30000 }
      };
    }
    if (/\b(what day|what date|the date|today's date|what is today)\b/.test(t)) {
      return {
        say: 'Today is ' + fmtDate(now) + ', sir.',
        panel: { title: 'Date', clock: true, holdMs: 30000 }
      };
    }
    if (/\b(open settings|settings page|show settings)\b/.test(t)) {
      openSettings();
      return { say: 'Settings are open, sir.' };
    }
    return null;
  }

  function askJarvis(rawText) {
    var text = String(rawText || '').trim();
    if (!text || busy) return;
    hideInfo(); // a new question dismisses the previous panel

    // "remember X" — saved locally, no AI needed
    var rem = text.match(/^remember\s+(.+)/i);
    if (rem) {
      var fact = rem[1].trim();
      if (API) {
        API.addFact(fact).then(function (s) { if (s) applyState(s); });
      }
      showReply('Remembered: ' + fact, 'Memory');
      speak('I will remember that, sir.');
      return;
    }
    // auto-save a stated name
    var nameMatch = text.match(/\b(?:my name is|call me)\s+([A-Za-z][A-Za-z ]{0,40})/i);
    if (nameMatch && API) {
      API.addFact('His name is ' + nameMatch[1].trim() + '.');
    }

    var local = offlineReply(text);
    if (local) {
      if (local.panel) showInfo(local.panel);
      else showReply(local.say);
      speak(local.say);
      return;
    }

    // weather is answered locally (Open-Meteo) — no AI key needed
    if (isWeatherQuestion(text)) { answerWeather(text); return; }

    if (!API) {
      var demo = 'My brain is not connected in this preview, sir.';
      speak(demo); showReply(demo);
      return;
    }

    // "open YouTube / open Chrome" — direct command, works from any chat
    // message when the Open-apps permission is on (no AI key needed).
    var openMatch = text.match(/^open\s+(.+)/i);
    if (openMatch && API.openTarget && appState && appState.perms.apps) {
      var target = openMatch[1].trim();
      window.jarvisState.set('thinking');
      API.openTarget(target).then(function (res) {
        window.jarvisState.set('idle');
        var msg = (res && res.result) || 'Done, sir.';
        showReply(msg);
        speak(msg);
      }).catch(function () {
        window.jarvisState.set('idle');
        speak('I could not open that, sir.');
      });
      return;
    }

    // camera MODE commands (v2.2)
    if (/\b(close|stop|turn off|shut off)\s+(the\s+)?camera\b/i.test(text) || /\bcamera off\b/i.test(text)) {
      if (cameraMode) { exitCameraMode(); speak('Camera closed, sir.'); }
      else speak('The camera is already off, sir.');
      return;
    }
    if (/\b(activate|open|turn on|start)\s+(the\s+)?camera\b/i.test(text) ||
        /\bscan this\b/i.test(text) || /\blook at this\b/i.test(text) ||
        /\bwhat is this\b/i.test(text)) {
      enterCameraMode('What is this object/device? What can it connect to? Answer briefly.', text);
      return;
    }

    // other camera requests go to camera mode too when the permission is on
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
        showReply(msg, 'Setup');
        speak('I need an API key first, sir. Please add one in Settings.');
        return;
      }
      var reply = (res && res.text) || 'I am here, sir.';
      // if he asked the time, the answer goes in the clock panel
      if (/\b(time|clock)\b/i.test(text)) showClock();
      else showReply(reply);
      speak(reply);
    }).catch(function (err) {
      busy = false;
      window.jarvisState.set('idle');
      var msg = 'I could not reach the AI: ' + (err && err.message ? err.message : 'connection problem') +
        '. Check the key in Settings with Test connection.';
      showReply(msg, 'Connection');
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
          showAction('Voice typing unavailable — type instead');
        }
        stopListeningUi();
      };
      recog.onend = function () { stopListeningUi(); };
    } catch (e) {
      recogDisabled = true;
      recog = null;
    }
  }
  var btnMicSettings = document.getElementById('btnMicSettings');
  function stopListeningUi() {
    listeningUi = false;
    if (btnMicSettings) {
      btnMicSettings.classList.remove('on');
      btnMicSettings.textContent = 'Start listening';
    }
    if (state === 'listening' && !speaking && !busy) window.jarvisState.set('idle');
  }
  // The mic toggle lives in Settings now.
  btnMicSettings.addEventListener('click', function () {
    if (listeningUi) {
      try { if (recog) recog.stop(); } catch (e) { /* ignore */ }
      stopListeningUi();
      return;
    }
    startMicAnalyser();
    window.jarvisState.set('listening');
    btnMicSettings.classList.add('on');
    btnMicSettings.textContent = 'Stop listening';
    showAction('Listening…');
    if (recog && !recogDisabled) {
      listeningUi = true;
      try { recog.start(); } catch (e) { listeningUi = false; stopListeningUi(); }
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

  var cityInput = document.getElementById('cityInput');
  function applyState(s) {
    if (!s) return;
    appState = s;
    currentProvider = s.provider || 'gemini';
    voiceCfg = {
      name: (s.voice && s.voice.name) || '',
      rate: (s.voice && s.voice.rate) || 0.98,
      pitch: (s.voice && s.voice.pitch == null ? 1.0 : s.voice.pitch)
    };
    if (cityInput && document.activeElement !== cityInput) {
      cityInput.value = s.city || 'Tampa';
    }
    ensureBestVoice();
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
      rate: parseFloat(rateRange.value) || 0.98,
      pitch: parseFloat(pitchRange.value) || 1.0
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
    if (!perms.camera) { exitCameraMode(true); stopCamera(); }
    if (API) API.savePerms(perms).then(applyState).catch(function () { /* ignore */ });
    else if (appState) appState.perms = perms;
  }
  ['permApps', 'permControl', 'permCamera'].forEach(function (id) {
    document.getElementById(id).addEventListener('change', savePermsFromUi);
  });

  // ------------------------------------------------------------ city ---
  cityInput.addEventListener('change', function () {
    var city = cityInput.value.trim() || 'Tampa';
    cityInput.value = city;
    if (appState) appState.city = city;
    if (API && API.setCity) {
      API.setCity(city).then(function (s) { if (s) applyState(s); })
        .catch(function () { /* keep local value */ });
    }
  });

  // --------------------------------------------------------- upgrade ---
  btnUpgrade.addEventListener('click', function () {
    if (!API || !API.upgrade) {
      showAction('Upgrades are not available in this preview');
      return;
    }
    showAction('Checking for updates…');
    API.upgrade();
  });
  function onUpdateStatus(st) {
    if (!st) return;
    if (st.phase === 'available') {
      btnUpgrade.classList.add('hasUpdate');
      showAction('Update found: v' + (st.version || '') + ' — tap Upgrade to install it');
    } else if (st.phase === 'none') {
      showAction("You're on the latest version");
    } else if (st.phase === 'downloading') {
      btnUpgrade.classList.add('hasUpdate');
      showAction('Downloading update…' + (st.percent != null ? ' ' + Math.round(st.percent) + '%' : ''));
    } else if (st.phase === 'downloaded') {
      showAction('Update downloaded — restarting to install…');
    } else if (st.phase === 'checking') {
      showAction('Checking for updates…');
    } else if (st.phase === 'error') {
      showAction('Update check failed — try again later');
    }
  }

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
    showAnswer: function () {
      showCards([
        { head: 'JARVIS', text: 'Photosynthesis is how plants turn sunlight, water, and air into food and oxygen. It is the reason almost all life on Earth has energy to live.' },
        { head: 'JARVIS // DETAILS', side: true, text: 'Happens inside chloroplasts\nUses chlorophyll — the green pigment\nReleases the oxygen we breathe' }
      ], { holdMs: 30000 });
    },
    showWeather: function () {
      showCards([
        { head: 'WEATHER // TAMPA, FLORIDA', text: 'Partly cloudy right now\n82°F — feels like 88°F' },
        { head: 'DETAILS', side: true, text: 'High 89°F · Low 71°F\nRain chance: 20%\nHumidity: 74%\nWind: 9 mph' }
      ], { holdMs: 30000 });
    },
    showCamera: function () {
      cameraMode = true;
      document.body.classList.add('camera');
      camFull.classList.add('show');
      setMini(true);
      showCards([
        { head: 'SCAN RESULT', text: 'That is a USB-C power brick. It plugs into a wall outlet and connects to phones, tablets and laptops with a USB-C cable.' }
      ], { holdMs: 30000 });
    },
    openSettings: openSettings,
    askJarvis: askJarvis
  };

  // ----------------------------------------------------------- boot ----
  if (API) {
    API.getState().then(applyState).catch(function (err) {
      console.error('Jarvis: getState failed: ' + (err && err.message));
    });
    if (API.onAction) API.onAction(function (label) { showAction(label); });
    if (API.onUpdateStatus) API.onUpdateStatus(onUpdateStatus);
    if (API.onMini) API.onMini(function (on) { setMini(!!on); });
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

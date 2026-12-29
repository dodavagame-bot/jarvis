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
  var btnSettings = document.getElementById('btnSettings');
  var settingsEl = document.getElementById('settings');
  var camFull = document.getElementById('camFull');
  var camVideo = document.getElementById('camVideoFull');
  var camCanvas = document.getElementById('camCanvas');

  var params = new URLSearchParams(window.location.search);
  if (params.get('icon') === '1') document.body.classList.add('icon');

  // -------------------------------------------------------- palette ----
  // Emblem color themes (Settings → Appearance). Red pink is the default —
  // Dodava's setup. The layer builders read ROSE/ROSE_LT/ROSE_PALE at
  // build time, so switching theme = set the vars + rebuild the layers.
  var THEMES = {
    rose:   { main: '255,45,85',   lt: '255,92,138',  pale: '255,170,190', g0: '#FF7A9C', g1: '#FF2D55', g2: '#C40E35', dark: 'rgba(110,0,24,0.45)' },
    blue:   { main: '45,140,255',  lt: '92,180,255',  pale: '170,215,255', g0: '#7AC2FF', g1: '#2D8CFF', g2: '#0E4EC4', dark: 'rgba(0,30,110,0.45)' },
    white:  { main: '235,238,245', lt: '255,255,255', pale: '205,212,224', g0: '#FFFFFF', g1: '#E8ECF5', g2: '#98A1B4', dark: 'rgba(40,45,60,0.45)' },
    green:  { main: '45,220,130',  lt: '92,240,170',  pale: '175,255,215', g0: '#7AFFC0', g1: '#2DDC82', g2: '#0EA85A', dark: 'rgba(0,90,45,0.45)' },
    purple: { main: '165,80,255',  lt: '195,130,255', pale: '225,195,255', g0: '#D07AFF', g1: '#A550FF', g2: '#6D0EC4', dark: 'rgba(50,0,110,0.45)' },
    orange: { main: '255,130,30',  lt: '255,170,80',  pale: '255,215,170', g0: '#FFBE7A', g1: '#FF821E', g2: '#C85A0E', dark: 'rgba(110,50,0,0.45)' }
  };
  var ROSE = THEMES.rose.main;
  var ROSE_LT = THEMES.rose.lt;
  var ROSE_PALE = THEMES.rose.pale;
  var nameTheme = THEMES.rose;
  var bgMode = 'grid'; // 'grid' | 'plain' | 'blue' | 'image'
  var userTitle = 'Sir';
  var assistantName = 'Jarvis';
  function addr() { return ', ' + String(userTitle || 'Sir').toLowerCase(); }

  // ---------------------------------------------------------- state ----
  var state = 'idle';
  var pulse = 0;
  var glow = 0.35;
  var rotOuter = 0, rotMid = 0;
  var micLevel = 0;
  var forcedPulse = null;
  var speaking = false;
  var busy = false;
  // v2.13 circle vibration: slow water-speaker boop, NOT heartbeat.
  // Mainly moves when YOU talk (mic), gentle when Jarvis talks.
  var vibStyle = 'water';
  var VIB = {
    water:{f:0.0022,amp:0.020,ring:0.35}, calm:{f:0.0014,amp:0.012,ring:0.22},
    ripple:{f:0.0032,amp:0.016,ring:0.45}, wave:{f:0.0018,amp:0.024,ring:0.30},
    orbit:{f:0.0020,amp:0.010,ring:0.80}, breath:{f:0.0011,amp:0.018,ring:0.18},
    speaker:{f:0.0042,amp:0.022,ring:0.40}, echo:{f:0.0026,amp:0.015,ring:0.60},
    gentle:{f:0.0016,amp:0.008,ring:0.25}, still:{f:0.0010,amp:0.003,ring:0.10}
  };

  if (params.get('state')) state = params.get('state');
  if (params.get('pulse') === 'peak') forcedPulse = 1;

  var appState = null; // last publicState() from main
  var voiceCfg = { name: '', rate: 1.06, pitch: 1, provider: 'kokoro', kokoroVoice: 'am_michael', piperVoice: 'sam', piperDeclined: false };
  var selectedCameraId = '';
  var speakAlerts = false; // v2.5.3 silent alerts by default // v2.4.1 camera picker ('' = default)

  // info-panel + mini-mode animation state
  var emblemAlpha = 1, emblemTarget = 1;
  var miniMode = false, miniT = 0, externalDocked = false, panelMode = false; // v2.17 panels: logo docked, mouse still clicks panels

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
  var gridPattern = null, gridPatternBlue = null;
  (function makeGrid() {
    function tile(color) {
      var t = document.createElement('canvas');
      t.width = 32; t.height = 32;
      var g = t.getContext('2d');
      g.strokeStyle = color;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0.5, 0); g.lineTo(0.5, 32);
      g.moveTo(0, 0.5); g.lineTo(32, 0.5);
      g.stroke();
      return ctx.createPattern(t, 'repeat');
    }
    gridPattern = tile('rgba(255,255,255,0.07)');
    gridPatternBlue = gridPattern; // v2.17 grid squares ALWAYS white, any color
  })();

  // Apply an appearance theme from Settings: palette vars + CSS accent,
  // background mode (+ the user's own picture), and an emblem rebuild.
  var lastThemeKey = '';
  function applyTheme(theme) {
    if (!theme) return;
    var t = THEMES[theme.emblem] || THEMES.rose;
    ROSE = t.main; ROSE_LT = t.lt; ROSE_PALE = t.pale; nameTheme = t;
    document.documentElement.style.setProperty('--acc', t.main);
    bgMode = theme.background || 'grid';
    var img = document.getElementById('bgImg');
    if (bgMode === 'image' && theme.image) {
      img.src = 'file:///' + String(theme.image).replace(/\\/g, '/');
      img.style.display = 'block';
    } else {
      img.style.display = 'none';
    }
    var key = JSON.stringify(theme);
    if (key !== lastThemeKey) {
      lastThemeKey = key;
      buildLayers();
    }
    if (theme.vibration && VIB[theme.vibration]) vibStyle = theme.vibration;
    var vibSel = document.getElementById('vibSelect'); if (vibSel) vibSel.value = vibStyle;
    var bgSel = document.getElementById('bgSelect');
    var emSel = document.getElementById('emblemSelect');
    if (bgSel) bgSel.value = bgMode;
    if (emSel) emSel.value = theme.emblem || 'rose';
    var nameEl = document.getElementById('bgImageName');
    if (nameEl) {
      nameEl.textContent = theme.image
        ? 'Picture: ' + String(theme.image).split(/[\\/]/).pop()
        : 'No picture chosen yet.';
    }
  }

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
    DPR = 1; // v2.10 weak PC // v2.4: lighter on weak PCs, still smooth
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    R = Math.min(W, H) * (document.body.classList.contains('icon') ? 0.27 : 0.135);
    buildLayers();
  }
  window.addEventListener('resize', resize);
  resize();

  // --------------------------------------------------------- energy ----
  function targetEnergy(t) {
    if (forcedPulse !== null) return forcedPulse;
    var v = VIB[vibStyle] || VIB.water;
    var slow = 0.5 + 0.5 * Math.sin(t * v.f);
    switch (state) {
      case 'listening': {
        var m = readMic();
        micLevel += (m - micLevel) * 0.30;
        return Math.max(0.14 + 0.06 * slow, Math.min(1, micLevel * 1.15)); // you talking drives it
      }
      case 'thinking': return 0.30 + 0.10 * slow;
      case 'talking': return 0.30 + 0.12 * slow; // gentle, no heartbeat beat
      default: return 0.15 + 0.07 * slow;
    }
  }

  // ------------------------------------------------------ JARVIS text --
  // Flowing script signature — "Jarvis" in a script typeface (Segoe Script
  // on Windows), red gradient + glow, stretched slightly wide, swelling
  // with the pulse. Deliberately NOT block capitals.
  var NAME_FONT_STACK = '"Segoe Script","Brush Script MT","Segoe Print","Apple Chancery",cursive';
  function drawName(cx, cy, p, s) {
    s = s || 1;
    var word = assistantName || 'Jarvis';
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
    grad.addColorStop(0, nameTheme.g0);
    grad.addColorStop(0.45, nameTheme.g1);
    grad.addColorStop(1, nameTheme.g2);
    ctx.shadowColor = 'rgba(' + ROSE + ',0.85)';
    ctx.shadowBlur = R * s * (0.07 + p * 0.08);
    ctx.lineWidth = Math.max(1, fs * 0.012);
    ctx.strokeStyle = nameTheme.dark;
    ctx.strokeText(word, 0, 0);
    ctx.fillStyle = grad;
    ctx.fillText(word, 0, 0);
    ctx.restore();
  }

  // --------------------------------------------------------- frame -----
  var last = performance.now(); var lastDraw=0; var openT=0;
  function frame(now) { try { frameBody(now); } catch (e) { requestAnimationFrame(frame); } }
  function frameBody(now) {
    if (document.hidden) { requestAnimationFrame(frame); return; }
    var busyPerf = (typeof kokoroBusy!=='undefined'&&kokoroBusy)||state==='thinking'||state==='talking';
    var minMs = 33; // v2.12: always 30fps, circle never freezes/stops
    if(now-lastDraw<minMs){requestAnimationFrame(frame);return;} lastDraw=now;
    var dt = Math.min(50, now - last); last = now;

    var active = state==='thinking'||state==='talking'||speaking||busy||(state==='listening'&&micLevel>0.18);
    openT += ((active?1:0)-openT)*0.08; // flat idle -> opens 3D when talking/working
    var vcfg = VIB[vibStyle] || VIB.water;
    var speedBase = (state === 'thinking' ? 0.10 : (state === 'talking' ? 0.06 : (active?0.05:0.012))) * vcfg.ring / 0.35; // slow 3D turn
    rotOuter += speedBase * dt * 0.001 * 3.0;
    rotMid -= speedBase * dt * 0.001 * 5.1;

    var target = targetEnergy(now);
    pulse += (target - pulse) * (state === 'listening' ? 0.22 : 0.06); // smooth, never jumps/freezes
    var glowTarget = state === 'idle' ? 0.35 : (state === 'listening' ? 0.4 + pulse * 0.5 : 0.55 + pulse * 0.45);
    glow += (glowTarget - glow) * 0.08;

    // animate the info-mode fade and the mini-mode docking
    emblemAlpha += (emblemTarget - emblemAlpha) * 0.07;
    if (Math.abs(emblemTarget - emblemAlpha) < 0.01) emblemAlpha = emblemTarget;
    miniT += ((miniMode ? 1 : 0) - miniT) * 0.075;
    if (Math.abs((miniMode ? 1 : 0) - miniT) < 0.01) miniT = miniMode ? 1 : 0;
    var ease = miniT * miniT * (3 - 2 * miniT);
    var ghost = ease > 0.35 && !panelMode; // panels keep black/white-grid Jarvis screen
    var drawAlpha = miniT > 0.02 ? 1 : emblemAlpha;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (ghost || bgMode === 'image') {
      // transparent: the desktop (mini mode) or the user's own picture
      // (#bgImg, behind the canvas) shows through.
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = '#000'; // v2.17 black + white grid only
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(DPR, DPR);

    // faint drifting grid (not while the window is transparent)
    var pat = gridPattern; // white only
    if (pat && !ghost && (bgMode === 'grid' || bgMode === 'blue')) {
      var gx = (now * 0.004) % 32, gy = (now * 0.0027) % 32;
      ctx.save();
      ctx.translate(-gx, -gy);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W + 32, H + 32);
      ctx.restore();
    }

    // emblem center: screen center normally, bottom-right dock in mini mode
    var miniR = R * 0.23;
    var cx = W / 2 + ((W - miniR * 1.4) - W / 2) * ease;
    var cy = H / 2 + ((H - miniR * 1.4) - H / 2) * ease;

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
    var vibAmp = state==='listening' ? vcfg.amp*(0.3+pulse) : (state==='talking'||speaking) ? vcfg.amp*0.45 : active ? vcfg.amp*0.3 : vcfg.amp*0.25;
    var boopEnv = Math.pow(0.5+0.5*Math.sin(now*vcfg.f),2); // boop...boop, pause between
    var vib = (boopEnv-0.35)*vibAmp*2.2; // slow water-speaker, never heartbeat
    var sAll = (1 + vib + pulse * (state==='listening' ? 0.07 : 0.025)) * (1 - ease * 0.77);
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
    // v2.13 Huw look: small ring, thin white/pink arcs, slow 3D turn
    if (openT>0.03) {
      ctx.save(); ctx.globalAlpha=openT*0.9; ctx.lineCap='round';
      for (var ri=0;ri<3;ri++) {
        var tilt=Math.sin(now*0.00055*vcfg.ring/0.35+ri*1.05)*0.62*openT;
        var rr=R*(1.24+ri*0.15), squash=Math.max(0.16,Math.abs(Math.cos(tilt)));
        var a0=now*0.00012*(ri%2?-1:1)+ri*2.1;
        ctx.beginPath();
        ctx.ellipse(0,0,rr,rr*squash,tilt,a0,a0+2.0);
        ctx.strokeStyle=ri===1?'rgba(255,240,244,0.75)':'rgba('+ROSE_LT+','+(0.65-ri*0.15)+')';
        ctx.lineWidth=1.6; ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0,0,rr,rr*squash,tilt,a0+3.4,a0+4.1);
        ctx.strokeStyle='rgba(255,240,244,0.45)'; ctx.lineWidth=1.1; ctx.stroke();
      }
      ctx.restore();
    }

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

    // v2.15 water ripples: slow rings spreading from the circle,
    // stronger while you talk, gentle while Jarvis talks, calm idle.
    if (!ghost) {
      ctx.save(); ctx.translate(cx,cy); ctx.lineCap='round';
      var ripAmp = state==='listening' ? (0.25+pulse*0.75) : (state==='talking'||speaking) ? 0.45 : active ? 0.35 : 0.16;
      for (var rp=0;rp<3;rp++) {
        var ph=((now*0.00016*vcfg.ring/0.35)+rp/3)%1; // slow spread
        var rr2=R*(1.18+ph*0.85)*(1-ease*0.68);
        ctx.beginPath(); ctx.arc(0,0,rr2,0,Math.PI*2);
        ctx.strokeStyle='rgba('+ROSE_LT+','+((1-ph)*0.28*ripAmp).toFixed(3)+')';
        ctx.lineWidth=1.4; ctx.stroke();
      }
      // soft inner water disc breathing with the boop
      var wd=ctx.createRadialGradient(0,0,R*0.1,0,0,R*0.92);
      wd.addColorStop(0,'rgba('+ROSE+','+(0.05+pulse*0.07).toFixed(3)+')');
      wd.addColorStop(1,'rgba('+ROSE+',0)');
      ctx.fillStyle=wd; ctx.beginPath(); ctx.arc(0,0,R*0.92*(1-ease*0.68),0,Math.PI*2); ctx.fill();
      ctx.restore();
    }
    drawName(cx, cy, pulse, 1 - ease * 0.68);
    ctx.restore();

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ------------------------------------------------------------ mic ----
  // Keep a single live stream. A test may borrow it, including when auto listen is off.
  var micSource=null, micGeneration=0, rejectedMicId='', micRequestId='', micStarting=null;
  var audioCtx = null, analyser = null, micData = null, micOn = false;
  var micStream = null, selectedMicId = '', micWorks = false;
  var micError = '', whisperReady = false, micTestMode = false;
  var listenTimer = null;
  function showListen(text, holdMs) { // v2.12: NO Listening label, ever
    var el = document.getElementById('listenStatus');
    if (el) { el.textContent=''; el.classList.remove('show'); }
  }
  function micPlainError(e) {
    switch(e && e.name){
      case 'NotAllowedError':case 'SecurityError':
        return 'Microphone blocked. Allow microphone access for desktop apps in your system privacy settings, then retry.';
      case 'NotFoundError':case 'OverconstrainedError':
        return 'No microphone found. Plug in a headset and try again.';
      case 'NotReadableError':case 'AbortError':
        return 'Cannot open the microphone. Check the connection and close other apps using it.';
      default:return 'Microphone could not start. Check your audio input and try again.';
    }
  }
  function releaseMic(stream){
    if(!stream)return;
    stream.getTracks().forEach(function(t){t.onended=t.onmute=null;t.stop();});
  }
  function stopMicStream() {
    ++micGeneration; micStarting=null;
    vadStopSegment(true);
    if(micSource)try{micSource.disconnect();}catch(_){}
    micSource=null;
    releaseMic(micStream);
    micRequestId='';micStream=null;micOn=micWorks=false;analyser=null;
  }
  // Keep the user's choice separate from the device currently selected by Auto.
  // In particular, never fall through to a Windows alias for an unavailable mic.
  var micSelect=document.getElementById('micSelect'), preferredMicId='', preferenceLoaded=false;
  var micInputs=[], knownInputs=null, latestHeadset='', micListSeq=0, micSaveSeq=0;
  var hiddenMicLabels=false, lastMicMenu='';
  var virtualAudio=/oculus|meta\s*quest|quest (?:link|virtual)|rift (?:s|audio)|virtual|loopback|stereo mix|vb[- ]?audio|voicemeeter|cable (?:input|output)|steam streaming|what u hear|nvidia broadcast|sonar\s*[-–]|blackhole/i;
  var headsetAudio=/head\s*(?:set|phones?)|hands[\s-]*free|ear\s*(?:buds?|phones?)|airpods?|bluetooth|galaxy buds|arctis|hyperx cloud|jabra|wireless ear|wh-\d+|wf-\d+/i;
  function concreteId(id){return !!id && !/^(default|communications)$/i.test(id);}
  function micChoices(devices){
    var outputs=devices.filter(function(d){return d.kind==='audiooutput' && concreteId(d.deviceId) && d.label;});
    var mics=devices.filter(function(d){return d.kind==='audioinput';});
    var base=mics.find(function(d){return d.deviceId==='default';});
    var seen=new Set();
    var inputs=[];
    mics.forEach(function(d){
      if(!concreteId(d.deviceId) || seen.has(d.deviceId))return;
      seen.add(d.deviceId);
      var label=d.label||'', group=d.groupId||'';
      var mates=outputs.filter(function(out){return group && out.groupId===group;});
      var virtual=virtualAudio.test(label) || mates.some(function(out){return virtualAudio.test(out.label);});
      var headset=!virtual && (headsetAudio.test(label)||mates.some(function(out){return headsetAudio.test(out.label);}));
      var primary=!!base && (group && base.groupId===group || label && (base.label||'').endsWith(label));
      inputs.push({id:d.deviceId,label:label,virtual:virtual,headset:headset,primary:primary});
    });
    var headphones=outputs.filter(function(o){return headsetAudio.test(o.label) || /oculus|quest/i.test(o.label);});
    return {inputs:inputs,headphones:headphones,hidden:mics.length>0&&!mics.some(function(m){return !!m.label;})};
  }
  function chooseMic(inputs){
    if(preferredMicId)return inputs.find(function(m){return m.id===preferredMicId;});
    var safe=inputs.filter(function(m){return m.label && !m.virtual && m.id!==rejectedMicId;});
    return safe.find(function(m){return m.headset && m.id===latestHeadset;}) ||
      safe.find(function(m){return m.headset && m.primary;}) || safe.find(function(m){return m.headset;}) ||
      safe.find(function(m){return m.primary;}) || safe[0];
  }
  function drawMicChoices(list){
    var autoChoice=preferredMicId?'':selectedMicId;
    var chosen=list.inputs.find(function(m){return m.id===autoChoice;});
    var summary=JSON.stringify([list.inputs,list.headphones.map(function(o){return o.label;}),preferredMicId,autoChoice,list.hidden]);
    if(!micSelect || summary===lastMicMenu)return;
    lastMicMenu=summary;
    micSelect.textContent='';
    function add(parent,value,text,disabled){
      var opt=document.createElement('option');
      opt.value=value;opt.textContent=text;opt.disabled=!!disabled;parent.appendChild(opt);
    }
    add(micSelect,'','Auto · '+(chosen?chosen.label:'Prefer headset'));
    list.inputs.forEach(function(m,i){
      add(micSelect,m.id,(m.label||'Microphone '+(i+1))+(m.virtual?' · manual only':''),!m.label);
    });
    if(preferredMicId && !selectedMicId)add(micSelect,preferredMicId,'Saved input disconnected',true);
    if(list.headphones.length){
      var group=document.createElement('optgroup');group.label='Headphone outputs';
      list.headphones.forEach(function(o){add(group,'output:'+o.deviceId,o.label+' · playback',true);});
      micSelect.appendChild(group);
    }
    micSelect.value=preferredMicId;
    micSelect.title=micSelect.options && micSelect.selectedIndex>=0 ? micSelect.options[micSelect.selectedIndex].textContent : '';
  }
  function missingMic(){
    if(hiddenMicLabels)return 'Test the microphone to allow access and see input names.';
    if(preferredMicId)return 'Saved microphone is disconnected. Reconnect it or choose Auto.';
    if(micInputs.some(function(m){return m.virtual;}))return 'No available physical microphone. Connect a headset or select an input manually.';
    return 'No usable microphone found. Connect one and try again.';
  }
  async function refreshMicList(){
    var media=navigator.mediaDevices, request=++micListSeq, devices;
    if(!media || !media.enumerateDevices){micError='Audio input is unavailable.';return false;}
    try{devices=await media.enumerateDevices();}
    catch(e){if(request===micListSeq){micError=micPlainError(e);micNotice(micError,'bad');}return false;}
    if(request!==micListSeq)return false;
    var list=micChoices(devices);
    hiddenMicLabels=list.hidden;
    micInputs=list.inputs;
    if(knownInputs)micInputs.forEach(function(m){
      if(m.headset && !knownInputs.has(m.id))latestHeadset=m.id;
    });
    knownInputs=new Set(micInputs.map(function(m){return m.id;}));
    var picked=chooseMic(micInputs);
    selectedMicId=picked?picked.id:'';
    drawMicChoices(list);
    if(!micTestMode && !selectedMicId)micNotice(missingMic(),hiddenMicLabels?'':'bad');
    return true;
  }
  function acquireMic(id){
    return new Promise(function(resolve,reject){
      var media=navigator.mediaDevices;
      if(!media || !media.getUserMedia){reject(Error('no media'));return;}
      var audio={echoCancellation:true,noiseSuppression:true,autoGainControl:true};
      if(id)audio.deviceId={exact:id};
      var expired=false;
      var timer=setTimeout(function(){
        expired=true;var e=Error('mic timeout');e.name='NotReadableError';reject(e);
      },4200);
      media.getUserMedia({audio:audio}).then(function(stream){
        clearTimeout(timer);
        if(expired){releaseMic(stream);return;}
        resolve(stream);
      },function(e){clearTimeout(timer);reject(e);});
    });
  }
  function wakeMicContext(){
    if(audioCtx && audioCtx.state==='suspended')audioCtx.resume().catch(function(){});
  }
  function startMicAnalyser(){
    if(micStarting)return micStarting;
    var live=micStream && micStream.getAudioTracks()[0];
    if(micOn && live && live.readyState==='live' && !live.muted && selectedMicId===micRequestId){
      wakeMicContext();return Promise.resolve(true);
    }
    if(micStream)stopMicStream();
    var generation=micGeneration;
    function current(){return generation===micGeneration && (autoListenWanted || micTestMode);}
    micStarting=(async function(){
      // Some systems hide all IDs until permission is granted. A permission
      // stream is never connected to an analyser, recorder or recognizer.
      if(hiddenMicLabels){
        var permission=await acquireMic('');
        try{if(!current() || !await refreshMicList())return false;}
        finally{releaseMic(permission);}
      }
      if(!current())return false;
      var id=selectedMicId, stream;
      if(!id || hiddenMicLabels)throw new Error(missingMic());
      try{stream=await acquireMic(id);}
      catch(e){
        if(!current() || preferredMicId || /NotAllowed|Security/.test(e.name))throw e;
        rejectedMicId=id;
        if(!await refreshMicList() || !current() || !selectedMicId)throw e;
        id=selectedMicId;
        stream=await acquireMic(id);
      }
      if(!current() || id!==selectedMicId){releaseMic(stream);return false;}
      var track=stream.getAudioTracks()[0];
      var actual=track && track.getSettings && track.getSettings().deviceId;
      var input=micInputs.find(function(m){return m.id===id;});
      if(!track || track.readyState==='ended' || !input || (actual && actual!==id) ||
         (id!==preferredMicId && (input.virtual || virtualAudio.test(track.label||'') || !input.label))){
        releaseMic(stream);
        throw new Error('The selected input changed. Choose a microphone and try again.');
      }
      micStream=stream;
      var AC=window.AudioContext || window.webkitAudioContext;
      if(!audioCtx || audioCtx.state==='closed')audioCtx=new AC();
      wakeMicContext();
      micSource=audioCtx.createMediaStreamSource(stream);
      analyser=audioCtx.createAnalyser();
      analyser.fftSize=1024;
      micData=analyser.getFloatTimeDomainData?new Float32Array(analyser.fftSize):new Uint8Array(analyser.fftSize);
      micSource.connect(analyser);
      micRequestId=id;micOn=micWorks=true;micError='';
      if(!micTestMode)micNotice('Using '+(track.label||input.label)+'.');
      track.onended=function(){
        if(micStream!==stream)return;
        stopMicStream();selectedMicId=rejectedMicId='';
        if(micTestMode)finishMicTest('Microphone disconnected. Reconnect it and try again.','bad');
        if(autoListenWanted)setTimeout(startAutoListen,320);
        else refreshMicList();
      };
      track.onmute=function(){
        setTimeout(function(){
          if(micStream===stream && track.muted && autoListenWanted && !micTestMode)startAutoListen();
        },1000);
      };
      return true;
    })().catch(function(e){
      if(generation!==micGeneration)return false;
      releaseMic(micStream);micStream=null;micOn=micWorks=false;
      micError=e.name==='Error'?e.message:micPlainError(e);
      micNotice(micError,'bad');return false;
    }).finally(function(){if(generation===micGeneration)micStarting=null;});
    return micStarting;
  }
  async function prepareMic(){
    if(micStarting)return micStarting;
    if(!await refreshMicList() || (!autoListenWanted && !micTestMode))return false;
    return startMicAnalyser();
  }
  function readMic(){
    if(!micOn || !analyser)return 0;
    var fp=micData instanceof Float32Array;
    if(fp)analyser.getFloatTimeDomainData(micData);
    else analyser.getByteTimeDomainData(micData);
    var sum=0;
    for(var i=0;i<micData.length;i++){
      var v=fp?micData[i]:(micData[i]-128)/128;
      sum+=v*v;
    }
    return Math.min(1,Math.sqrt(sum/micData.length)*3.2);
  }
  // --- free local ears: record one sentence, Whisper turns it to words
  var vadRecorder = null, vadChunks = [], vadTimer = null;
  var vadSpeechAt = 0, vadStartedAt = 0, vadBusy = false;
  function blobToWavBase64(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var AC = window.AudioContext || window.webkitAudioContext;
      var ctx2 = audioCtx || new AC();
      return ctx2.decodeAudioData(buf.slice(0));
    }).then(function (audio) {
      var len = Math.max(1, Math.round(audio.duration * 16000));
      var off = new OfflineAudioContext(1, len, 16000);
      var src = off.createBufferSource();
      src.buffer = audio;
      src.connect(off.destination);
      src.start();
      return off.startRendering();
    }).then(function (rendered) {
      var ch = rendered.getChannelData(0);
      var bytes = new Uint8Array(44 + ch.length * 2);
      var dv = new DataView(bytes.buffer);
      function wstr(off, s) { for (var i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }
      wstr(0, 'RIFF'); dv.setUint32(4, 36 + ch.length * 2, true);
      wstr(8, 'WAVEfmt '); dv.setUint32(16, 16, true);
      dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
      dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true);
      dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
      wstr(36, 'data'); dv.setUint32(40, ch.length * 2, true);
      for (var i = 0; i < ch.length; i++) {
        var s = Math.max(-1, Math.min(1, ch[i]));
        dv.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      }
      var bin = '';
      for (var j = 0; j < bytes.length; j += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(j, j + 0x8000));
      }
      return btoa(bin);
    });
  }
  // Transcribe chunks during a long turn. Keep recording while speech
  // plays so a sustained interruption can stop the current reply.
  var vadParts = [], vadChain = Promise.resolve(), vadBargeAt = 0, vadSegStart = 0;
  var vadEpoch=0, vadCarry=0, vadFreshSpeech=false;
  function stopSpeakingNow() {
    voiceDeadline=0;
    if (API && API.cancelTurn) API.cancelTurn(askSeq);
    ++askSeq;
    clearTimeout(speakWatchdog);
    speakToken++; speaking = false; busy = false; streamActive = false;
    streamQueue = []; streamSpeaking = false;
    if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
    stopElevenAudio(); window.jarvisState.set('listening');
  }
  function vadTranscribe(blob) {
    if (blob.size < 400) return Promise.resolve('');
    return blobToWavBase64(blob).then(function (b64) {
      if (!API || !API.transcribe) return { ok: false };
      return Promise.race([API.transcribe(b64), new Promise(function (res) {
        setTimeout(function () { res({ ok: false, text: '' }); }, 5200);
      })]);
    }).then(function (r) { return ((r && r.text) || '').trim(); })
      .catch(function () { return ''; });
  }
  var vadTurn=0,vadThinkAt=0;
  function vadStopSegment(discard, isChunk) {
    clearInterval(vadTimer); vadTimer = null;
    var rec = vadRecorder; vadRecorder = null;
    if (discard) {
      ++vadEpoch; vadBusy=false; vadCarry=0; vadParts=[]; vadChain=Promise.resolve();
    }
    var epoch=vadEpoch;
    if (!rec) return;
    var chunks = vadChunks; vadChunks = [];
    var heardSpeech = vadSpeechAt > 0;
    var lastSpeech = vadSpeechAt, newAudio = vadFreshSpeech;
    vadSpeechAt = 0;
    var stopped = new Promise(function (res) {
      var done = false; var fin = function () { if (!done) { done = true; res(); } };
      try { rec.onstop = fin; } catch (e) {}
      setTimeout(fin, 350);
      try { if (rec.state !== 'inactive') rec.stop(); else fin(); } catch (e) { fin(); }
    });
    if (discard || !heardSpeech) {
      vadParts = [];
      if(!discard && !micTestMode && autoListenWanted && micWorks && whisperReady){vadStartSegment();return;}
      return;
    }
    vadBusy=true;
    if(micTestMode)micTestDecoding=true;
    stopped.then(function () { setTimeout(function () {
      if(epoch!==vadEpoch)return;
      var blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      if (isChunk) { // transcribe in background, keep recording NOW
        vadBusy=false;
        if (speaking) { vadParts = []; if (autoListenWanted && micWorks && whisperReady && !micTestMode) vadStartSegment(); return; } // own echo chunk: throw away
        vadCarry=lastSpeech;
        // Launch each six-second section now. Keep results in speech order.
        var part=vadTranscribe(blob), parts=vadParts;
        vadChain=Promise.all([vadChain,part]).then(function(vals){
          if(epoch===vadEpoch && vals[1]) parts.push(vals[1]);
        });
        if (autoListenWanted && micWorks && whisperReady && !micTestMode) vadStartSegment();
        return;
      }
      var lastP = newAudio ? vadTranscribe(blob) : Promise.resolve('');
      var soFar=vadParts, chain=vadChain, stoppedAt=lastSpeech, test=micTestMode;
      vadParts=[]; vadChain=Promise.resolve(); vadBusy=false;
      var utterance=++vadTurn;
      if (!test && autoListenWanted && micWorks && whisperReady) vadStartSegment();
      Promise.all([chain,lastP]).then(function(vals){
        if(epoch!==vadEpoch || utterance!==vadTurn)return;
        var text=soFar.concat([vals[1]]).join(' ').replace(/\s+/g,' ').trim();
        if(test){micTestHeard(text);return;}
        if(text && !playbackEcho(text,stoppedAt))askJarvis(text,stoppedAt);
      }).catch(function(){if(test && epoch===vadEpoch)micTestHeard('');});
    }, 20); });
  }
  function vadStartSegment() {
    if (vadRecorder || vadBusy || !micStream || !whisperReady) return;
    if (!micTestMode && !autoListenWanted) return;
    try {
      var segment = vadChunks = [];
      // A pause immediately after a six-second split still finishes the preceding speech.
      vadSpeechAt=vadCarry; vadCarry=0; vadFreshSpeech=false;
      vadStartedAt = Date.now(); vadSegStart = vadStartedAt; vadBargeAt = 0;
      vadRecorder = new MediaRecorder(micStream);
      vadRecorder.ondataavailable = function (e) {
        if (e.data && e.data.size) segment.push(e.data);
      };
      vadRecorder.start(250);
      vadTimer = setInterval(function () {
        var lvl = readMic();
        var now = Date.now();
        // Keep recording during playback, but ignore brief peaks until an interruption is confirmed.
        // barge-in: he talks over Jarvis -> Jarvis stops, ears already open
        if (speaking && lvl > 0.16) {
          if (!vadBargeAt) vadBargeAt = now;
          else if (now - vadBargeAt > 280) { vadBargeAt = 0; stopSpeakingNow(); }
        } else vadBargeAt = 0;
        if (!speaking && lvl > (micTestMode?0.032:0.063)) { vadSpeechAt=now; vadFreshSpeech=true; }
        if(!speaking && busy && lvl>.13 && vadFreshSpeech){
          if(!vadThinkAt)vadThinkAt=now;
          else if(now-vadThinkAt>180)stopSpeakingNow();
        }else vadThinkAt=0;
        var silentFor = vadSpeechAt ? now - vadSpeechAt : 0;
        if (vadSpeechAt && silentFor > 450 && !speaking) vadStopSegment(false, false);
        else if (vadSpeechAt && now - vadSegStart > 6000 && !micTestMode) vadStopSegment(false, true); // chunk while he talks
        else if (!micTestMode && !vadSpeechAt && now - vadStartedAt > 3500 && !vadParts.length) vadStopSegment(false, false);
      }, 80);
    } catch (e) { vadRecorder = null; }
  }
  function micTestHeard(text) {
    if(!micTestMode)return;
    if(text)finishMicTest('Microphone and speech recognition work. Heard “'+text.slice(0,90)+'”.','ok');
    else finishMicTest('Sound detected. Whisper could not recognize words. Try saying a full sentence.','');
  }

  // ------------------------------------------------------------ TTS ----
  var voices = [];
  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    voices = window.speechSynthesis.getVoices() || [];
    ensureBestVoice();
  }
  // Most natural voices first — exact names, in priority order.
  // Look for a neutral English male voice only if both neural synthesizers fail.
  var VOICE_PRIORITY = [
    'Microsoft Andrew Online (Natural)',
    'Microsoft Brian Online (Natural)',
    'Microsoft Christopher Online (Natural)',
    'Microsoft Eric Online (Natural)',
    'Microsoft Guy Online (Natural)',
    'Microsoft Roger Online (Natural)',
    'Microsoft Steffan Online (Natural)',
    'Microsoft Andrew',
    'Microsoft Brian',
    'Microsoft Guy',
    'Google UK English Male',
    'Microsoft David',
    'Microsoft George',
    'Microsoft Ryan',
    'Alex', 'Daniel', 'Oliver'
  ];
  var MALE_VOICE_NAMES = /\b(andrew|brian|christopher|eric|guy|roger|steffan|david|george|ryan|alex|daniel|oliver|male)\b/i;
  function pickVoice() {
    if (!voices.length) return null;
    var i, p;
    if (voiceCfg.name && MALE_VOICE_NAMES.test(voiceCfg.name)) {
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
    // Some operating systems use region suffixes.
    for (i = 0; i < voices.length; i++) {
      if (/natural/i.test(voices[i].name) && MALE_VOICE_NAMES.test(voices[i].name) &&
          /^en/i.test(voices[i].lang || 'en')) return voices[i];
    }
    for (i = 0; i < voices.length; i++) {
      if (MALE_VOICE_NAMES.test(voices[i].name) && /^en/i.test(voices[i].lang || 'en')) return voices[i];
    }
    return null;
  }
  // Never persist a transient system fallback over a saved Kokoro voice.
  function ensureBestVoice(){
    if(!voices.length||!appState)return;
    var v=pickVoice();
    if(v && !voiceCfg.name)voiceCfg.name=v.name;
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
    // v2.6.3: ears come back after Jarvis stops talking.
    if (typeof autoListenWanted !== 'undefined' && autoListenWanted && micWorks) {
      setTimeout(startAutoListen, 350);
    }
    if (cardsEl.classList.contains('show')) scheduleCardsDismiss(3500);
    if (miniMode && !cameraMode && !externalDocked) setMini(false);
  }


  // Prefer the bundled CPU engine in the Electron utility process. The
  // existing browser worker remains available if native modules cannot load.
  var kokoroTTS=null, kokoroReady=false, kokoroLoading=false, kokoroBusy=false; var kokoroCache={};
  var kokoroWorker=null, kokoroSeq=0, kokoroPending={};
  function wavBlobFromFloat(samples, rate){
    var n=samples.length, buf=new ArrayBuffer(44+n*2), dv=new DataView(buf);
    function ws(o,t){for(var i=0;i<t.length;i++)dv.setUint8(o+i,t.charCodeAt(i));}
    ws(0,'RIFF');dv.setUint32(4,36+n*2,true);ws(8,'WAVEfmt ');dv.setUint32(16,16,true);
    dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,rate,true);
    dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);
    ws(36,'data');dv.setUint32(40,n*2,true);
    for(var i=0;i<n;i++){var v=Math.max(-1,Math.min(1,samples[i]));dv.setInt16(44+i*2,v<0?v*0x8000:v*0x7FFF,true);}
    return new Blob([buf],{type:'audio/wav'});
  }
  // Reject recent playback captured by a loudspeaker mic. Apply this only
  // to recorded turns, never to typed text or the microphone diagnostic.
  var recentlyPlayed=[];
  function speechWords(t){
    return String(t).toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  }
  function rememberPlayback(t){
    var at=Date.now();
    recentlyPlayed=recentlyPlayed.filter(function(p){return p.until>=at;}).slice(-3);
    recentlyPlayed.push({words:speechWords(t),from:at,until:at+Math.min(9500,1100+t.length*77)});
  }
  function playbackEcho(text,stoppedAt){
    if(!stoppedAt || !recentlyPlayed.length)return false;
    var heard=speechWords(text);
    if(!heard)return false;
    var played=recentlyPlayed.filter(function(p){return p.from<=stoppedAt && p.until>=stoppedAt;});
    if(!played.length)return false;
    if(played.some(function(p){return heard===p.words;}))return true;
    if(heard.split(' ').length<3)return false;
    var words=played.map(function(p){return p.words;}).join(' ');
    return (' '+words+' ').indexOf(' '+heard+' ')!==-1;
  }
  var nativeSpeech=false,skipNative=false,voiceWaiters=[],kokoroInFlight=new Map();
  function signalVoice(ready){
    voiceWaiters.splice(0).forEach(function(fn){fn(ready);});
  }
  function warmSpeech(){
    kokoroReady=kokoroTTS=true;kokoroLoading=false;kokoroRetries=0;
    signalVoice(true);
  }
  function loadKokoro(){
    if(kokoroLoading||kokoroReady)return;
    kokoroLoading=true;
    if(!skipNative && API && API.kokoro){
      API.kokoro({type:'load'}).then(function(r){
        if(!r || !r.ok)throw Error('Using browser engine');
        nativeSpeech=true;warmSpeech();
      }).catch(function(){skipNative=true;kokoroLoading=false;loadKokoro();});
      return;
    }
    try{
      var code="let KokoroTTS;async function init(){try{({KokoroTTS}=await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/dist/kokoro.web.js'));}catch(_){({KokoroTTS}=await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm'));}}"
        +"let tts=null;self.onmessage=async e=>{const d=e.data;"
        +"try{if(d.type==='load'){await init();tts=await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX',{dtype:'q8',device:'wasm'});self.postMessage({type:'ready'});}"
        +"else if(d.type==='say'){const a=await tts.generate(d.text,{voice:d.voice||'am_michael',speed:d.speed||1.06});"
        +"const audio=a.audio,rate=a.sampling_rate||24000;self.postMessage({type:'audio',id:d.id,audio:audio,rate:rate},[audio.buffer]);}}"
        +"catch(err){self.postMessage({type:'error',id:d.id,message:String(err&&err.message||err)});}};";
      var workerUrl=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
      try { kokoroWorker=new Worker(workerUrl,{type:'module'}); }
      finally { URL.revokeObjectURL(workerUrl); }
      var instance=kokoroWorker;
      function failed(){
        if(instance!==kokoroWorker)return;
        kokoroReady=kokoroLoading=kokoroBusy=false; kokoroWorker=null;signalVoice(false);
        instance.terminate();
        Object.keys(kokoroPending).forEach(function(id){var p=kokoroPending[id]; delete kokoroPending[id];p.reject(new Error('Voice unavailable'));});
        if(kokoroRetries++<2)setTimeout(loadKokoro,15000*kokoroRetries);
      }
      kokoroWorker.onmessage=function(e){
        var d=e.data||{};
        if(d.type==='ready'){
          warmSpeech();
        }
        else if(d.type==='audio'&&kokoroPending[d.id]){var p=kokoroPending[d.id];delete kokoroPending[d.id];p.resolve(wavBlobFromFloat(new Float32Array(d.audio),d.rate));}
        else if(d.type==='error'){if(d.id && kokoroPending[d.id]){var q=kokoroPending[d.id];delete kokoroPending[d.id];q.reject(new Error(d.message));}else if(!d.id)failed();}
      };
      kokoroWorker.onerror=failed;
      kokoroWorker.postMessage({type:'load'});
    }catch(e){kokoroLoading=false;signalVoice(false);}
  }
  setTimeout(loadKokoro, 60);
  var kokoroRetries=0,voiceDeadline=0;
  function withinSpeechBudget(promise,ms){
    return new Promise(function(resolve,reject){
      var timer=setTimeout(function(){reject(Error('Voice timed out'));},Math.max(30,ms));
      promise.then(function(result){clearTimeout(timer);resolve(result);},function(e){clearTimeout(timer);reject(e);});
    });
  }
  function generateVoice(request){
    if(nativeSpeech){
      return API.kokoro(request).then(function(r){
        if(!r || !r.ok || !r.base64)throw Error('Local speech failed');
        var bytes=atob(r.base64),data=new Uint8Array(bytes.length);
        for(var i=0;i<bytes.length;i++)data[i]=bytes.charCodeAt(i);
        return new Blob([data],{type:'audio/wav'});
      }).catch(function(e){
        if(nativeSpeech){
          nativeSpeech=kokoroReady=kokoroTTS=false;skipNative=true;loadKokoro();
        }
        throw e;
      });
    }
    return new Promise(function(resolve,reject){
      kokoroPending[request.id]={resolve:resolve,reject:reject};
      kokoroWorker.postMessage(request);
    });
  }
  function kokoroSpeak(clean,budget){
    var kv='am_michael',ks=1.06; // v2.27 voice locked: Michael, same speed every sentence
    var key=kv+'|'+ks+'|'+clean.toLowerCase();
    if(kokoroCache[key])return Promise.resolve(kokoroCache[key]);
    if(!kokoroReady || (!nativeSpeech && !kokoroWorker))return Promise.reject(Error('Voice loading'));
    if(!kokoroInFlight.has(key)){
      var id=++kokoroSeq;
      kokoroBusy=true;
      var request={type:'say',id:id,text:clean,voice:kv,speed:ks};
      var pending=withinSpeechBudget(generateVoice(request),6800).then(function(blob){
        if(!blob || blob.size<=44)throw Error('Empty audio');
        var keys=Object.keys(kokoroCache);
        if(keys.length>=40)delete kokoroCache[keys[0]];
        kokoroCache[key]=blob;return blob;
      }).finally(function(){
        delete kokoroPending[id];kokoroInFlight.delete(key);
        kokoroBusy=kokoroInFlight.size>0;
      });
      kokoroInFlight.set(key,pending);
    }
    // A short first-audio deadline should not throw away the finished clip.
    return withinSpeechBudget(kokoroInFlight.get(key),budget||2300);
  }
  function speechPart(clean){
    // Split at punctuation when possible. Keep every word in order and
    // never cut the reply short when a long paragraph needs several clips.
    var first=clean.match(/^(.{12,68}?[.!?])(?:\s|$)/);
    if(first && first[1].length<clean.length)return first[1];
    if(clean.length<=100)return clean;
    var pause=clean.slice(0,100).match(/^(.{22,94}[,;:!?])\s/);
    if(pause)return pause[1];
    var split=clean.lastIndexOf(' ',94);
    return clean.slice(0,split>0?split:94);
  }
  function prefetchSpeech(text){
    var part=speechPart(sanitizeForSpeech(text));
    if(part && kokoroReady && !kokoroBusy)kokoroSpeak(part,5800).catch(function(){});
  }
  var speakToken = 0;
  var elevenAudio = null;
  function stopElevenAudio() {
    if (elevenAudio) {
      try { elevenAudio.onended=elevenAudio.onplay=elevenAudio.onerror=null; elevenAudio.pause();
        if (elevenAudio.src && elevenAudio.src.indexOf('blob:')===0) URL.revokeObjectURL(elevenAudio.src);
      } catch (e) {}
      elevenAudio=null;
    }
  }
  // Each engine gets one attempt per clip. Interruptions invalidate the
  // playback token, including any pending warm-up or synthesis.
  var speakWatchdog = null, speakStartedAt = 0;
  function speak(text, done, forceBuiltin, tried) {
    var statusLine=typeof document!=='undefined' && document.getElementById('speechNotice');
    if(statusLine)statusLine.textContent='';
    var finish = function () { if (done) done(); };
    var clean = sanitizeForSpeech(text);
    if (!clean) { finish(); return; }
    // Start playback from a short natural clause and queue the rest without truncating it.
    var tail='';
    if(!tried && !forceBuiltin){
      var part=speechPart(clean);
      if(part.length<clean.length){
        tail=clean.slice(part.length).trim();
        var after=done;clean=part;
        done=function(){speak(tail,after);};
      }
    }
    tried=tried || {until:voiceDeadline||Date.now()+3650,next:tail};
    voiceDeadline=0;
    var remainingMs=function(){return Math.max(0,tried.until-Date.now());};
    speaking = true; speakStartedAt = Date.now();
    var my = ++speakToken;
    stopElevenAudio();
    clearTimeout(speakWatchdog);
    speakWatchdog = setTimeout(function () { // last-resort unstick
      if (my !== speakToken) return;
      ++speakToken;
      speaking = false; busy = false; streamSpeaking = false;
      if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
      stopElevenAudio(); window.jarvisState.set('idle'); speechFinished(); finish();
    }, Math.min(30000, 6000 + clean.length * 90));
    var endOk = function () {
      if (my !== speakToken) return;
      ++speakToken;
      clearTimeout(speakWatchdog); stopElevenAudio();
      speaking = false; if (!busy) window.jarvisState.set('idle');
      speechFinished(); finish();
    };
    var playBlob = function (blob, mime, next, onFail) {
      try {
        var audio = new Audio(blob ? URL.createObjectURL(blob)
          : 'data:' + mime + ';base64,' + next);
        elevenAudio = audio;
        var hasPlayed=false;
        audio.onplay = function () {
          if(my!==speakToken || hasPlayed)return;
          hasPlayed=true;rememberPlayback(clean);
          window.jarvisState.set('talking');
          if(tried.next)prefetchSpeech(tried.next);
          else if(typeof streamQueue!=='undefined' && streamQueue.length)prefetchSpeech(streamQueue[0]);
        };
        audio.onended = endOk;
        var failed=false;
        var fail=function(){if(failed||hasPlayed||my!==speakToken)return;failed=true;stopElevenAudio();if(onFail)onFail();else endOk();};
        audio.onerror = fail;
        var playResult;
        try{playResult=audio.play();}catch(e){fail();return;}
        if(playResult&&playResult.catch)playResult.catch(fail);
        setTimeout(function(){
          if(my===speakToken && !hasPlayed && speaking && audio.currentTime===0)fail();
        },800);
      } catch (e) { if(onFail)onFail();else endOk(); }
    };
    // Piper first: a real relaxed man's voice, local and free, no key.
    // Kokoro is the fast synthetic fallback if Piper cannot speak, then the
    // browser's own male voice as last resort — an answer never hangs.
    function tryPiper(){
      tried.piper=true;
      if(!API || !API.ttsPiper){nextEngine();return;}
      window.jarvisState.set('thinking');
      API.ttsPiper(clean).then(function(r){
        if(my!==speakToken)return;
        if(r && r.ok && r.base64){
          playBlob(null,r.mime||'audio/wav',r.base64,nextEngine);
        }else nextEngine();
      }).catch(function(){if(my===speakToken)nextEngine();});
    }
    function tryKokoro(){
      tried.kokoro=true;
      if(!kokoroReady && !kokoroLoading)loadKokoro();
      if(kokoroReady){
        window.jarvisState.set('thinking');
        kokoroSpeak(clean,6500).then(function(blob){
          if(my===speakToken)playBlob(blob,null,null,nextEngine);
        }).catch(function(){
          if(my===speakToken)nextEngine();
        });
        return;
      }
      if(kokoroLoading && (tried.voiceWaits=(tried.voiceWaits||0)+1)<=6){
        var resume;
        var wait=new Promise(function(resolve){resume=resolve;voiceWaiters.push(resume);});
        withinSpeechBudget(wait,500).then(function(){
          var pos=voiceWaiters.indexOf(resume);if(pos>=0)voiceWaiters.splice(pos,1);
          if(my===speakToken)tryKokoro();
        });
        return;
      }
      nextEngine();
    }
    function tryBuiltin(){
      tried.builtin=true;
      var v=window.speechSynthesis && pickVoice();
      if(!v){endOk();return;}
      window.jarvisState.set('talking');
      var u=new SpeechSynthesisUtterance(clean);
      u.voice=v;u.rate=Math.max(0.5,Math.min(2,voiceCfg.rate||1.06));
      u.pitch=Math.max(0.5,Math.min(2,voiceCfg.pitch||1));u.lang=v.lang||'en-US';
      u.onstart=function(){if(my===speakToken){rememberPlayback(clean);window.jarvisState.set('talking');}};
      u.onend=function(){if(my===speakToken)endOk();};
      u.onerror=function(){if(my===speakToken)endOk();};
      try{window.speechSynthesis.cancel();window.speechSynthesis.speak(u);}catch(e){endOk();}
    }
    function nextEngine(){
      if(my!==speakToken)return;
      if(!tried.piper){tryPiper();return;}
      if(!tried.kokoro){tryKokoro();return;}
      if(!tried.builtin){tryBuiltin();return;}
      endOk();
    }
    if(forceBuiltin){tryBuiltin();return;}
    nextEngine();
  }
  // ---------------------------------------------------- on-screen text -
  var actionTimer = null;
  function showAction(text) { actionEl.textContent=''; actionEl.classList.remove('show'); } // v2.12 no writing

  function fmtTime(d) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  function fmtDate(d) {
    return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  // ------------------------------------------------------ info cards ---
  // White cards: when Jarvis answers, the emblem fades out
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
    cardsEl.classList.add('show'); // v2.7 small top text, circle stays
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
    cardsEl.classList.remove('show'); if (!rise.on) emblemTarget = 1;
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
  function showReply(text, title) { /* v2.12: no reply writing. Voice + circle only.
    Workspace popups (time/weather/news/picture) use showCards directly. */ }
  function showClock() {
    showInfo({ title: 'Time', clock: true, holdMs: 30000 });
  }

  // ------------------------------------------------------- mini mode ---
  // While Jarvis works the PC, the emblem shrinks to a small docked
  // emblem (bottom-right) and the window goes transparent + click-through
  // so the app he opened fills the screen. Exits when the reply is spoken.
  function setMini(on, interactive) {
    if (on && typeof closeSettings === 'function') closeSettings();
    if (miniMode === on && !interactive) { if (API && API.setMini) API.setMini(on); return; }
    miniMode = on;
    document.body.classList.toggle('mini', on);
    if (on) { hideInfo(); emblemTarget = 1; }
    // interactive=true: logo bottom-right but panels clickable (not click-through)
    if (API && API.setMini) API.setMini(on && !interactive);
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
        speak('I could not get the weather' + addr() + '. The weather service did not answer.');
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
    var base = { width: 1280, height: 720 };
    var withId = selectedCameraId
      ? { width: 1280, height: 720, deviceId: { exact: selectedCameraId } }
      : base;
    return navigator.mediaDevices.getUserMedia({ video: withId, audio: false })
      .catch(function () {
        // Chosen camera unplugged/gone: fall back to the default one.
        if (!selectedCameraId) throw new Error('no camera');
        return navigator.mediaDevices.getUserMedia({ video: base, audio: false });
      })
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
      speak('The camera permission is off' + addr() + '. You can turn it on in Settings.');
      return;
    }
    scanQuestion = question || 'What is this object/device? What can it connect to? Answer briefly.';
    scanUserText = userText || '';
    showAction('Opening the camera…');
    startCamera().then(function (ok) {
      if (!ok) {
        showReply('Camera could not be opened.', 'Camera');
        speak('I could not open the camera' + addr() + '.');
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
          if(res && res.unavailable){speak(res.message);return;}
          var text = (res && res.text) || 'I could not make anything out.';
          speak(text);
        })
        .catch(function (err) {
          showCards([{ head: 'SCAN', text: 'Scanning failed. Check the internet and try again.' }]);
          speak('Something went wrong with the scan' + addr() + '.');
        });
    }, 350);
  }

  // The AI tool path ("what do you see") uses the same camera mode.
  function lookWithCamera(question, userText) {
    enterCameraMode(question, userText);
  }

  document.getElementById('btnCamScan').addEventListener('click', function () { scanCamera(); });
  document.getElementById('btnCamClose').addEventListener('click', function () { exitCameraMode(); });

  // --------------------------------------------------------- wizard ----
  // First run (v2.3): two questions — what Jarvis calls the user, and
  // what the user calls Jarvis. Preset buttons or type your own; the
  // answers save to userData and the assistant name becomes the center
  // wordmark. Existing installs get this once on first v2.3 launch.
  var wizardEl = document.getElementById('wizard');
  var wizardHead = document.getElementById('wizardHead');
  var wizardQ = document.getElementById('wizardQ');
  var wizardChoices = document.getElementById('wizardChoices');
  var wizardCustom = document.getElementById('wizardCustom');
  var wizardNext = document.getElementById('wizardNext');
  var WIZ_STEPS = [
    { key: 'userTitle', head: 'Welcome', q: 'What should I call you?', presets: ['Sir', 'Boss', 'Bro'], def: 'Sir' },
    { key: 'assistantName', head: 'One more thing', q: 'And what should you call me?', presets: ['Jarvis', 'Ultron', 'Robot'], def: 'Jarvis' }
  ];
  var wizStep = 0, wizSel = '', wizAnswers = { userTitle: 'Sir', assistantName: 'Jarvis' };
  function renderWizStep() {
    var st = WIZ_STEPS[wizStep];
    wizardHead.textContent = st.head;
    wizardQ.textContent = st.q;
    wizardCustom.value = '';
    wizSel = st.def;
    wizardChoices.innerHTML = '';
    st.presets.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = p;
      if (p === wizSel) b.classList.add('sel');
      b.addEventListener('click', function () {
        wizSel = p;
        wizardCustom.value = '';
        wizardChoices.querySelectorAll('button').forEach(function (x) {
          x.classList.toggle('sel', x.textContent === p);
        });
      });
      wizardChoices.appendChild(b);
    });
    wizardNext.textContent = wizStep === WIZ_STEPS.length - 1 ? 'Finish setup' : 'Continue';
    wizardCustom.focus();
  }
  function showWizard() {
    wizStep = 0;
    wizAnswers = { userTitle: 'Sir', assistantName: 'Jarvis' };
    renderWizStep();
    wizardEl.classList.add('show');
  }
  function hideWizard() { wizardEl.classList.remove('show'); }
  function wizardAdvance() {
    var st = WIZ_STEPS[wizStep];
    var val = wizardCustom.value.trim() || wizSel || st.def;
    wizAnswers[st.key] = val.slice(0, 40);
    if (wizStep < WIZ_STEPS.length - 1) {
      wizStep++;
      renderWizStep();
      return;
    }
    hideWizard();
    var done = function () {
      showCards([{
        head: 'SETUP COMPLETE',
        text: 'Everything is ready on your laptop.\n\n' +
          (wizAnswers.assistantName || 'Jarvis') + ' is set up and ready to go — ' +
          'Just talk or type. I will handle simple commands right here.'
      }], { holdMs: 12000 });
      speak('Setup is complete' + addr() + '. Everything is ready on your laptop. I am ' +
        (wizAnswers.assistantName || 'Jarvis') + ', ready when you are.');
    };
    if (API && API.saveSetup) {
      API.saveSetup(wizAnswers).then(function (s) { if (s) applyState(s); done(); })
        .catch(function () { done(); });
    } else {
      userTitle = wizAnswers.userTitle;
      assistantName = wizAnswers.assistantName;
      done();
    }
  }
  wizardNext.addEventListener('click', wizardAdvance);
  wizardCustom.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') wizardAdvance();
    e.stopPropagation();
  });

  // -------------------------------------------------------- confirm ----
  // Destructive actions (delete/format/wipe commands, file overwrites,
  // overwrites) pause here: Jarvis asks, the user taps Yes or No.
  var confirmOverlay = document.getElementById('confirmOverlay');
  var confirmText = document.getElementById('confirmText');
  var confirmId = null;
  function onConfirmRequest(req) {
    if (!req) return;
    confirmId = req.id;
    confirmText.textContent = req.text || '';
    confirmOverlay.classList.add('show');
    showAction('Jarvis is asking first…');
  }
  function answerConfirm(yes) {
    confirmOverlay.classList.remove('show');
    if (API && API.confirmAnswer && confirmId != null) API.confirmAnswer(confirmId, yes);
    confirmId = null;
  }
  document.getElementById('btnConfirmYes').addEventListener('click', function () { answerConfirm(true); });
  document.getElementById('btnConfirmNo').addEventListener('click', function () { answerConfirm(false); });

  // --------------------------------------------------- device alerts ---
  function onDeviceAlert(dev) {
    if (!dev) return;
    showCards([{
      head: 'NEW DEVICE // WI-FI',
      text: 'A new device just joined your Wi-Fi.\n\nIP: ' + dev.ip + '\nMAC: ' + dev.mac +
        '\n\nIf that is not you or your family, open the router page in Settings and check.'
    }], { holdMs: 20000 });
    if (speakAlerts) speak('A new device just joined your Wi-Fi' + addr() + '.');
  }

  // ------------------------------------------------------ 3D viewer ----
  // Bundled Three.js (three.min.js, fully offline). Models load from real
  // STL/OBJ files on the PC — parsed here in the renderer. Styles:
  // blueprint (glowing blue wireframe hologram, like his reference
  // pictures), color (solid real color), transparent, cubes.
  var viewerEl = document.getElementById('viewer3d');
  var viewerName = document.getElementById('viewerName');
  var viewerMsg = document.getElementById('viewerMsg');
  var V3 = null;
  function base64ToBuffer(b64) {
    var bin = atob(String(b64 || ''));
    var buf = new ArrayBuffer(bin.length);
    var u8 = new Uint8Array(buf);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return buf;
  }
  function parseSTL(buffer) {
    var dv = new DataView(buffer);
    var isBinary = false, count = 0;
    if (buffer.byteLength >= 84) {
      count = dv.getUint32(80, true);
      if (84 + count * 50 === buffer.byteLength) isBinary = true;
    }
    var pos = [];
    if (isBinary) {
      for (var i = 0; i < count; i++) {
        var off = 84 + i * 50 + 12;
        for (var v = 0; v < 3; v++) {
          pos.push(dv.getFloat32(off + v * 12, true),
                   dv.getFloat32(off + v * 12 + 4, true),
                   dv.getFloat32(off + v * 12 + 8, true));
        }
      }
    } else {
      var text = new TextDecoder('utf-8').decode(buffer);
      var re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g, m;
      while ((m = re.exec(text))) pos.push(parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]));
    }
    return new Float32Array(pos);
  }
  function parseOBJ(text) {
    var verts = [], pos = [];
    var lines = String(text).split(/\r?\n/);
    function pushIdx(tok) {
      var idx = parseInt(tok.split('/')[0], 10);
      if (isNaN(idx)) return;
      if (idx < 0) idx = verts.length / 3 + idx + 1;
      var v = verts.slice((idx - 1) * 3, (idx - 1) * 3 + 3);
      if (v.length === 3) pos.push(v[0], v[1], v[2]);
    }
    lines.forEach(function (line) {
      var parts = line.trim().split(/\s+/);
      if (parts[0] === 'v' && parts.length >= 4) {
        verts.push(parseFloat(parts[1]), parseFloat(parts[2]), parseFloat(parts[3]));
      } else if (parts[0] === 'f' && parts.length >= 4) {
        for (var i = 2; i < parts.length - 1; i++) {
          pushIdx(parts[1]); pushIdx(parts[i]); pushIdx(parts[i + 1]);
        }
      }
    });
    return new Float32Array(pos);
  }
  function initViewer() {
    if (typeof THREE === 'undefined') return false;
    var renderer3 = new THREE.WebGLRenderer({ antialias: true });
    renderer3.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer3.setClearColor(0x000000, 1);
    viewerEl.insertBefore(renderer3.domElement, viewerEl.firstChild);
    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(42, 1, 0.1, 5000);
    camera.position.set(0, 12, 128);
    camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    var key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(60, 90, 70);
    scene.add(key);
    var rim = new THREE.DirectionalLight(0x88aaff, 0.4);
    rim.position.set(-70, -30, -60);
    scene.add(rim);
    var group = new THREE.Group();
    scene.add(group);
    V3 = {
      renderer: renderer3, scene: scene, camera: camera, group: group,
      geo: null, style: 'blueprint', path: '', name: '',
      dragging: false, px: 0, py: 0, raf: 0
    };
    var el = renderer3.domElement;
    el.addEventListener('pointerdown', function (e) {
      V3.dragging = true; V3.px = e.clientX; V3.py = e.clientY;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', function (e) {
      if (!V3.dragging) return;
      V3.group.rotation.y += (e.clientX - V3.px) * 0.01;
      V3.group.rotation.x += (e.clientY - V3.py) * 0.01;
      V3.px = e.clientX; V3.py = e.clientY;
    });
    el.addEventListener('pointerup', function () { V3.dragging = false; });
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      V3.camera.position.z = Math.max(35, Math.min(420, V3.camera.position.z + e.deltaY * 0.12));
    }, { passive: false });
    resizeViewer();
    return true;
  }
  function resizeViewer() {
    if (!V3) return;
    var w = window.innerWidth, h = window.innerHeight;
    V3.renderer.setSize(w, h);
    V3.camera.aspect = w / h;
    V3.camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resizeViewer);
  function viewerLoop() {
    if (!viewerEl.classList.contains('show')) { V3.raf = 0; return; }
    if (!V3.dragging) V3.group.rotation.y += 0.005;
    V3.renderer.render(V3.scene, V3.camera);
    V3.raf = requestAnimationFrame(viewerLoop);
  }
  function setViewerStyle(style) {
    if (!V3 || !V3.geo) return; // built-in samples keep their colors
    V3.style = style;
    while (V3.group.children.length) V3.group.remove(V3.group.children[0]);
    var geo = V3.geo;
    var accent = new THREE.Color('rgb(' + ROSE + ')');
    if (style === 'color') {
      V3.group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0xd9dade, metalness: 0.2, roughness: 0.42
      })));
    } else if (style === 'transparent') {
      V3.group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0x9fc8e8, metalness: 0.1, roughness: 0.15, transparent: true, opacity: 0.35
      })));
      V3.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        wireframe: true, color: 0x4dc3ff, transparent: true, opacity: 0.25
      })));
    } else if (style === 'cubes') {
      V3.group.add(new THREE.LineSegments(
        new THREE.WireframeGeometry(geo),
        new THREE.LineBasicMaterial({ color: accent })));
      V3.group.add(new THREE.Points(geo, new THREE.PointsMaterial({
        color: accent, size: 2.4, sizeAttenuation: false
      })));
    } else { // blueprint — the default hologram look
      V3.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0x0b3d66, transparent: true, opacity: 0.35, depthWrite: false
      })));
      V3.group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        wireframe: true, color: 0x4dc3ff, transparent: true, opacity: 0.9
      })));
    }
    document.querySelectorAll('#viewerBar [data-vstyle]').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-vstyle') === style);
    });
  }
  function loadViewerModel(name, buffer, filePath) {
    if (!V3 && !initViewer()) {
      showReply('The 3D viewer could not start on this PC.', '3D Viewer');
      return false;
    }
    var positions;
    try {
      if (/\.obj$/i.test(name)) {
        positions = parseOBJ(new TextDecoder('utf-8').decode(buffer));
      } else if (/\.glb$/i.test(name)) {
        positions = parseGLB(buffer);
      } else if (/\.gltf$/i.test(name)) {
        var gj = JSON.parse(new TextDecoder('utf-8').decode(buffer));
        var uri = gj.buffers && gj.buffers[0] && gj.buffers[0].uri;
        if (!uri || uri.indexOf('data:') !== 0) {
          viewerMsg.textContent = 'That .gltf keeps its model data in a separate file. Use the .glb version instead — one file, everything inside.';
          return false;
        }
        positions = parseGLTF(gj, base64ToBuffer(uri.split(',')[1] || ''));
      } else {
        positions = parseSTL(buffer);
      }
    } catch (e) {
      positions = null;
    }
    if (!positions || positions.length < 9) {
      viewerMsg.textContent = 'That file did not contain a readable 3D model (STL, OBJ, GLB and embedded GLTF work).';
      return false;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    var sphere = geo.boundingSphere;
    geo.translate(-sphere.center.x, -sphere.center.y, -sphere.center.z);
    var scale = 30 / (sphere.radius || 1);
    geo.scale(scale, scale, scale);
    if (V3.geo) V3.geo.dispose();
    V3.geo = geo; V3.sample = '';
    V3.path = filePath || '';
    V3.name = name || 'model';
    V3.group.rotation.set(-0.35, 0.6, 0);
    viewerName.textContent = V3.name;
    viewerMsg.textContent = 'Drag to spin it 360°. Scroll to zoom.';
    setViewerStyle(V3.style || 'blueprint');
    return true;
  }
  function openViewer() {
    if (miniMode) setMini(false);
    hideInfo();
    closeSettings();
    viewerEl.classList.add('show');
    if (!V3) initViewer();
    resizeViewer();
    if (V3 && !V3.raf) V3.raf = requestAnimationFrame(viewerLoop);
    if (!V3 || !V3.geo) {
      viewerName.textContent = 'No model loaded yet';
      viewerMsg.textContent = 'Tap 3D Car / Robot / Heart / House, "Open model…" for an STL, OBJ or GLB file, or drop a model file here.';
    }
  }
  function closeViewer() {
    viewerEl.classList.remove('show');
    viewerMsg.textContent = '';
  }
  function openViewerWithPath(p) {
    if (!API || !API.readModel) return;
    API.readModel(p).then(function (res) {
      if (!res || res.error) {
        showReply((res && res.error) || 'That model file could not be opened.', '3D Viewer');
        return;
      }
      openViewer();
      if (loadViewerModel(res.name, base64ToBuffer(res.base64), res.path)) {
        speak('Here is ' + res.name + '. It starts as a blueprint — say "turn it to real color" when you want it solid.');
      }
    }).catch(function () {
      showReply('That model file could not be opened.', '3D Viewer');
    });
  }
  document.querySelectorAll('#viewerBar [data-vstyle]').forEach(function (b) {
    b.addEventListener('click', function () { setViewerStyle(b.getAttribute('data-vstyle')); });
  });
  document.getElementById('btnViewerClose').addEventListener('click', closeViewer);
  document.getElementById('btnViewerOpen').addEventListener('click', function () {
    if (!API || !API.pickModel) return;
    API.pickModel().then(function (res) {
      if (!res) return;
      if (res.error) { viewerMsg.textContent = res.error; return; }
      loadViewerModel(res.name, base64ToBuffer(res.base64), res.path);
    }).catch(function () { /* dialog closed */ });
  });
  document.getElementById('btnViewerFind').addEventListener('click', function () {
    viewerMsg.textContent = 'Opening Printables — pick a model, download its STL, then "Open model…".';
    if (API && API.openTarget) API.openTarget('https://www.printables.com/search/models');
  });
  document.getElementById('btnViewerPrint').addEventListener('click', function () {
    if (!V3 || !V3.path) {
      viewerMsg.textContent = 'Load a model from a file first — then I can send it to your slicer.';
      return;
    }
    viewerMsg.textContent = 'Sending to your slicer…';
    if (!API || !API.sendToSlicer) return;
    API.sendToSlicer(V3.path).then(function (res) {
      viewerMsg.textContent = (res && res.message) || 'Done.';
      if (res) speak(res.message);
    }).catch(function () { viewerMsg.textContent = 'The slicer would not open.'; });
  });

  // ---- v2.5: GLB/glTF parsing, built-in samples, drag & drop ----
  function parseGLTF(json, bin) {
    var pos = [];
    function accessorData(idx) {
      var acc = json.accessors[idx];
      var view = json.bufferViews[acc.bufferView];
      var start = (view.byteOffset || 0) + (acc.byteOffset || 0);
      var comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type] || 1;
      var types = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array };
      var Arr = types[acc.componentType];
      if (!Arr) return null;
      var stride = view.byteStride || comps * Arr.BYTES_PER_ELEMENT;
      if (stride === comps * Arr.BYTES_PER_ELEMENT) return new Arr(bin, start, acc.count * comps);
      var out = new Arr(acc.count * comps), dv = new DataView(bin);
      var getter = { 5126: 'getFloat32', 5123: 'getUint16', 5125: 'getUint32', 5121: 'getUint8' }[acc.componentType];
      for (var i = 0; i < acc.count * comps; i++) {
        out[i] = dv[getter](start + Math.floor(i / comps) * stride + (i % comps) * Arr.BYTES_PER_ELEMENT, true);
      }
      return out;
    }
    (json.meshes || []).forEach(function (mesh) {
      (mesh.primitives || []).forEach(function (prim) {
        if (!prim.attributes || prim.attributes.POSITION == null) return;
        var verts = accessorData(prim.attributes.POSITION);
        if (!verts) return;
        if (prim.indices != null) {
          var idx = accessorData(prim.indices);
          for (var i = 0; i < idx.length; i++) {
            var v = idx[i] * 3;
            pos.push(verts[v], verts[v + 1], verts[v + 2]);
          }
        } else {
          for (var j = 0; j < verts.length; j++) pos.push(verts[j]);
        }
      });
    });
    return new Float32Array(pos);
  }
  function parseGLB(buffer) {
    var dv = new DataView(buffer);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('not GLB');
    var off = 12, json = null, bin = null;
    while (off + 8 <= buffer.byteLength) {
      var len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      var chunk = buffer.slice(off + 8, off + 8 + len);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder('utf-8').decode(chunk));
      else if (type === 0x004E4942) bin = chunk;
      off += 8 + len;
    }
    if (!json || !bin) throw new Error('GLB missing parts');
    return parseGLTF(json, bin);
  }
  function sampleMesh(geo, color, x, y, z) {
    var m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: color, metalness: 0.35, roughness: 0.35 }));
    m.position.set(x || 0, y || 0, z || 0);
    return m;
  }
  function showSampleModel(name) {
    if (!V3 && !initViewer()) return false;
    openViewer();
    while (V3.group.children.length) V3.group.remove(V3.group.children[0]);
    V3.geo = null; V3.path = ''; V3.sample = name;
    var g = V3.group;
    if (name === 'car') {
      // Procedural sports car: low body, cabin, spoiler, wheels, lights.
      g.add(sampleMesh(new THREE.BoxGeometry(58, 9, 26), 0xc8102e, 0, 0, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(30, 8, 23), 0x14161c, -3, 8, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(58, 2.2, 6), 0xffffff, 0, 5.2, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(10, 2, 27), 0x14161c, -27, 11, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(2, 7, 2), 0x14161c, -25, 6, -9));
      g.add(sampleMesh(new THREE.BoxGeometry(2, 7, 2), 0x14161c, -25, 6, 9));
      [[-19, -13.5], [19, -13.5], [-19, 13.5], [19, 13.5]].forEach(function (w) {
        var wheel = new THREE.CylinderGeometry(7.5, 7.5, 5, 24);
        wheel.rotateX(Math.PI / 2);
        g.add(sampleMesh(wheel, 0x0a0a0c, w[0], -6, w[1]));
        var hub = new THREE.CylinderGeometry(3.4, 3.4, 5.4, 16);
        hub.rotateX(Math.PI / 2);
        g.add(sampleMesh(hub, 0xd9dade, w[0], -6, w[1]));
      });
      [-8, 8].forEach(function (z) {
        g.add(sampleMesh(new THREE.SphereGeometry(2.4, 14, 10), 0xfff2b0, 29, 1.5, z));
        g.add(sampleMesh(new THREE.BoxGeometry(1.4, 2, 6), 0xff2d55, -29.4, 1.5, z));
      });
      viewerName.textContent = 'Sports car (built-in)';
    } else if (name === 'heart') {
      var shape = new THREE.Shape();
      shape.moveTo(0, -20);
      shape.bezierCurveTo(-32, 2, -22, 27, 0, 15);
      shape.bezierCurveTo(22, 27, 32, 2, 0, -20);
      var heart = new THREE.ExtrudeGeometry(shape,
        { depth: 11, bevelEnabled: true, bevelSize: 2.4, bevelThickness: 2.4 });
      heart.translate(0, 0, -5.5);
      g.add(sampleMesh(heart, 0xff2d55, 0, 0, 0));
      viewerName.textContent = 'Heart (built-in)';
    } else if (name === 'house') {
      g.add(sampleMesh(new THREE.BoxGeometry(40, 26, 34), 0xe8e2d4, 0, -4, 0));
      var roof = new THREE.ConeGeometry(34, 18, 4);
      roof.rotateY(Math.PI / 4);
      g.add(sampleMesh(roof, 0x8a3324, 0, 18, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(9, 16, 1.6), 0x5a3a22, 0, -9, 17.4));
      [-12, 12].forEach(function (x) {
        g.add(sampleMesh(new THREE.BoxGeometry(8, 8, 1.4), 0x9fd4ff, x, 0, 17.4));
      });
      g.add(sampleMesh(new THREE.BoxGeometry(6, 14, 6), 0x9a9a9a, 13, 20, -6));
      viewerName.textContent = 'House (built-in)';
    } else {
      g.add(sampleMesh(new THREE.BoxGeometry(26, 30, 16), 0xb9c2cc, 0, 0, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(21, 17, 16), 0xd9dade, 0, 25, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(15, 5, 1.4), 0x10131a, 0, 27, 8.2));
      [-4.5, 4.5].forEach(function (x) {
        g.add(sampleMesh(new THREE.SphereGeometry(1.9, 12, 10), 0xff2d55, x, 27, 9));
      });
      g.add(sampleMesh(new THREE.CylinderGeometry(1.1, 1.1, 11, 8), 0x8a929c, 0, 38, 0));
      g.add(sampleMesh(new THREE.SphereGeometry(3.8, 16, 12), 0xff2d55, 0, 45, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(7, 27, 7), 0x9aa4ae, -18, -1, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(7, 27, 7), 0x9aa4ae, 18, -1, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(8, 20, 8), 0x8a929c, -7, -25, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(8, 20, 8), 0x8a929c, 7, -25, 0));
      g.add(sampleMesh(new THREE.BoxGeometry(13, 9, 1.4), 0xff2d55, 0, 3, 8.2));
      viewerName.textContent = 'Robot (built-in)';
    }
    V3.group.rotation.set(-0.28, 0.65, 0);
    V3.name = viewerName.textContent;
    viewerMsg.textContent = 'Drag to spin it 360°. Scroll to zoom. Drop an STL, OBJ or GLB file to see your own model.';
    if (!V3.raf) V3.raf = requestAnimationFrame(viewerLoop);
    return true;
  }
  document.querySelectorAll('#viewerBar [data-sample]').forEach(function (b) {
    b.addEventListener('click', function () { showSampleModel(b.getAttribute('data-sample')); });
  });
  // Drag & drop a model file anywhere on the main screen.
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) {
    e.preventDefault();
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file || !/\.(stl|obj|glb|gltf)$/i.test(file.name)) return;
    file.arrayBuffer().then(function (buf) {
      openViewer();
      loadViewerModel(file.name, buf, '');
    });
  });

  // ---- v2.5: video clips (screen record + slideshow video) ----
  var clipRecorder = null, clipChunks = [], clipStream = null;
  function bufferToBase64(buf) {
    var bytes = new Uint8Array(buf), bin = '', step = 32768;
    for (var i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }
  function saveRecordedClip(kind) {
    var type = (clipRecorder && clipRecorder.mimeType) || 'video/webm';
    var blob = new Blob(clipChunks, { type: type });
    clipChunks = [];
    if (clipStream) { clipStream.getTracks().forEach(function (t) { t.stop(); }); clipStream = null; }
    blob.arrayBuffer().then(function (buf) {
      if (!API || !API.saveClip) return;
      return API.saveClip({
        kind: kind, ext: /mp4/.test(type) ? 'mp4' : 'webm',
        base64: bufferToBase64(buf)
      });
    }).then(function (res) {
      var m = (res && res.message) || 'Clip saved.';
      var el = document.getElementById('clipResult');
      if (el) { el.textContent = m; el.className = 'miniResult ok'; }
      showReply(m + ' Honest limit: it is a simple screen recording (WebM plays in Chrome/VLC; OBS makes MP4 for streaming).', 'Video clip');
      speak(m);
    }).catch(function () { speak('The clip could not be saved.'); });
  }
  function recordScreenClip(seconds) {
    if (clipRecorder && clipRecorder.state === 'recording') {
      speak('Already recording. Say stop recording to finish it.');
      return;
    }
    if (!API || !API.desktopSource || typeof MediaRecorder === 'undefined') {
      speak('Screen recording is not available in this preview.');
      return;
    }
    API.desktopSource().then(function (src) {
      if (!src || !src.ok) throw new Error('no screen');
      return navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { mandatory: {
          chromeMediaSource: 'desktop', chromeMediaSourceId: src.id,
          maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 } }
      });
    }).then(function (stream) {
      clipStream = stream; clipChunks = [];
      var mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm';
      clipRecorder = new MediaRecorder(stream, { mimeType: mime });
      clipRecorder.ondataavailable = function (e) { if (e.data && e.data.size) clipChunks.push(e.data); };
      clipRecorder.onstop = function () { saveRecordedClip('clip'); };
      clipRecorder.start(500);
      showAction('Recording screen clip…');
      speak('Recording your screen for ' + seconds + ' seconds.');
      setTimeout(function () {
        if (clipRecorder && clipRecorder.state === 'recording') clipRecorder.stop();
      }, seconds * 1000);
    }).catch(function () {
      speak('I could not record the screen. Windows may have blocked it — OBS can record instead, say open OBS.');
    });
  }
  function makeSlideshowVideo(topic) {
    if (typeof MediaRecorder === 'undefined') { speak('Video making is not available in this preview.'); return; }
    var title = String(topic || 'My video').trim() || 'My video';
    var slides = [
      title,
      'Made with Jarvis',
      'Say "make a video about" anything\nand Jarvis makes a new one.',
      'The end — thanks for watching!'
    ];
    var canvas = document.createElement('canvas');
    canvas.width = 1280; canvas.height = 720;
    var ctx = canvas.getContext('2d');
    var stream = canvas.captureStream(30);
    clipStream = stream; clipChunks = [];
    var mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm';
    clipRecorder = new MediaRecorder(stream, { mimeType: mime });
    clipRecorder.ondataavailable = function (e) { if (e.data && e.data.size) clipChunks.push(e.data); };
    clipRecorder.onstop = function () { saveRecordedClip('slideshow'); };
    clipRecorder.start(400);
    speak('Making your video about ' + title + '.');
    showAction('Making video…');
    var start = Date.now(), perSlide = 2200;
    (function draw() {
      var elapsed = Date.now() - start;
      var idx = Math.min(slides.length - 1, Math.floor(elapsed / perSlide));
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1280, 720);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      for (var x = 0; x < 1280; x += 64) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 720); ctx.stroke(); }
      for (var y = 0; y < 720; y += 64) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(1280, y); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(640, 300, 105, 0, Math.PI * 2);
      ctx.strokeStyle = '#ff2d55'; ctx.lineWidth = 6;
      ctx.shadowColor = '#ff2d55'; ctx.shadowBlur = 34; ctx.stroke(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#ff5c8a';
      ctx.font = 'italic 54px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(assistantName || 'Jarvis', 640, 318);
      ctx.fillStyle = '#fff';
      ctx.font = '600 46px Segoe UI, sans-serif';
      var lines = slides[idx].split('\n');
      lines.forEach(function (line, i) {
        // simple word wrap for the title slide
        if (line.length > 34) {
          var words = line.split(' '), rows = [], row = '';
          words.forEach(function (w) {
            if ((row + ' ' + w).trim().length > 34) { rows.push(row.trim()); row = w; }
            else row += ' ' + w;
          });
          if (row.trim()) rows.push(row.trim());
          rows.forEach(function (r, j) { ctx.fillText(r, 640, 520 + j * 56); });
        } else ctx.fillText(line, 640, 540 + i * 56);
      });
      if (elapsed < perSlide * slides.length) requestAnimationFrame(draw);
      else if (clipRecorder && clipRecorder.state === 'recording') clipRecorder.stop();
    })();
  }


  // ----------------------------------------------------------- chat ----
  // Local answers that never need an AI key. Returns { say, panel? }.
  function offlineReply(text) {
    var t = text.toLowerCase();
    var now = new Date();
    if (/\b(what time|the time|time is it|current time)\b/.test(t)) {
      return {
        say: 'It is ' + fmtTime(now) + addr() + '.',
        panel: { title: 'Time', clock: true, holdMs: 30000 }
      };
    }
    if (/\b(what day|what date|the date|today's date|what is today)\b/.test(t)) {
      return {
        say: 'Today is ' + fmtDate(now) + addr() + '.',
        panel: { title: 'Date', clock: true, holdMs: 30000 }
      };
    }
    if (/\b(open settings|settings page|show settings)\b/.test(t)) {
      openSettings();
      return { say: 'Settings are open' + addr() + '.' };
    }
    return null;
  }

  // ---- v2.5.1 helpers: screen vision, games, shirt, quest ----
  function seeMyScreen(question) {
    if (!API || !API.seeScreen) { speak('Screen vision is not available in this preview.'); return; }
    dockForExternal();
    showAction('Looking at your screen…');
    window.jarvisState.set('thinking');
    var turn=askSeq;
    API.seeScreen(question || '').then(function (res) {
      if(turn!==askSeq)return;
      window.jarvisState.set('idle');
      var m = (res && (res.text || res.message)) || 'I could not make out the screen.';
      speak(m);
      var r = document.getElementById('screenResult');
      if (r) { r.textContent = m; r.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
    }).catch(function () {
      window.jarvisState.set('idle');
      speak('Screen reading is unavailable. Try opening a local vision model.');
    });
  }
  // ---- v2.6: Skills catalog + engine, Blender 3D Maker ----
  // Every skill below maps to a REAL command/feature in this app.
  // Honest count is computed and shown; more skills every update.
  function sk(group, name, does, example, keys) {
    return { group: group, name: name, does: does, example: example, keys: keys || name.toLowerCase() };
  }
  var SKILLS = [
    // 3D Maker
    sk('3D Maker', 'Make detailed 3D car', 'Blender builds a detailed sports car — form, paint, reflection, spokes, lights', 'make a detailed 3D car in Blender', '3d car blender make build model'),
    sk('3D Maker', 'Make detailed 3D robot', 'Blender builds a robot with glowing eyes, joints and chest core', 'make a detailed 3D robot in Blender', '3d robot blender make build'),
    sk('3D Maker', 'Make detailed 3D house', 'Blender builds a house — roof, warm windows, porch, trees, fence', 'make a detailed 3D house in Blender', '3d house blender make build'),
    sk('3D Maker', 'Make detailed 3D rocket', 'Blender builds a rocket — fins, window, rivets, flame, stars', 'make a detailed 3D rocket in Blender', '3d rocket blender make build'),
    sk('3D Maker', 'Make detailed 3D chair', 'Blender builds an armchair — cushions, buttons, wooden legs', 'make a detailed 3D chair in Blender', '3d chair blender make build'),
    sk('3D Maker', 'Make detailed 3D table', 'Blender builds a table with mug, books, plant and lamp', 'make a detailed 3D table in Blender', '3d table blender make build'),
    sk('3D Maker', 'Check Blender', 'Finds Blender on this PC (Program Files, Steam, PATH)', 'Settings → 3D Maker → Check Blender', 'blender check installed find'),
    sk('3D Maker', 'Open Blender', 'Opens the Blender app', 'open Blender', 'blender open launch'),
    sk('3D Maker', 'Install Blender free', 'Installs Blender free with winget — asks Yes/No first', 'Settings → 3D Maker → Install Blender (free)', 'blender install download free'),
    sk('3D Maker', 'Show 3D car', 'Built-in detailed sports car, drag to spin', 'show me a 3D car', '3d car show sample'),
    sk('3D Maker', 'Show 3D robot', 'Built-in robot with glowing eyes', 'show me a 3D robot', '3d robot show sample'),
    sk('3D Maker', 'Show 3D heart', 'Built-in glossy heart', 'show me a 3D heart', '3d heart show'),
    sk('3D Maker', 'Show 3D house', 'Built-in house model', 'show me a 3D house', '3d house show'),
    sk('3D Maker', '3D on second screen', 'Puts the model on the second monitor', 'open 3D car on the second screen', 'second screen monitor 3d small'),
    sk('3D Maker', '3D on big screen', 'Puts the model on the main monitor', 'open 3D car on the big screen', 'big main screen 3d'),
    sk('3D Maker', 'Open model file', 'Opens STL, OBJ or GLB files in the viewer', 'open the 3D viewer', 'stl obj glb file viewer open model'),
    sk('3D Maker', 'Find 3D models', 'Searches Printables for real printable models', 'find a 3D model of a phone case', 'find search printables download model'),
    sk('3D Maker', 'Send to slicer', 'Sends the model to Bambu Studio / Cura / PrusaSlicer', '3D viewer → Send to slicer', 'slicer print bambu cura prusa'),
    sk('3D Maker', 'Viewer real color', 'Switches hologram to solid color', 'turn it to real color', 'color solid viewer'),
    sk('3D Maker', 'Viewer blueprint', 'Blue hologram look', 'blueprint', 'blueprint hologram wireframe'),
    sk('3D Maker', 'Viewer transparent', 'See-through model', 'transparent', 'transparent see through'),
    // Voice
    sk('Voice', '12 male voices', 'Michael is the default. Say a name to change it.', 'use the Michael voice', 'voice man name'),
    sk('Voice', 'Speaking speed', 'Set the pace by voice', 'speak a little faster', 'speed slower'),
    sk('Voice', 'Microphone', 'Check your headset and the input level', 'Settings → Test microphone', 'auto listen mic'),
    sk('Voice', 'Camera', 'Choose a camera', 'Settings → Devices → Displays & camera', 'webcam'),
    // Brain
    sk('Brain','On-device vision','Read the screen with a local vision model','Set up local vision','screen free local'),
    sk('Brain','Built-in brain','One free brain for everybody, no key','Just talk','brain free built in'),
    sk('Brain', 'Delete local brain', 'Frees the space again', 'Settings → Local Brain → Delete', 'delete brain space remove model'),
    sk('Brain','Built-in brain','One free brain for everybody, no key','Just talk','brain free built in'),
    sk('Brain', 'View memory', 'See everything Jarvis remembers', 'Settings → Memory → View memory', 'memory view remember facts'),
    sk('Brain','Built-in brain','One free brain for everybody, no key','Just talk','brain free built in'),
    sk('Brain','Learn when asked','Save a short note and undo it','Learn that I like astronomy','learn memory undo'),
    // Connections (each one really connects inside Jarvis)
    sk('Connections', 'Connect Instagram', 'Sign in inside Jarvis, button becomes Disconnect', 'open Instagram', 'instagram connect login'),
    sk('Connections', 'Connect TikTok', 'Sign in inside Jarvis', 'open TikTok', 'tiktok connect login'),
    sk('Connections', 'Connect YouTube', 'Sign in inside Jarvis', 'open YouTube', 'youtube connect login'),
    sk('Connections', 'Connect X', 'Sign in inside Jarvis', 'open X', 'x twitter connect login'),
    sk('Connections', 'Connect Facebook', 'Sign in inside Jarvis', 'open Facebook', 'facebook connect login'),
    sk('Connections', 'Connect Gmail', 'Sign in inside Jarvis, he never sees your password', 'open Gmail', 'gmail email connect login'),
    sk('Connections', 'Connect Google Calendar', 'Sign in inside Jarvis', 'open Google Calendar', 'calendar google connect'),
    sk('Connections', 'Connect Shopify', 'Your store inside Jarvis', 'open Shopify', 'shopify store connect business'),
    sk('Connections', 'Connect WhatsApp', 'QR sign-in inside Jarvis', 'open WhatsApp', 'whatsapp connect qr chat'),
    sk('Connections', 'Connect Telegram', 'Sign in inside Jarvis', 'open Telegram', 'telegram connect chat'),
    sk('Connections', 'Connect Discord', 'Sign in inside Jarvis', 'open Discord', 'discord connect chat'),
    sk('Connections', 'Connect Spotify', 'Sign in inside Jarvis', 'open Spotify', 'spotify music connect'),
    sk('Connections', 'Connect Twitch', 'Sign in inside Jarvis', 'open Twitch', 'twitch stream connect'),
    sk('Connections', 'Connect GitHub', 'Sign in inside Jarvis', 'open GitHub', 'github code connect'),
    sk('Connections', 'Connect Amazon', 'Sign in inside Jarvis', 'open Amazon', 'amazon shop connect'),
    sk('Connections', 'Disconnect account', 'Clears that sign-in from this PC', 'Settings → Connections → Disconnect', 'disconnect logout remove account'),
    sk('Connections', 'Switch account', 'Reconnect with a different email or username', 'Settings → Connections → Reconnect / switch account', 'reconnect switch account email username'),
    // Home
    sk('Home', 'Scan my Wi-Fi', 'Finds devices on your own Wi-Fi — Roku, TVs, phones', 'scan my Wi-Fi', 'wifi scan network devices roku find'),
    sk('Home', 'Open router page', 'Opens your router the right way, no private error', 'open router page', 'router spectrum page gateway'),
    sk('Home', 'Roku open YouTube', 'Launches YouTube on your Roku', 'open YouTube on Roku', 'roku youtube launch'),
    sk('Home', 'Roku open Netflix', 'Launches Netflix on your Roku', 'open Netflix on Roku', 'roku netflix launch'),
    sk('Home', 'Roku pause/play', 'Pauses or plays the Roku', 'pause Roku', 'roku pause play'),
    sk('Home', 'Roku home', 'Roku home button', 'Roku home', 'roku home button'),
    sk('Home', 'Roku volume', 'Volume up, down and mute', 'Roku volume up', 'roku volume louder mute'),
    sk('Home', 'Roku power', 'Turns Roku TV on or off', 'turn off Roku', 'roku power off on'),
    sk('Home', 'LED on/off', 'LED light through Flipper Zero infrared', 'turn LED on', 'led light on off flipper'),
    sk('Home', 'LED red', 'Red light through Flipper', 'LED red', 'led red color'),
    sk('Home', 'LED green', 'Green light through Flipper', 'LED green', 'led green color'),
    sk('Home', 'LED blue', 'Blue light through Flipper', 'LED blue', 'led blue color'),
    sk('Home', 'LED white', 'White light through Flipper', 'LED white', 'led white color'),
    sk('Home', 'LED brighter/dimmer', 'Brightness through Flipper', 'brighter', 'led bright dim brightness'),
    sk('Home', 'Flipper status', 'Is my Flipper Zero connected?', 'is my Flipper connected', 'flipper status connected check'),
    sk('Home', 'Connect Flipper Zero', 'Opens qFlipper, installs it free if missing (asks first)', 'Settings → Devices → Connect Flipper Zero', 'flipper connect qflipper install'),
    sk('Home', 'Flipper Bluetooth check', 'Checks Bluetooth pairing state', 'Settings → Devices → Connect Flipper Zero', 'flipper bluetooth paired'),
    sk('Home', 'Connect Meta Quest', 'Really checks USB, ADB, Horizon Link and Wi-Fi', 'connect Meta Quest', 'quest connect meta check headset'),
    sk('Home', 'Quest watch', 'Silent check every 30 seconds, card when Quest connects', 'Settings → Devices → Watch for my Quest', 'quest watch auto connect alert'),
    sk('Home', 'Open Meta Horizon', 'Opens the Meta Horizon / Quest app — only when you ask', 'open Meta Horizon', 'meta horizon quest oculus open app'),
    sk('Home', 'Monitor names', 'Jarvis knows both monitor/TV names over HDMI', 'what monitors do I have', 'monitors tv names hdmi screens'),
    sk('Home', 'Second screen (only when asked)', 'Never pops up alone. Say open second screen', 'open second screen', 'second monitor screen open close dashboard'),
    sk('Brain', 'Normal conversation', 'Follow the conversation and answer questions in context', 'hello Jarvis', 'talk conversation hello chat live gemini'),
    sk('Brain', 'Interrupt Jarvis', 'Talk over him and he stops and listens', 'just start talking', 'interrupt barge stop talking listen'),
    sk('Family', 'Ring a lost phone', 'Rings a saved family phone for one minute (page open)', 'ring Mom phone', 'ring phone lost find family'),
    sk('Family', 'Track family map', 'Big map panel for a saved family phone', 'track Dad', 'track mom dad map location family'),
    sk('Info', 'Map address search', 'Big map panel for any address or place', 'find Tampa airport on the map', 'map address directions where place'),
    // Games
    sk('Games', 'List my games', 'Finds Steam, Epic and Start Menu games', 'what games do I have', 'games list installed steam epic'),
    sk('Games', 'Open a game', 'Launches a game by name', 'open War Thunder', 'open play game launch'),
    sk('Games', 'Open OBS', 'Streaming/recording app for clips', 'open OBS', 'obs stream record open'),
    // Business
    sk('Business', 'Design a shirt', 'Shirt idea + copy-paste design prompt', 'design a shirt for racing', 'shirt design shopify printify business'),
    sk('Business', 'Open my Shopify store', 'Opens your connected store', 'open Shopify', 'shopify store open business'),
    sk('Business', 'Open Printify', 'Shirt maker that connects to Shopify', 'Settings → Business → Open Printify', 'printify shirt maker open'),
    // Computer
    sk('Computer', 'Open any app', 'Opens Windows apps by name', 'open Chrome', 'open app launch program'),
    sk('Computer', 'Open any website', 'Opens web pages', 'open youtube.com', 'open website url browser'),
    sk('Computer', 'Type for me', 'Types into the focused window', 'type hello for me', 'type keyboard text write'),
    sk('Computer', 'Press keys', 'Keyboard shortcuts for you', 'press Enter', 'press key shortcut enter'),
    sk('Computer', 'Mouse move/click', 'Moves and clicks the mouse', 'click there', 'mouse move click cursor'),
    sk('Computer', 'Terminal commands', 'PowerShell for real tasks, destructive asks Yes/No', 'run a command to check my PC', 'terminal powershell command shell'),
    sk('Computer', 'Write code/files', 'Builds apps and websites in your project folder', 'build me a website', 'code build website app file write'),
    sk('Computer', 'System info', 'CPU, RAM, disk and PC facts', 'how strong is my PC', 'system info cpu ram disk pc'),
    sk('Computer', 'Wi-Fi info', 'Your Wi-Fi name and signal', 'what Wi-Fi am I on', 'wifi info signal name'),
    sk('Computer', 'USB drives list', 'Shows USB sticks plugged in', 'list my USB drives', 'usb drives stick list'),
    sk('Computer', 'Print a file', 'Sends a file to your printer', 'print this file', 'print printer file'),
    sk('Computer', 'See my screen', 'One screenshot, tells you what to click, never saved', 'see my screen', 'screen vision click screenshot look'),
    sk('Computer', 'Open camera', 'Camera opens and scans what you show', 'open camera', 'camera scan look webcam'),
    sk('Computer', 'Close camera', 'Stops the camera', 'close camera', 'camera close stop off'),
    sk('Computer', 'Background mode', 'Hides in tray, keeps listening', 'go to the background', 'background tray hide minimize'),
    sk('Computer', 'Open when PC turns on', 'Jarvis starts with Windows', 'Settings → Background Mode → Open Jarvis when PC turns on', 'startup windows boot open start'),
    sk('Computer', 'Update Jarvis', 'Jarvis checks automatically on open', 'open Settings and tap Update', 'upgrade update new version'),
    // Info / Video / Friends
    sk('Info', 'Weather', 'Tampa weather, free, no key needed', 'what is the weather', 'weather rain temperature forecast'),
    sk('Info', 'Time and date', 'Big live clock card', 'what time is it', 'time clock date day'),
    sk('Video', 'Record a clip', 'Records your screen, saved in Videos → Jarvis', 'record a clip', 'record clip screen video'),
    sk('Video', 'Stop recording', 'Stops the clip early', 'stop recording', 'stop recording clip'),
    sk('Video', 'Make a video', 'Slideshow video with big captions', 'make a video about my car', 'make video slideshow captions'),
    sk('Friends', 'Tell my brother', 'His Jarvis speaks your message out loud', 'tell my brother hey', 'tell brother friend message speak'),
    sk('Friends', 'Friends Talk username', 'Your unique username, add friends by username', 'Settings → Friends Talk', 'friends talk username add'),
    sk('Friends', 'Call me free', 'Rings your other Jarvis — no payment website', 'call me', 'call me ring phone free'),
    sk('Friends', 'Call on WhatsApp/Telegram', 'Opens the call page in your connected app', 'Settings → Call Me Free', 'call whatsapp telegram phone')
  ];
  function skillCount() { return SKILLS.length; }
  function matchSkill(text) {
    var words = String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    var best = null, bestScore = 0;
    SKILLS.forEach(function (s) {
      var hay = (s.name + ' ' + s.does + ' ' + s.keys).toLowerCase();
      var score = 0;
      words.forEach(function (w) { if (w.length > 2 && hay.indexOf(w) >= 0) score++; });
      if (score > bestScore) { bestScore = score; best = s; }
    });
    return bestScore >= 2 ? best : null;
  }
  function renderSkills(filter) {
    var list = document.getElementById('skillsList');
    var count = document.getElementById('skillsCount');
    if (!list) return;
    var q = String(filter || '').toLowerCase().trim();
    var shown = SKILLS.filter(function (s) {
      return !q || (s.group + ' ' + s.name + ' ' + s.does + ' ' + s.example + ' ' + s.keys)
        .toLowerCase().indexOf(q) >= 0;
    });
    if (count) {
      count.textContent = 'Jarvis has ' + SKILLS.length + ' real skills right now' +
        (q ? ' — ' + shown.length + ' match "' + filter + '"' : '') +
        '. Every skill does one real thing. More skills are added every update.';
    }
    list.innerHTML = '';
    var lastGroup = '';
    shown.forEach(function (s) {
      if (s.group !== lastGroup) {
        lastGroup = s.group;
        var h = document.createElement('div');
        h.className = 'skillGroup';
        h.textContent = s.group;
        list.appendChild(h);
      }
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'skillRow';
      var n = document.createElement('span'); n.className = 'skName'; n.textContent = s.name + ' — ';
      var d = document.createElement('span'); d.className = 'skDoes'; d.textContent = s.does;
      var e = document.createElement('span'); e.className = 'skEx'; e.textContent = 'Say: “' + s.example + '”';
      b.appendChild(n); b.appendChild(d); b.appendChild(e);
      b.addEventListener('click', function () {
        if (chatInput) { chatInput.value = s.example; chatInput.focus(); }
        closeSettings();
        showAction('Skill ready — press Send: ' + s.name);
      });
      list.appendChild(b);
    });
    if (!shown.length) {
      var none = document.createElement('div');
      none.className = 'hint';
      none.textContent = 'No skill matches that yet. Try: 3D, voice, Roku, Shopify, games.';
      list.appendChild(none);
    }
  }

  // Blender 3D Maker command: build, then show second screen by
  // default (big screen when asked). Honest fallback to built-in
  // detailed model when Blender is missing and he says No to install.
  var blenderMaking = false;
  function makeBlender3d(kind, bigScreen) {
    if (blenderMaking) { speak('Blender is already building a model. Wait for it to finish.'); return; }
    if (!API || !API.make3d) {
      showSampleModel(kind === 'chair' || kind === 'table' || kind === 'rocket' ? 'car' : kind);
      speak('Blender is not available in this preview, so here is the built-in 3D ' + kind + '.');
      return;
    }
    blenderMaking = true;
    var result = document.getElementById('blenderResult');
    var startMsg = 'Blender is building your detailed 3D ' + kind +
      ' in the background — form, color, reflection, little details. This can take a little time.';
    showAction(startMsg);
    showReply(startMsg, '3D Maker');
    speak(startMsg);
    if (result) { result.textContent = startMsg; result.className = 'miniResult'; }
    API.make3d(kind).then(function (res) {
      blenderMaking = false;
      var m = (res && res.message) || 'Done.';
      if (result) { result.textContent = m; result.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
      refreshBlenderInfo();
      if (res && res.ok && res.path) {
        if (bigScreen) {
          openViewerWithPath(res.path);
          showReply(m + ' Showing it on the big screen.', '3D Maker');
          speak('Your detailed 3D ' + kind + ' is ready on the big screen.');
        } else if (API.readModel && API.secondModel) {
          API.readModel(res.path).then(function (rm) {
            if (!rm || rm.error) { openViewerWithPath(res.path); return; }
            API.secondModel({ name: rm.name, base64: rm.base64, explicit:true }).then(function (sr) {
              if (sr && sr.ok) {
                showReply(m + ' Showing it on the second screen.', '3D Maker');
                speak('Your detailed 3D ' + kind + ' is ready on the second screen.');
              } else {
                openViewerWithPath(res.path);
                showReply(m + ' ' + ((sr && sr.message) || '') + ' Showing it on the big screen instead.', '3D Maker');
                speak('Your detailed 3D ' + kind + ' is ready on the big screen.');
              }
            }).catch(function () { openViewerWithPath(res.path); });
          }).catch(function () { openViewerWithPath(res.path); });
        } else openViewerWithPath(res.path);
        return;
      }
      // Honest fallback: built-in detailed model, never a fake render.
      var fallback = { car: 'car', robot: 'robot', house: 'house', rocket: 'car', chair: 'heart', table: 'house' }[kind] || 'car';
      showSampleModel(fallback);
      showReply(m + ' Showing the built-in detailed 3D model instead — that one is not from Blender.', '3D Maker');
      speak(m);
    }).catch(function () {
      blenderMaking = false;
      speak('Blender could not build that. Say it again, or check Blender is installed.');
    });
  }
  function refreshBlenderInfo() {
    var el = document.getElementById('blenderInfo');
    if (!el) return;
    if (!API || !API.blenderStatus) { el.textContent = 'Not available in preview.'; return; }
    API.blenderStatus().then(function (st) {
      el.textContent = (st && st.message) || 'Blender check done.';
      el.className = 'miniResult ' + (st && st.installed ? 'ok' : 'bad');
    }).catch(function () { el.textContent = 'Could not check Blender.'; });
  }

  var gamesCacheUi = [];
  function scanGames(speakIt) {
    if (!API || !API.listGames) { speak('Games list is not available in this preview.'); return; }
    showAction('Finding your games…');
    API.listGames().then(function (res) {
      gamesCacheUi = (res && res.games) || [];
      var listEl = document.getElementById('gamesList');
      var r = document.getElementById('gamesResult');
      if (listEl) {
        listEl.textContent = gamesCacheUi.length
          ? gamesCacheUi.map(function (g) { return '🎮 ' + g.name + ' (' + g.source + ')'; }).join('\n')
          : 'No installed games found (Steam, Epic, Start Menu).';
        listEl.style.whiteSpace = 'pre-line';
      }
      var m = gamesCacheUi.length
        ? 'You have ' + gamesCacheUi.length + ' games: ' +
          gamesCacheUi.slice(0, 12).map(function (g) { return g.name; }).join(', ') +
          (gamesCacheUi.length > 12 ? ', and more in Settings, My Games.' : '.') +
          ' Say "open" plus the game name.'
        : 'I did not find installed games on this PC. I check Steam, Epic and the Start Menu.';
      if (r) { r.textContent = m; r.className = 'miniResult ' + (gamesCacheUi.length ? 'ok' : 'bad'); }
      if (speakIt) { showReply(m, 'My games'); speak(m); }
    }).catch(function () { speak('I could not check your games.'); });
  }
  function openGameByName(name) {
    if (!API || !API.openGame) { speak('Opening games is not available in this preview.'); return; }
    showAction('Opening ' + name + '…');
    API.openGame(name).then(function (res) {
      var m = (res && res.message) || 'Done.';
      showReply(m, 'Games'); speak(m);
    }).catch(function () { speak('That game would not open.'); });
  }
  function designShirt(idea) {
    var topic = idea || 'legacy streetwear';
    var prompt = 'T-shirt design, ' + topic + ', bold clean vector style, ' +
      'front print, transparent background, no mockup, no photo, ' +
      'professional legacy look, high contrast, print-ready';
    var lines = 'Shirt idea: ' + topic + '\n' +
      'Design prompt (paste into an image maker):\n' + prompt + '\n' +
      'Next: make the picture, upload it to Printify, put it on a shirt, ' +
      'then send it to Shopify. Honest limit: really selling needs an ' +
      'adult payment setup in Shopify.';
    showCards([{ head: '👕 SHIRT DESIGN', text: lines }], { holdMs: 40000 });
    speak('Here is your shirt design idea for ' + topic + '. The prompt is on the card. Tap Open Printify in Settings when the picture is ready.');
    var r = document.getElementById('shirtResult');
    if (r) { r.textContent = lines; r.style.whiteSpace = 'pre-line'; r.className = 'miniResult ok'; }
    if (API && API.addFact) API.addFact('Shirt design idea: ' + topic + '. Prompt: ' + prompt);
  }
  function connectQuest(speakIt) {
    if (!API || !API.connectQuest) { speak('Quest connect is not available in this preview.'); return; }
    showAction('Checking for your Meta Quest…');
    var r = document.getElementById('questResult');
    if (r) { r.textContent = 'Checking USB, ADB, Horizon Link and Wi-Fi…'; r.className = 'miniResult'; }
    API.connectQuest().then(function (res) {
      var m = (res && res.message) || 'Quest check done.';
      if (r) { r.textContent = m; r.className = 'miniResult ' + (res && res.connected ? 'ok' : 'bad'); }
      if (speakIt) { showReply(m, 'Meta Quest'); speak(m); }
    }).catch(function () { speak('I could not check the Quest.'); });
  }

  // ================= v2.7 RISE / hologram / panels =================
  var rise = { on:false, raf:0, pts:[], targets:[], label:'', t0:0, img:null };
  function shapePoints(kind){
    var pts=[],i,a,x,y;
    function add(x,y,c){pts.push({x:x,y:y,c:c||0});}
    function line(x1,y1,x2,y2,n,c){for(var k=0;k<n;k++){var t=k/(n-1);add(x1+(x2-x1)*t,y1+(y2-y1)*t,c);}}
    function circ(cx,cy,rx,ry,n,c){for(var k=0;k<n;k++){var t=k/n*Math.PI*2;add(cx+Math.cos(t)*rx,cy+Math.sin(t)*ry,c);}}
    function fillCirc(cx,cy,rx,ry,n,c){for(var k=0;k<n;k++){var t=Math.random()*6.283,r=Math.sqrt(Math.random());add(cx+Math.cos(t)*rx*r,cy+Math.sin(t)*ry*r,c);}}
    if(kind==='human'){
      // Horizontal rings wrap a head, neck, shoulders and chest.
      for(var ring=0;ring<32;ring++){
        var t=ring/31,yy=-.96+.62*t,rr=.245*Math.sin(Math.PI*t)**.52*(t>.68?1-(t-.68)*.85:1);
        circ(0,yy,rr,.022,33,ring%6?0:1);
      }
      [-1,1].forEach(function(side){
        circ(side*.096,-.68,.049,.014,24,2);
        line(side*.115,-.43,side*.14,-.24,22,1);
        line(side*.14,-.24,side*.55,-.12,50,0);
        line(side*.55,-.12,side*.75,.58,48,1);
        line(side*.56,.01,side*.46,.61,42,0);
        line(side*.14,-.2,0,.01,30,2);
      });
      line(0,-.68,-.018,-.555,14,1);line(-.018,-.555,.025,-.55,7,1);
      circ(0,-.48,.065,.011,36,2);
      for(i=0;i<32;i++){
        var v=i/31,w=v<.2?.14+2.15*v:.57-.14*(v-.2);
        circ(0,-.24+v*.92,w,.035+v*.058,54,i%6?0:1);
      }
      fillCirc(0,.165,.057,.074,88,2);circ(0,.165,.095,.102,52,1);
    } else if(kind==='jet'){
      [-1,1].forEach(function(s){
        var edge=[[0,-.98],[.09,-.62],[.11,-.18],[.8,.36],[.78,.47],[.12,.27],[.1,.56],[.33,.81],[.32,.88],[.055,.74],[0,.74]];
        for(var k=1;k<edge.length;k++)line(s*edge[k-1][0],edge[k-1][1],s*edge[k][0],edge[k][1],35,k===4?2:0);
        for(var j=0;j<8;j++)line(.1*s,-.16+j*.045,.78*s,.4+j*.008,34,1);
        line(.05*s,.69,.035*s,.98,32,2);
      });circ(0,-.42,.074,.22,76,2);
    } else if(kind==='gun'){
      line(-0.75,-0.12,0.72,-0.12,130,0);line(-0.75,0.02,0.55,0.02,110,0);line(0.55,0.02,0.72,-0.12,30,1);
      line(-0.35,0.02,-0.22,0.48,60,0);line(-0.05,0.02,-0.16,0.48,60,0);line(-0.22,0.48,-0.16,0.48,20,1);
      line(-0.72,-0.12,-0.55,0.28,50,0);line(-0.55,0.28,-0.38,0.02,40,0);circ(0.15,-0.22,0.10,0.07,50,2);
      for(i=0;i<8;i++)line(-0.7+i*0.17,-0.12,-0.7+i*0.17,0.02,12,1);
    } else if(kind==='car'){
      line(-0.8,0.25,0.8,0.25,140,0);line(-0.8,0.25,-0.65,-0.02,40,0);line(-0.45,-0.02,-0.25,-0.34,45,0);
      line(-0.25,-0.34,0.35,-0.34,70,1);line(0.35,-0.34,0.62,-0.02,45,0);line(0.62,-0.02,0.8,0.25,35,0);
      circ(-0.48,0.30,0.16,0.16,70,2);circ(0.5,0.30,0.16,0.16,70,2);circ(-0.48,0.30,0.07,0.07,35,0);circ(0.5,0.30,0.07,0.07,35,0);
      line(-0.2,-0.34,-0.15,-0.02,35,1);line(0.1,-0.34,0.12,-0.02,35,1);
    } else if(kind==='mask'){
      for(var r2=0;r2<18;r2++){var t2=r2/17;circ(0,-0.55+t2*1.1,0.42*Math.sin(Math.PI*(0.15+t2*0.8)),0.05,46,r2%3?0:1);}
      circ(-0.17,-0.18,0.11,0.06,55,2);circ(0.17,-0.18,0.11,0.06,55,2);
      for(i=0;i<7;i++)line(-0.3+i*0.1,-0.5,-0.2+i*0.07,0.5,34,1);
    } else if(kind==='heart'){
      for(i=0;i<900;i++){a=i/900*6.283;x=16*Math.pow(Math.sin(a),3);y=13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a);add(x/24,-y/24,i%5?0:2);}
    } else if(kind==='rocket'){
      line(0,-0.8,-0.22,0.25,90,0);line(0,-0.8,0.22,0.25,90,0);line(-0.22,0.25,0.22,0.25,50,1);
      circ(0,-0.25,0.11,0.11,60,2);line(-0.22,0.1,-0.48,0.55,55,0);line(0.22,0.1,0.48,0.55,55,0);
      for(i=0;i<180;i++)add((Math.random()-0.5)*0.22,0.35+Math.random()*0.45,2);
    } else if(kind==='phone'){
      line(-0.3,-0.7,0.3,-0.7,60,0);line(0.3,-0.7,0.3,0.7,110,0);line(0.3,0.7,-0.3,0.7,60,0);line(-0.3,0.7,-0.3,-0.7,110,0);
      circ(0,0.55,0.06,0.06,35,2);for(i=0;i<6;i++)line(-0.22,-0.45+i*0.16,0.22,-0.45+i*0.16,35,1);
    } else { circ(0,0,0.55,0.55,220,0);circ(0,0,0.38,0.38,160,1);fillCirc(0,0,0.16,0.16,220,2); }
    return pts;
  }
  function riseShow(kind,label){
    var cv=document.getElementById('riseCanvas'); if(!cv) return;
    closeSettings();
    rise.on=true; rise.label=label||kind; rise.img=null;rise.kind=kind;rise.t0=performance.now();
    rise.targets=Array.isArray(kind)?kind:shapePoints(kind);
    rise.pts=rise.targets.map(function(p,i){return {tx:p.x,ty:p.y,c:p.c,ph:i*2.39996,delay:Math.random()*.26};});
    cv.classList.add('show'); document.body.classList.add('riseOn'); emblemTarget=0;
    if(!rise.raf) riseLoop();
  }
  function riseHide(){
    rise.on=false; rise.img=null; var cv=document.getElementById('riseCanvas');
    if(cv)cv.classList.remove('show'); document.body.classList.remove('riseOn'); emblemTarget=1;
    var np=document.getElementById('newsPanels'); if(np)np.classList.remove('show');
  }
  function riseLoop(){
    rise.raf=requestAnimationFrame(riseLoop);
    if(!rise.on){cancelAnimationFrame(rise.raf);rise.raf=0;return;}
    var cv=document.getElementById('riseCanvas'),g=cv.getContext('2d');
    if(cv.width!==innerWidth||cv.height!==innerHeight){cv.width=innerWidth;cv.height=innerHeight;}
    g.clearRect(0,0,cv.width,cv.height);
    var cx=cv.width/2,cy=cv.height/2,sc=Math.min(cv.width,cv.height)*0.36;
    var now=performance.now(),spin=Math.sin(now*0.0007)*0.35;
    var speakingNow=state==='talking',elapsed=(now-rise.t0)/1150;
    var pulse=1+(speakingNow ? .012 : .004)*Math.sin(now*.008);
    var cols=['rgba(90,200,255,','rgba(190,235,255,','rgba(255,150,40,'];
    for(var i=0;i<rise.pts.length;i++){var p=rise.pts[i];
      var t=Math.min(1,Math.max(0,elapsed-p.delay)),ease=1-Math.pow(1-t,3);
      var swirl=p.ph+8*t,spread=(1-ease)*(.12+.32*t),wob=Math.sin(now*.002+p.ph)*.004;
      var lip=speakingNow && rise.kind==='human' && Math.abs(p.ty+.48)<.02 && p.c===2;
      var x=cx+sc*((-cx/sc-.16)*(1-ease)+Math.cos(swirl)*spread+(p.tx*Math.cos(spin)+wob)*ease*pulse);
      var y=cy+sc*(Math.sin(swirl)*spread+(p.ty+(lip?(p.ty+.48)*1.4*(1+Math.sin(now*.028)):0))*ease*pulse);
      g.fillStyle=cols[t<.62?0:p.c]+(.64+.34*Math.sin(now*.004+p.ph))+')';
      g.fillRect(x,y,p.c===2?2.6:1.65,p.c===2?2.6:1.65);
    }
    // no writing on Rise
  }
  function wikiTopic(q){
    return /^(?:meta )?quest(?: vr)?$/i.test(q)?'Meta Quest':q.charAt(0).toUpperCase()+q.slice(1);
  }
  function hologramImage(query){
    var stamp=rise.t0;
    fetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(wikiTopic(query)))
      .then(function(r){return r.json();}).then(function(j){
        var src=j&&j.thumbnail&&j.thumbnail.source;if(!src)return;
        var im=new Image();im.crossOrigin='anonymous';
        im.onload=function(){
          if(!rise.on||rise.t0!==stamp)return;
          try{
            var c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
            var scale=68/Math.max(im.naturalWidth,im.naturalHeight);
            c.width=Math.max(1,Math.round(im.naturalWidth*scale));c.height=Math.max(1,Math.round(im.naturalHeight*scale));
            ctx.drawImage(im,0,0,c.width,c.height);
            var data=ctx.getImageData(0,0,c.width,c.height).data,points=[];
            for(var y=0;y<c.height;y++)for(var x=0;x<c.width;x++){
              var i=4*(y*c.width+x),l=(data[i]*.3+data[i+1]*.59+data[i+2]*.11);
              if(data[i+3]>80&&l<246&&(l>40||((x+y)%3===0)))points.push({x:(x-c.width/2)/38,y:(y-c.height/2)/38,c:l>190?1:data[i]>data[i+2]+45?2:0});
            }
            if(points.length>50)riseShow(points,query);
          }catch(e){}
        };im.src=src;
      }).catch(function(){});
  }
  function showNews(topic){
    var box=document.getElementById('newsPanels'); if(!box)return;
    ++researchId;box.classList.remove('research');var generation=researchId;enterPanelMode();
    box.innerHTML='<div class="newsCard wide"><b>News</b><br>Loading today\'s news…</div>';box.classList.add('show');
    fetch('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=6')
      .then(function(r){return r.json();}).then(function(j){
        if(generation!==researchId)return;
        var hits=(j&&j.hits)||[]; var shapes=['wide','tall','small','wide','small','tall'];
        box.innerHTML=hits.slice(0,6).map(function(h,i){
          var host=''; try{host=new URL(h.url||'').hostname;}catch(e){}
          var img=host?'<img alt="" src="https://www.google.com/s2/favicons?domain='+host+'&sz=64">':'';
          return '<div class="newsCard '+shapes[i]+'">'+img+'<b>News '+(i+1)+'</b><br>'+String(h.title||'').replace(/</g,'&lt;')+'</div>';
        }).join('')||'<div class="newsCard wide"><b>News</b><br>No news came back. Check internet.</div>';
      }).catch(function(){if(generation!==researchId)return;box.innerHTML='<div class="newsCard wide"><b>News</b><br>News could not load. Check internet.</div>';});
  }
  var APP_URLS={tiktok:'https://www.tiktok.com',youtube:'https://www.youtube.com',instagram:'https://www.instagram.com',google:'https://www.google.com',gmail:'https://mail.google.com',spotify:'https://open.spotify.com',twitch:'https://www.twitch.tv',discord:'https://discord.com/app',whatsapp:'https://web.whatsapp.com',telegram:'https://web.telegram.org',github:'https://github.com',shopify:'https://admin.shopify.com',facebook:'https://www.facebook.com',x:'https://x.com',twitter:'https://x.com',netflix:'https://www.netflix.com'};
  // ===== v2.17 multi-panel manager: smaller, left-top, white border/grid,
  // logo bottom-right stays, mouse clicks panels, voice move/resize =====
  var panels = {}; var lastPanelKey = '';
  function panelLayoutLoad(){ try{return JSON.parse(localStorage.getItem('jarvisPanelLayout')||'{}');}catch(e){return {};} }
  function panelLayoutSave(){ var o={}; Object.keys(panels).forEach(function(k){var p=panels[k];o[k]={x:p.x,y:p.y,w:p.w,h:p.h};});
    try{localStorage.setItem('jarvisPanelLayout',JSON.stringify(Object.assign(panelLayoutLoad(),o)));}catch(e){}
    if(API&&API.selfChange)API.selfChange({kind:'layout',layout:o}).catch(function(){}); }
  function panelBackup(){
    var layout=panelLayoutLoad();
    Object.keys(panels).forEach(function(k){var p=panels[k];layout[k]={x:p.x,y:p.y,w:p.w,h:p.h};});
    try{localStorage.setItem('jarvisSelfBackup',JSON.stringify({layout:layout,at:Date.now()}));}catch(e){}
  }
  function enterPanelMode(){ closeSettings(); externalDocked=true; panelMode=true; setMini(true,true); }
  function exitPanelModeIfEmpty(){if(Object.keys(panels).length||document.getElementById('newsPanels').classList.contains('show'))return;panelMode=false; externalDocked=false; setMini(false);}
  function panelSlot(w,h){ var x=18,y=54,keys=Object.keys(panels);
    var limit=innerWidth-18, floor=innerHeight-18;
    var rows=[54],cols=[18];
    keys.forEach(function(k){var p=panels[k];cols.push(p.x+p.w+12);rows.push(p.y+p.h+12);});
    for(var row of rows.sort(function(a,b){return a-b;}))for(var col of cols.sort(function(a,b){return a-b;})){
      if(col+w<=limit && row+h<=floor && keys.every(function(k){var p=panels[k];
        return col+w<=p.x||row+h<=p.y||col>=p.x+p.w||row>=p.y+p.h;
      }))return {x:col,y:row};
    }
    return {x:x+keys.length*28,y:y+keys.length*32};
  }
  function applyPanelGeom(p){
    p.w=Math.max(120,Math.min(p.w,innerWidth-28));p.h=Math.max(96,Math.min(p.h,innerHeight-68));
    p.x=Math.max(12,Math.min(innerWidth-p.w-12,p.x));p.y=Math.max(42,Math.min(innerHeight-p.h-12,p.y));
    p.el.style.left=p.x+'px';p.el.style.top=p.y+'px';p.el.style.width=p.w+'px';p.el.style.height=p.h+'px';
  }
  window.addEventListener('resize',function(){Object.values(panels).forEach(applyPanelGeom);});
  function focusPanel(key) {
    lastPanelKey=key;
    Object.keys(panels).forEach(function(k){panels[k].el.style.zIndex=k===key?'21':'20';});
  }
  function openInsidePanel(name,urlOverride,shape){
    var key=String(name||'').toLowerCase().trim().replace(/\s+/g,'-');
    var url=urlOverride||APP_URLS[key]||('https://www.google.com/search?q='+encodeURIComponent(name));
    enterPanelMode();
    if(panels[key]){
      var existing=panels[key].wv;
      if(urlOverride && existing.getAttribute('src')!==url)existing.setAttribute('src',url);
      focusPanel(key); return true;
    }
    var vertical=shape?shape==='vertical':(key==='tiktok'||key==='instagram');
    var w=vertical?300:420, h=vertical?520:320;
    if(shape==='square')w=h=320;
    var saved=panelLayoutLoad()[key]; var slot=saved||panelSlot(w,h);
    if(saved){w=saved.w||w;h=saved.h||h;}
    var el=document.createElement('div'); el.className='jarvisPanel'+(vertical?' vertical':' horizontal');
    el.innerHTML='<div class="jarvisPanelHead"><span></span></div>'; // v2.18 NO X: Jarvis closes panels by voice
    el.querySelector('span').textContent=String(name).toUpperCase();
    var wv=document.createElement('webview');
    wv.setAttribute('partition','persist:jarvis-panel'); wv.setAttribute('src',url);
    el.appendChild(wv); document.body.appendChild(el);
    var p={key:key,el:el,wv:wv,x:slot.x,y:slot.y,w:w,h:h}; panels[key]=p; focusPanel(key);
    applyPanelGeom(p);
    el.addEventListener('pointerdown',function(){focusPanel(key);});
    // drag by head with mouse
    var head=el.querySelector('.jarvisPanelHead'),drag=null;
    head.addEventListener('pointerdown',function(e){panelBackup();drag={dx:e.clientX-p.x,dy:e.clientY-p.y};head.setPointerCapture(e.pointerId);});
    head.addEventListener('pointermove',function(e){if(!drag)return;p.x=Math.max(0,Math.min(innerWidth-p.w,e.clientX-drag.dx));p.y=Math.max(0,Math.min(innerHeight-p.h,e.clientY-drag.dy));applyPanelGeom(p);});
    head.addEventListener('pointerup',function(){if(drag){panelLayoutSave();}drag=null;});
    return true;
  }
  function openManyPanels(names){ names.forEach(function(n){openInsidePanel(n);}); return names.length; }
  function closeInsidePanel(key){
    if(key){
      if (!Object.prototype.hasOwnProperty.call(panels,key)) return;
      panels[key].el.remove();delete panels[key];
      if(lastPanelKey===key)lastPanelKey=Object.keys(panels).pop()||'';
      if(lastPanelKey)focusPanel(lastPanelKey);
    }
    else{Object.keys(panels).forEach(function(k){panels[k].el.remove();});panels={};lastPanelKey='';}
    var old=document.getElementById('appPanel'); if(old)old.classList.remove('show');
    exitPanelModeIfEmpty();
  }
  function findPanel(low){ var ks=Object.keys(panels);
    for(var i=0;i<ks.length;i++) if(low.indexOf(ks[i].replace(/-/g,' '))>=0||low.indexOf(ks[i])>=0) return panels[ks[i]];
    return panels[lastPanelKey]||panels[ks[ks.length-1]]||null; }
  function movePanel(low,dir){ var p=findPanel(low); if(!p)return false; panelBackup();
    if(dir==='left')p.x=18; else if(dir==='right')p.x=Math.max(18,innerWidth-p.w-18);
    else if(dir==='top')p.y=54; else if(dir==='bottom')p.y=Math.max(54,innerHeight-p.h-90);
    else if(dir==='center'){p.x=(innerWidth-p.w)/2;p.y=(innerHeight-p.h)/2;}
    applyPanelGeom(p); panelLayoutSave(); focusPanel(p.key); return p.key; }
  function resizePanel(low,bigger){ var p=findPanel(low); if(!p)return false; panelBackup();
    var f=bigger?1.25:0.8; p.w=Math.round(Math.max(220,Math.min(innerWidth-36,p.w*f)));
    p.h=Math.round(Math.max(240,Math.min(innerHeight-110,p.h*f)));
    p.x=Math.min(p.x,innerWidth-p.w-8); p.y=Math.min(p.y,innerHeight-p.h-8);
    applyPanelGeom(p); panelLayoutSave(); focusPanel(p.key); return p.key; }
  function scrollInsidePanel(dir,low){
    var p=findPanel(low||''); if(!p||!p.wv.executeJavaScript)return false;
    if(p.key==='tiktok' && p.wv.sendInputEvent){
      try{
        var arrow=dir>0?'Down':'Up';
        p.wv.sendInputEvent({type:'keyDown',keyCode:arrow});
        p.wv.sendInputEvent({type:'keyUp',keyCode:arrow}); return true;
      }catch(e){}
    }
    var js='(function(){var d='+dir+';var els=document.querySelectorAll("main,section,div");'+
      'for(var i=0;i<Math.min(els.length,200);i++){var el=els[i];if(el.scrollHeight>el.clientHeight+150&&el.clientHeight>280&&/auto|scroll/.test(getComputedStyle(el).overflowY)){el.scrollBy({top:d*el.clientHeight,behavior:"smooth"});return;}}'+
      'window.scrollBy({top:d*innerHeight,behavior:"smooth"});})()';
    try{p.wv.executeJavaScript(js).catch(function(){});}catch(e){return false;}
    return true;
  }

  // ===== v2.18 Huw research workspace: white rectangles horizontal /
  // vertical / square, charts + images + text + TikTok/YouTube panels.
  // No X buttons anywhere: say "close everything". Click middle = zoom.
  function escHtml(x){return String(x||'').replace(/&/g,'&amp;').replace(/</g,'&lt;');}
  var researchId=0;
  function showResearch(topic){
    enterPanelMode();
    var id=++researchId, box=document.getElementById('newsPanels'), q=encodeURIComponent(topic);
    box.innerHTML='<div class="newsCard square"><b>'+escHtml(topic).toUpperCase()+'</b><img class="bigImg" id="resImg" alt="" hidden><div id="resWiki">Loading Wikipedia…</div></div>'+
      '<div class="newsCard chart"><b>CHART // HACKER NEWS</b><div id="resChart">Fetching matching stories…</div></div>'+
      '<div class="newsCard wide"><b>RELATED NEWS</b><div id="resNews">Loading headlines…</div></div>';
    box.classList.add('show','research');
    function put(key,value){var target=document.getElementById(key);if(id===researchId&&target)target.textContent=value;}
    fetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(wikiTopic(topic)))
      .then(function(r){return r.json();}).then(function(j){
        if(id!==researchId)return;
        put('resWiki',j.extract?j.extract.slice(0,540):'No Wikipedia summary found.');
        var im=document.getElementById('resImg');
        if(im && j.thumbnail && j.thumbnail.source){im.src=j.thumbnail.source;im.alt=topic;im.hidden=false;}
      }).catch(function(){put('resWiki','Wikipedia is unavailable.');});
    fetch('https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=30&query='+q)
      .then(function(r){if(r.ok===false)throw Error();return r.json();}).then(function(j){
        if(id!==researchId)return;
        var hits=(j.hits||[]).filter(function(h){return h.title && h.objectID && /^\d+$/.test(h.objectID);});
        var chart=document.getElementById('resChart'),news=document.getElementById('resNews');
        if(!hits.length||!chart||!news)throw Error();
        var recent=hits.slice(0,5),top=Math.max.apply(null,recent.map(function(h){return h.points||0;}).concat(1));
        chart.innerHTML='<small>Points per story, newest first</small>'+recent.map(function(h,i){
          var n=Math.max(0,Number(h.points)||0);
          return '<div class="score"><span>'+(i+1)+'</span><i style="width:'+Math.round(n/top*100)+'%"></i><span>'+n+'</span></div>';
        }).join('');
        news.innerHTML=recent.map(function(h,i){return '<button type="button" data-story="'+h.objectID+'">'+(i+1)+'. '+escHtml(h.title)+'</button>';}).join('');
      }).catch(function(){put('resChart','No verified scores available.');put('resNews','No matching headlines available.');});
    openInsidePanel('youtube','https://www.youtube.com/results?search_query='+q,'horizontal');
    openInsidePanel('tiktok','https://www.tiktok.com/search?q='+q,'vertical');
    // Reserve the top row for the source cards. Keep both media panels usable.
    var topY=Math.max(208,Math.min(310,innerHeight*.4)), h=innerHeight-topY-22;
    var yt=panels.youtube,tt=panels.tiktok;
    Object.assign(tt,{x:18,y:topY,w:Math.min(300,innerWidth*.36,h*.63),h:Math.min(520,h)});
    Object.assign(yt,{x:tt.w+30,y:topY,w:Math.min(500,innerWidth-tt.w-50),h:Math.min(316,h)});
    applyPanelGeom(tt);applyPanelGeom(yt);
  }
  function zoomMiddle(){
    var items=[];
    document.querySelectorAll('#newsPanels.show .newsCard').forEach(function(c){var r=c.getBoundingClientRect();items.push({el:c,d:Math.abs(r.left+r.width/2-innerWidth/2)+Math.abs(r.top+r.height/2-innerHeight/2),card:true});});
    Object.keys(panels).forEach(function(k){var p=panels[k];items.push({el:p.el,p:p,d:Math.abs(p.x+p.w/2-innerWidth/2)+Math.abs(p.y+p.h/2-innerHeight/2)});});
    if(!items.length)return false;
    items.sort(function(a,b){return a.d-b.d;});
    var it=items.find(function(item){return item.card && item.el.classList.contains('chart');})||items[0];
    if(it.card){document.querySelectorAll('.newsCard.zoomed').forEach(function(c){c.classList.remove('zoomed');});it.el.classList.add('zoomed');}
    else{panelBackup();it.p.w=Math.min(innerWidth-120,760);it.p.h=Math.min(innerHeight-140,560);
      it.p.x=(innerWidth-it.p.w)/2;it.p.y=Math.max(40,(innerHeight-it.p.h)/2);
      it.el.classList.add('zoomed');applyPanelGeom(it.p);panelLayoutSave();lastPanelKey=it.p.key;}
    return true;
  }
  var familyMapTimer=0;
  function trackFamily(who){
    var token=askSeq;
    clearInterval(familyMapTimer);
    if(!API||!API.familyList){speak('Family tracking is not ready. Open Settings, Family.');return;}
    API.familyList().then(function(list){
      if(token!==askSeq)return;
      list=list||[];
      var dev=list.find(function(d){return d.name.toLowerCase()===who;})||
              list.find(function(d){return d.name.toLowerCase().indexOf(who)>=0;});
      if(!dev){speak('I do not have '+who+' saved yet. In Settings, Family, they scan the QR on their phone and tap I agree themselves. Then I can track them.');return;}
      if(dev.lat!=null&&dev.lon!=null){
        var mapName=dev.name+' map',key=mapName.toLowerCase().trim().replace(/\s+/g,'-');
        function urlFor(d){return 'https://www.google.com/maps?q='+d.lat+','+d.lon;}
        openInsidePanel(mapName,urlFor(dev),'horizontal');
        var p=panels[key];
        if(p){p.w=Math.min(innerWidth-80,980);p.h=Math.min(innerHeight-120,690);p.x=40;p.y=54;applyPanelGeom(p);}
        var recent=dev.fixAt && Date.now()-dev.fixAt<90000;
        var motion=recent && dev.moving!=null?(dev.moving?'They appear to be moving. ':'They appear stopped. '):'';
        speak(dev.name+'’s last shared point is on the map. '+motion+(dev.fixAt?'Updated '+new Date(dev.fixAt).toLocaleString()+'.':'The time of that position is unknown.'));
        familyMapTimer=setInterval(function(){
          if(!p||panels[key]!==p){clearInterval(familyMapTimer);return;}
          API.familyList().then(function(rows){
            if(panels[key]!==p)return;
            var next=rows.find(function(r){return r.id===dev.id;});
            if(!next || next.lat==null || next.lon==null){clearInterval(familyMapTimer);closeInsidePanel(key);return;}
            if(urlFor(next)!==urlFor(dev)){p.wv.setAttribute('src',urlFor(next));dev=next;}
          }).catch(function(){});
        },10000);
      } else {
        speak(dev.name+' is saved, but no map spot yet. '+(dev.checkinAt?
          'They checked in at '+new Date(dev.checkinAt).toLocaleTimeString()+'. Their phone browser blocks GPS on the family page, so check-in is what I have.':
          'They need to open the family page on their phone and tap Share.'));
      }
    }).catch(function(){speak('Family list did not answer.');});
  }
  function showTopicPanels(topic){
    enterPanelMode();
    openInsidePanel(topic+' news','https://news.google.com/search?q='+encodeURIComponent(topic),'horizontal');
    openInsidePanel(topic+' wiki','https://en.wikipedia.org/wiki/Special:Search?search='+encodeURIComponent(topic),'vertical');
    openInsidePanel(topic+' videos','https://www.youtube.com/results?search_query='+encodeURIComponent(topic),'horizontal');
  }
  function clearEverything(){ // close Rise + ALL panels + cards, logo back normal
    ++researchId; riseHide(); closeInsidePanel(); hideInfo();
    var nb=document.getElementById('newsPanels');
    if(nb){nb.innerHTML='';nb.classList.remove('show','research');}
    var hl=document.getElementById('hlBox'); if(hl)hl.style.display='none';
    panelMode=false; externalDocked=false; setMini(false);
    emblemTarget=1; window.jarvisState.set('idle');
  }
  function highlightObject(name){
    if(!API||!API.vision){speak('Local vision is unavailable.');return;}
    enterCameraMode('Find the '+name+'. Reply ONLY JSON {"found":true,"x":0.1,"y":0.1,"w":0.2,"h":0.2,"label":"'+name+'"} with x,y,w,h as fractions of the image. If not visible reply {"found":false}.','highlight '+name);
    // enterCameraMode auto-scans with scanQuestion; intercept result via poll of cards is messy,
    // so do our own capture after camera opens:
    var tries=0; var iv=setInterval(function(){
      tries++; if(!cameraMode){if(tries>20)clearInterval(iv);return;}
      clearInterval(iv); clearTimeout(camAutoTimer);
      setTimeout(function(){
        var frame=captureFrame(); if(!frame){speak('Camera gave no picture yet. Say highlight again.');return;}
        API.vision(frame,'Find the '+name+'. Reply ONLY JSON {"found":true,"x":0.1,"y":0.1,"w":0.2,"h":0.2} fractions of image. If not visible {"found":false}.','highlight '+name)
        .then(function(res){
          if(res&&res.unavailable){speak(res.message);return;}
          var t=(res&&res.text)||''; var m=t.match(/\{[\s\S]*\}/); var box=null;
          try{box=m?JSON.parse(m[0]):null;}catch(e){}
          if(box&&box.found){
            var el=document.getElementById('hlBox');
            el.style.left=(box.x*100)+'%';el.style.top=(box.y*100)+'%';
            el.style.width=(box.w*100)+'%';el.style.height=(box.h*100)+'%';
            el.querySelector('span').textContent=name; el.style.display='block';
            setTimeout(function(){el.style.display='none';},12000);
            speak('There. I highlighted the '+name+'.');
          } else speak('I cannot see a '+name+' right now. Move it in front of the camera.');
        }).catch(function(){speak('I could not identify that object.');});
      },900);
    },300);
  }
  function riseCommand(text){
    var t=String(text||'').trim(); var low=t.toLowerCase().replace(/\s+/g,' ').replace(/^launch /,'open ');
    if (/\b(open|close|move|make|scroll|swipe|show|put)\b/.test(low))
      low=low.replace(/\btik\s+tok\b/g,'tiktok').replace(/\byou\s+tube\b/g,'youtube');
    low=low.replace(/[.!?]+$/,'').replace(/^(?:please |can you |could you )(?=(?:open|show|put|close|scroll|move|make|research|rise|press|play|start|launch|scan)\b)/,'');
    if(/^(?:war thunder|gta ?(?:5|v|five)) (?:test (?:a )?jet|test flight|single player)$/.test(low)) low='start '+low;
    var turn=askSeq;
    if(/^stop (?:talking|speaking|listening to yourself)$/.test(low)){stopSpeakingNow();return true;}
    function report(result){if(turn===askSeq)speak(result && (result.message||result.result)||'No confirmation came back.');}
    function failure(){report({message:'That did not finish.'});}
    if(/^(?:close|hide|exit) (?:the )?settings$/.test(low)){closeSettings();speak('Closed.');return true;}
    // Route the named display before matching open-app or generic screen commands.
    var display=/\b(?:second|other|small|2nd) (?:display|monitor|screen)\b|\b(?:display|monitor|screen) (?:two|2)\b/;
    var second=display.test(low);
    var rest=low.replace(/(?:\b(?:on|to|onto|from) )?(?:(?:my|the) )?(?:(?:second|other|small|2nd) (?:display|monitor|screen)|(?:display|monitor|screen) (?:two|2))\b/,' ').replace(/[\s,]+/g,' ').trim();
    var replace=rest.match(/^(?:replace|swap|change) (?:the |my )?(?:3d )?(?:jet|fighter|car|robot|house|model|plane|it|that) (?:with|to|for) (?:a |the |an )?(.+)$/);
    var act=rest.match(/^(zoom in|zoom out|stop spinning|start spinning|spin again)(?: .*)?$/);
    if(second || replace || act && (typeof secondActive!=='undefined'&&secondActive)){
      var payload=null;
      var subject=replace?replace[1]:rest.replace(/^(?:please )?(?:put|show|display|send|open|load|make|launch)(?: me)? (?:a |an |the )?/,'');
      var model=subject.match(/\b(jet|airplane|fighter|plane|car|robot|heart|house)\b/);
      if( /^(?:close|hide|turn off|clear)$/.test(rest) && second && API && API.closeSecond){
        secondActive=false; API.closeSecond().then(report).catch(failure);return true;
      }
      if(second && /^(?:open|show|turn on|start)$/.test(rest) && API && API.openSecond){
        API.openSecond().then(function(r){secondActive=!!(r&&r.ok);report(r);}).catch(failure);return true;
      }
      var webClose=rest.match(/^(?:close|hide) (?:the )?([a-z]+)(?: app)?$/);
      var webScroll=rest.match(/^(?:scroll|swipe)(?: (?:on )?(?:tiktok|youtube))? (up|down)$/);
      if(second && webClose && (webClose[1]==='app'||Object.prototype.hasOwnProperty.call(APP_URLS,webClose[1])))
        payload={action:'closeApp',target:webClose[1]==='app'?'':webClose[1]};
      else if(second && webScroll)payload={action:webScroll[1]==='down'?'scrollDown':'scrollUp'};
      else if(act)payload={action:{'zoom in':'zoomIn','zoom out':'zoomOut','stop spinning':'stopSpin','start spinning':'startSpin','spin again':'startSpin'}[act[1]]};
      else if(model && (replace || /^(put|show|display|send|open|make|load|launch)\b/.test(rest)))payload={sample:/plane|fighter/.test(model[1])?'jet':model[1]};
      else if(second && /^(?:put|open|show|launch|display)\b/.test(rest) && !/\.(obj|glb|stl|gltf)$/.test(rest)){
        var webApp=subject.replace(/^(?:the |my )/,'').replace(/ app$/,'');
        if(!Object.prototype.hasOwnProperty.call(APP_URLS,webApp)){speak('That app is unavailable on the second display.');return true;}
        payload={app:webApp,url:APP_URLS[webApp]};
      }
      if(payload && API && API.secondModel){
        payload.explicit=second;
        API.secondModel(payload).then(function(r){if(r&&r.confirmed)secondActive=true;report(r);}).catch(failure);
        return true;
      }
      if(second)return false;
    }
    if(/^(?:open |show )?(?:the )?family (?:qr|qr code)$/.test(low)){
      openSettings();
      var qr=document.getElementById('familyArea');if(qr && qr.scrollIntoView)qr.scrollIntoView({block:'center'});
      return true;
    }
    if(/^(?:close|hide) (it|that|this|the panel|panel)$/.test(low) && !rise.on && lastPanelKey){
      closeInsidePanel(lastPanelKey);speak('Closed.');return true;
    }
    if(/^(?:close|hide) (it|that|this|rise|the hologram)$/.test(low) && rise.on){
      riseHide();if(!Object.keys(panels).length)setMini(false);speak('Closed.');return true;
    }
    var shape=low.match(/^(?:make|set|change) (.+?)(?: to)? (?:a )?(square|horizontal|vertical|tall|wide)(?: panel)?$/);
    if(shape){
      var sized=findPanel(shape[1]);if(!sized){speak('Open a panel first.');return true;}
      panelBackup();
      var sizes=shape[2]==='square'?[320,320]:/vertical|tall/.test(shape[2])?[300,520]:[460,300];
      sized.w=sizes[0];sized.h=sizes[1];applyPanelGeom(sized);focusPanel(sized.key);panelLayoutSave();
      speak('Resized.');return true;
    }
    if(/^(?:press|hit|type) /.test(low)&&API&&API.keyboard){
      dockForExternal();API.keyboard(t.replace(/[.!?]$/,'')).then(report).catch(failure);return true;
    }
    var mouse=low.match(/^move (?:the )?(?:mouse|cursor)(?: to)? (\d{1,5})[, x]+(\d{1,5})$/);
    if(mouse&&API&&API.mouseMove){dockForExternal();API.mouseMove(+mouse[1],+mouse[2]).then(report).catch(failure);return true;}
    if(low==='install ollama' && API && API.ollamaInstall){API.ollamaInstall().then(report).catch(failure);return true;}
    if(/^(?:setup|set up|install|download) (?:the )?(?:local |free )?vision(?: model)?$/.test(low)){
      if(API && API.ollamaPull)API.ollamaPull('qwen2.5vl:3b').then(report).catch(failure);
      return true;
    }
    if(/^((?:make|grow|increase|upgrade) (?:my |your |the )?brain(?: bigger| larger)?|bigger brain|download (?:the )?(?:free |local )?brain)$/.test(low)){
      if(API&&API.ollamaPull)API.ollamaPull(/bigger|larger|grow|increase|upgrade/.test(low)?'llama3.1:8b':'qwen2.5:1.5b').then(report).catch(failure);
      return true;
    }
    // Close only the named app. Preserve the existing "close everything" command.
    var closeApp = low.match(/^(?:please )?(?:close|hide|remove) (?:the )?(.+?)(?: (?:panel|app))?[.?!]*$/);
    if (closeApp) {
      var closeKey=closeApp[1].trim().replace(/\s+/g,'-');
      if (Object.prototype.hasOwnProperty.call(panels,closeKey)) {
        closeInsidePanel(closeKey);
        speak('Closed '+closeApp[1]+'.'); return true;
      }
      if (Object.prototype.hasOwnProperty.call(APP_URLS,closeKey)) {
        speak('That panel is already closed.'); return true;
      }
    }
    // v2.15 close/clear FIRST: "close rise" must close, not rise again.
    if(/\b(close|hide|clear|empty|remove)\b[^.]*\b(it|that|this|thing|screen|everything|all|rise|hologram|workspace|panels?|popups?|cards?|tiktok)\b/.test(low)
       ||/^(jarvis[ ,]*)?(close it|clear( the)? screen|go back( to normal)?|back to normal|normal mode)[.!]?$/.test(low)){
      if(/^(close|clear|hide) (everything|all)$/.test(low) && API && API.closeSecond){
        secondActive=false;API.closeSecond().catch(function(){});
      }
      clearEverything(); speak('Closed.'); return true;
    }
    // ===== v2.17 owner self-change + multi-panel (Jarvis does it himself) =====
    if(/^(?:undo|undo (?:that|last change)|put it back|change it back)$/.test(low)){
      if(!API||!API.selfChange){speak('Undo is unavailable.');return true;}
      API.selfChange({kind:'undo'}).then(function(r){
        if(r && r.ok && r.kind==='layout'){
          var bk=JSON.parse(localStorage.getItem('jarvisSelfBackup')||'null');
          if(bk&&bk.layout){
            localStorage.setItem('jarvisPanelLayout',JSON.stringify(bk.layout));
            Object.keys(panels).forEach(function(k){if(bk.layout[k]){Object.assign(panels[k],bk.layout[k]);applyPanelGeom(panels[k]);}});
          }
        }
        if(r&&r.state)applyState(r.state);report(r);
      }).catch(failure);
      return true;
    }
    var mv=low.match(/\bmove\b[^.]*\b(left|right|top|bottom|center|middle)\b/);
    if(mv){ var mk=movePanel(low,mv[1]==='middle'?'center':mv[1]);
      speak(mk?('Moved '+mk+' to the '+mv[1]+'.'):'Open a panel first, then tell me move left or right.'); return true; }
    if(/\b(make|change)\b[^.]*\b(smaller|bigger|larger)\b|\b(smaller|bigger) please\b/.test(low)){
      var rk=resizePanel(low,/bigger|larger/.test(low));
      speak(rk?('Done. '+rk+' is '+(/bigger|larger/.test(low)?'bigger':'smaller')+'.'):'Open a panel first, then say make it smaller.'); return true; }
    var col=low.match(/\bchange (?:your |the )?(?:color|colour) to (rose|pink|red|blue|white|green|purple|orange)\b/);
    if(col){var emb={pink:'rose',red:'rose'}[col[1]]||col[1];
      if(API&&API.selfChange)API.selfChange({kind:'theme',emblem:emb}).then(function(r){if(r.state)applyState(r.state);report(r);}).catch(failure);
      return true; }
    if(/\b(change yourself|fix yourself|change your (settings|layout|code))\b/.test(low)){
      // Known changes above already applied instantly. Save the owner's
      // request in Jarvis himself (backup kept); risky delete/buy/send ask.
      if(API&&API.selfChange)API.selfChange({kind:'request',text:t}).then(report).catch(failure);
      return true;
    }

    // ===== v2.18 research / family / learn / games / school / devices =====
    if(/\b(click|zoom|open|make big)\b[^.]*\b(middle|center|that one|chart)\b/.test(low)){
      speak(zoomMiddle()?'Zoomed. Say close everything to clear it.':'Nothing to zoom yet. Say research Meta Quest first.'); return true; }
    var ringM=low.replace(/\b(?:my |the )?lost phone\b/,'my phone').match(/\bring\b[^.]*\b(mom|dad|mother|father|brother|sister|my phone|the phone)\b/);
    if(ringM){ var rwho=ringM[1]==='mother'?'mom':ringM[1]==='father'?'dad':ringM[1];
      if(API&&API.familyRing)API.familyRing(rwho==='my phone'||rwho==='the phone'?'':rwho)
        .then(function(r){speak((r&&r.message)||'Ringing now.');}).catch(function(){speak('Ring did not start.');});
      else speak('Family ring is not ready. Open Settings, Family.');
      return true; }
    var mapM=low.match(/\b(?:find|show|open|search)\b[^.]*\b(?:on the map|map of|address of)\s+(.+?)[.!?]?$/)||
             low.match(/\b(?:find|show|open|search(?: for)?|where is)\s+(.+?)\s+on the map[.!?]?$/);
    if (mapM && /^(?:my )?(?:mom|dad|mother|father|brother|sister)$/.test(mapM[1])) mapM=null;
    if(mapM){ var place=mapM[1].trim(); enterPanelMode();
      openInsidePanel('map','https://www.google.com/maps?q='+encodeURIComponent(place),'horizontal');
      var mp=findPanel('map'); if(mp){mp.w=Math.min(innerWidth-80,900);mp.h=Math.min(innerHeight-120,640);mp.x=40;mp.y=54;applyPanelGeom(mp);}
      speak('Here is '+place+' on the big map, sir. Say close everything to clear it.'); return true; }
    var track=low.match(/\b(?:track|find|where is|locate|show|map)\b[^.]*\b(mom|dad|mother|father|brother|sister)\b/);
    if(track){ trackFamily(track[1]==='mother'?'mom':track[1]==='father'?'dad':track[1]); return true; }
    var note=t.match(/^(?:learn that|learn this|remember(?: that)?)\s+(.+)$/i);
    if(note&&API&&API.selfChange){API.selfChange({kind:'learn',text:note[1]}).then(report).catch(failure);return true;}
    // Old jarvisLearnDaily flags are deliberately ignored. Only an explicit request learns.
    if(/^(?:learn|study)(?: new stuff| something new)?(?: today| daily| every day)?$/.test(low)){
      fetch('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=3').then(function(r){return r.json();})
        .then(function(j){
          var hit=(j.hits||[]).find(function(h){return h.title;});
          if(!hit||turn!==askSeq)return;
          return API.selfChange({kind:'learn',text:'Hacker News headline, '+new Date().toDateString()+': '+hit.title})
            .then(function(r){if(r.ok)r.message='I saved this headline. '+hit.title; report(r);});
        }).catch(failure);return true;
    }
    if(/^(?:upgrade yourself|update yourself|check for updates)$/.test(low)){
      if(API&&API.selfChange)API.selfChange({kind:'upgrade'}).then(report).catch(failure);
      return true;
    }
    if(/\b(online|multiplayer|ranked|grind|cheat|aimbot|auto aim)\b/.test(low)&&/\b(play|level|grind|fight|win|automate|cheat|aimbot)\b/.test(low)){
      speak('Automating online matches can get the account banned. I can help with settings or single-player practice.');return true;
    }
    var game=low.match(/^(?:open|play|start|launch|test|fly|practice|run)\b[^.]*\b(gta ?(?:5|v|five)|grand theft auto(?: v| five)?|war thunder|fortnite|roblox|minecraft)\b/);
    if(game && !/\bsettings\b/.test(low)){
      var gname=/war thunder/.test(low)?'War Thunder':/gta|grand theft/.test(low)?'Grand Theft Auto V':game[1];
      var practice=/\b(test|practice|single player|jet|flight)\b/.test(low);
      dockForExternal();
      if(API&&API.openGame)API.openGame(gname).then(function(r){
        if(turn!==askSeq)return;
        if(!r||!r.ok){report(r);return;}
        speak('Launch requested for '+gname+'.');
        if(practice && API.computerTask){
          // Look at the menu only on an explicit request for practice. A slow launcher
          // or an online match is never evidence that the requested menu is ready.
          setTimeout(function(){
            if(turn!==askSeq)return;
            var mode=gname==='War Thunder'?'Test Flight for the selected jet':'Story Mode or offline practice';
            API.computerTask('In '+gname+' only, open '+mode+'. Use only a verified game menu. Stop if the launcher or a match is visible.').then(report).catch(failure);
          },3200);
        }
      }).catch(failure);
      return true;
    }
    if(/^(?:help with |start |open )?(?:test (?:a |the )?jet|test flight|single player|practice flight|game settings)(?: mode)?$/.test(low)||
       /^(?:open|adjust|change|set up|fix) .*(?:gta|war thunder|game).*settings/.test(low)){
      dockForExternal();
      if(API&&API.computerTask)API.computerTask('Only in a clearly visible game menu, help with '+low+'. Stop before going online.').then(report).catch(failure);
      return true;
    }
    if(/\b(submit|hand in|turn in)\b/.test(low)&&/\b(work|assignment|essay|homework|test|exam|canvas|school|quiz)\b/.test(low)){
      speak('I can review the work with you. You submit it yourself.');return true;
    }
    if(/^(?:open|launch|start|sign in to) (?:my )?(canvas|clever|school portal)\b/.test(low)){
      var canvas=/canvas/.test(low);
      openInsidePanel(canvas?'canvas':'clever',canvas?'https://canvas.instructure.com/login/canvas':'https://clever.com/login','horizontal');
      speak('Sign in yourself. I never see or save your password. I can help you study, and I will not submit graded work for you.');return true;
    }
    if(/^(?:open|launch|start) (?:microsoft )?(word|power ?point)\b/.test(low)){
      if(API&&API.openApp)API.openApp(/word/.test(low)?'Word':'PowerPoint').then(report).catch(failure);
      return true;
    }
    if(/\b(homework|school work|essay|power ?point|word document)\b/.test(low))return false;
    if(/\b(find|detect|scan|connect)\b[^.]*\b(all )?(my )?(devices|house|home|everything)\b/.test(low)){
      speak('Scanning your house devices now: monitors, Wi-Fi, headset, LED.');
      var parts=[];
      var done=function(){if(turn===askSeq)speak(parts.join(' ')||'Scan finished.');};
      var jobs=[];
      if(API&&API.getDisplays)jobs.push(API.getDisplays(false).then(function(r){parts.push('You have '+(((r&&r.displays)||[]).length)+' screen(s).');}).catch(function(){}));
      if(API&&API.scanWifi)jobs.push(API.scanWifi().then(function(r){
        var devs=(r&&r.devices)||[];
        var names=devs.slice(0,8).map(function(d){return d.name||d.vendor||d.ip;});
        parts.push('Wi-Fi devices found: '+devs.length+(names.length?(' — '+names.join(', ')+'.'):'.'));
        if(devs.some(function(d){return d.isRoku;}))parts.push('Roku found.');
        if(devs.some(function(d){return d.isPS4;}))parts.push('PS4 found.');
        if(devs.some(function(d){return d.isFireStick;}))parts.push('Fire Stick found.');
      }).catch(function(){parts.push('Wi-Fi scan did not answer.');}));
      if(API&&API.flipperStatus)jobs.push(API.flipperStatus().then(function(r){if(r.connected)parts.push('Flipper connected.');}).catch(function(){}));
      if(typeof micStream!=='undefined'&&micStream && micStream.getAudioTracks()[0])parts.push('Mic: '+micStream.getAudioTracks()[0].label+'.');
      Promise.all(jobs).then(done);
      return true; }
    var research=low.match(/^(?:research|look up|show me everything about|show research (?:on|about))\s+(.+?)[.!?]?$/);
    if(research&&!/^(?:up|today|the date|today's date|my (?:screen|monitor)s?)$/i.test(research[1]) &&
       !/\b(time|weather|news today|your name)\b/.test(research[1])){
      var rtopic=research[1].replace(/\b(please|for me)\b/g,'').trim();
      showResearch(rtopic);
      speak('Looking up '+rtopic+'.');
      return true; }
    // Open MULTIPLE apps at the same time: "open TikTok, Instagram and YouTube"
    if(/^open\b/.test(low)&&!/\b(app|windows|laptop|computer|pc|real|roku|fire tv|fire ?stick)\b/.test(low)){
      var known=['tiktok','instagram','youtube','spotify','twitch','discord','whatsapp','telegram','github','shopify','facebook','netflix','gmail','google'];
      var found=known.filter(function(k){return new RegExp('\\b'+k+'\\b').test(low);});
      if(found.length>=2){ openManyPanels(found);
        speak('Opening '+found.join(' and ')+'.'); return true; }
      if(found.length===1&&found[0]!=='netflix'){ // open <app> = panel on screen; 'open <app> app/windows' = real app
        openInsidePanel(found[0]); speak('Opening '+found[0]+'.');return true; }
    }
    var topic=low.match(/^(?:(?:show me |open |get )?(?:news|headlines) (?:about|on|for|at|from)|what happened at) (.+?)[.!?]?$/);
    if(topic&&!/today/.test(topic[1])){ showResearch(topic[1].trim());
      speak('Looking up '+topic[1].trim()+'.');return true; }
    // TikTok ON SCREEN: vertical rectangle inside Jarvis + voice scroll.
    if(/^(?:scroll|swipe) (?:\w+ )?(?:down|up)\b/.test(low)||/^(?:next|previous|prev|last) video\b/.test(low)){
      var dir=/\b(up|previous|prev|last)\b/.test(low)?-1:1;
      if(Object.keys(panels).length){
        speak(scrollInsidePanel(dir,low)?(dir>0?'Next.':'Back.'):'That panel is still loading.');return true;
      }
      if(/tiktok/.test(low)){ openInsidePanel('tiktok');
        speak('Scrolling TikTok.');
        setTimeout(function(){scrollInsidePanel(dir);},3500); return true; }
      return false;
    }
    if(/^open\b[^.]*\btiktok\b/.test(low)&&!/\b(roku|fire tv|fire ?stick)\b/.test(low)){
      if(/\b(app|windows|laptop|computer|pc|real)\b/.test(low)){
        // Real TikTok app on Windows (not the inside panel).
        if(API&&API.openApp){dockForExternal();API.openApp('TikTok').then(report).catch(failure);}
        else speak('I cannot open the Windows app here.');return true;
      }
      openInsidePanel('tiktok');
      speak('Opening TikTok.');
      return true;
    }
    // Rise is an explicit command.
    if(/^(?:jarvis )?(?:rise|wake up)(?: (?:and |then )?(?:go home|close|turn off|home).*| please)?$/.test(low)){
      riseShow('human','Jarvis');
      var wantsTv=/\b(close|turn off|home)\b[^.]*\b(tv|roku)\b|\b(tv|roku)\b[^.]*\b(close|home)\b/.test(low);
      speak(wantsTv?'Rising. Then Roku home.':'Rising.');
      if(wantsTv&&API&&API.rokuControl){ setTimeout(function(){ API.rokuControl({key:'Home'}).then(function(res){ showReply((res&&res.message)||'Roku home.','Roku'); }).catch(function(){}); },1200); }
      return true;
    }
    if(/\b(close|go home|home screen)\b[^.]*\b(tv|roku)\b|\b(tv|roku)\b[^.]*\b(close|home)\b/.test(low)&&API&&API.rokuControl){
      API.rokuControl({key:'Home'}).then(function(res){ var m=(res&&res.message)||'Roku home.'; showReply(m,'Roku'); speak(m); }).catch(function(){speak('The Roku did not answer.');});
      return true;
    }
    if(/^(jarvis[ ,]*)?(rise|wake up|human( mode| form)?)[.!]?$/.test(low)||/\bjarvis rise\b/.test(low)){
      riseShow('human','Jarvis'); speak('Rising.'); return true;
    }
    if(/\b(go back to normal|back to normal|normal mode|close hologram|hide hologram)\b/.test(low)){
      clearEverything();
      speak('Back to normal.'); return true;
    }
    if(/\b(connect|find|scan|open|control)\b[^.]*\b(playstation ?4|ps ?4)\b/.test(low)||/\bps ?4\b[^.]*\bconnect\b/.test(low)){
      speak('Scanning your Wi-Fi for the PlayStation 4.');
      if(API&&API.connectDevice)API.connectDevice({kind:'ps4'}).then(function(r){speak((r&&r.message)||'I could not find the PS4.');}).catch(function(){speak('PS4 scan failed.');});
      return true;
    }
    if(/\b(fire ?stick|fire tv)\b/.test(low)&&/\b(home|close|connect|open|find|scan|netflix)\b/.test(low)){
      var fa=/netflix/.test(low)?'netflix':/\b(home|close)\b/.test(low)?'home':'connect';
      speak(fa==='netflix'?'Opening Netflix on the Fire Stick.':fa==='home'?'Fire Stick home.':'Scanning for your Fire Stick.');
      if(API&&API.connectDevice)API.connectDevice({kind:'firestick',action:fa}).then(function(r){speak((r&&r.message)||'Fire Stick did not answer.');}).catch(function(){speak('Fire Stick scan failed.');});
      return true;
    }
    if(/^(open|play)\b[^.]*\bnetflix\b/.test(low)&&!/inside|jarvis/.test(low)&&API&&API.rokuControl){
      API.rokuControl({app:'netflix'}).then(function(r){speak(r&&r.ok?'Netflix is opening on the Roku TV.':((r&&r.result)||'Roku did not answer. Say scan my Wi-Fi.'));}).catch(function(){speak('Roku did not answer.');});
      return true;
    }
    if(/\b(news|headlines)\b/.test(low)&&/\b(what|show|today|give|tell|open)\b/.test(low)){
      showNews(); speak('Here are the latest Hacker News headlines.');return true;
    }
    var hl=low.match(/\bhighlight (?:the )?(.+?)[.!?]?$/);
    if(hl){highlightObject(hl[1].trim());return true;}
    var inside=low.match(/\bopen (.+?) (?:inside|in) (?:jarvis|the app|here|this screen)\b/)||low.match(/\bopen (.+?) inside\b/);
    if(inside){var nm=inside[1].trim();openInsidePanel(nm);speak('Opening '+nm+' inside Jarvis.');return true;}
    var real=low.match(/\bopen (.+?) (?:on|in) (?:my )?(?:laptop|computer|pc|real app|windows)\b/);
    if(real&&API&&API.openTarget){API.openTarget(real[1].trim()).then(function(r){speak((r&&r.result)||'Done.');});return true;}
    // v2.12 Huw workspace: popups + clear workspace
    if(/\b(clear|close|hide|empty)\b[^.]*\b(workspace|panels|popups|cards)\b/.test(low)){
      hideInfo(); var nb=document.getElementById('newsPanels'); if(nb){nb.innerHTML='';nb.classList.remove('show');}
      clearEverything();
      speak('Workspace cleared.'); return true;
    }
    if(/\b(storage|hard drive|disk space|space left)\b/.test(low)&&API&&API.systemStats){
      API.systemStats().then(function(st){
        var m=(st&&st.diskFreeGb!=null)?('You have '+st.diskFreeGb+' gigabytes free of '+st.diskTotalGb+'.'):'I could not read the disk.';
        showCards([{head:'STORAGE',big:(st&&st.diskFreeGb!=null?st.diskFreeGb+' GB free':'—'),text:m}]); speak(m);
      }).catch(function(){speak('I could not read the disk.');});
      return true;
    }
    if(/\b(what time|the time|clock)\b/.test(low)){ showClock(); speak('It is '+fmtTime(new Date())+'.'); return true; }
    var pic=low.match(/\b(?:picture|photo|image) of (?:a |an |the )?(.+?)[.!?]?$/)||low.match(/\bshow me (?:a |an |the )?(cat|iron ?man|parrot|dog|spider[- ]?man)[.!?]?$/);
    if(pic){ var thing2=pic[1].trim(); riseShow('orb',thing2); hologramImage(thing2==='ironman'?'Iron Man':thing2);
      speak('Here is the '+thing2+'.'); return true; }
    var show=low.match(/^(?:show|make|rise|display|form|become|turn into|change into)(?: me)? (?:a |an |the )?(.+?)[.!?]?$/);
    if(!show && typeof rise!=='undefined'&&rise.on)show=low.match(/^(?:a |an |the )?(car|rocket|jet|plane|heart|phone|mask|human|robot|gun)$/);
    if(!show && typeof rise!=='undefined' && rise.on) show=low.match(/^(?:an? |the )([a-z][a-z -]{1,40})$/);
    if(show&&!/\b(time|date|weather|settings|skills|games|monitors?|screens?|display|model file|video|blender|computer|camera|devices|homework|my|how|essay)\b/.test(show[1])){
      var thing=show[1].replace(/\b(3d|hologram|please|out of particles)\b/g,'').trim();
      var kind=/\b(gun|pistol|rifle)\b/.test(thing)?'gun':/\bcar\b/.test(thing)?'car':/mask/.test(thing)?'mask':
        /heart/.test(thing)?'heart':/rocket/.test(thing)?'rocket':/phone/.test(thing)?'phone':/jet|plane/.test(thing)?'jet':
        /\b(human|person|man|robot)\b/.test(thing)?'human':'orb';
      if(kind==='orb' && !/^(?:rise|form|become|turn into|change into|display|show me (?:a |an |the ))/.test(low) && !rise.on)return false;
      riseShow(kind,thing); if(kind==='orb')hologramImage(thing);
      speak(kind==='orb'?'Looking for a picture of '+thing+'.':'Here is the '+thing+'.');return true;
    }
    if(/\b(close|hide) (?:the )?(panel|app panel|inside app)\b/.test(low)){
      var cp=findPanel(low); closeInsidePanel(cp?cp.key:null); speak('Closed.'); return true;
    }
    return false;
  }
  document.addEventListener('click',function(e){ // click a research card = zoom it big
    var story=e.target && e.target.getAttribute && e.target.getAttribute('data-story');
    if(story && /^\d+$/.test(story)){openInsidePanel('story','https://news.ycombinator.com/item?id='+story,'square');return;}
    var card=e.target&&e.target.closest?e.target.closest('.newsCard'):null;
    if(card){var was=card.classList.contains('zoomed');
      document.querySelectorAll('.newsCard.zoomed').forEach(function(c){c.classList.remove('zoomed');});
      if(!was)card.classList.add('zoomed');}
  });
  var btnMicRefresh=document.getElementById('btnMicRefresh');
  if(btnMicRefresh)btnMicRefresh.addEventListener('click',function(){rejectedMicId='';refreshMicList().then(function(){micNotice('Microphone list refreshed. Headset microphones are picked first; virtual inputs need a manual choice.');});});
  if(micSelect)micSelect.addEventListener('change',function(){
    var id=micSelect.value;
    if(id && !micInputs.some(function(m){return m.id===id && m.label;}))return;
    if(id===preferredMicId)return;
    preferredMicId=id;preferenceLoaded=true;rejectedMicId='';micError='';
    if(micTestMode)finishMicTest('Input changed. Test the new microphone.');
    stopMicStream();
    micNotice(autoListenWanted?'Switching input…':'Press Test microphone to check this input.');
    if(autoListenWanted)startAutoListen();else refreshMicList();
    var save=++micSaveSeq;
    if(API && API.saveMic)API.saveMic(id).then(function(saved){
      if(save===micSaveSeq && (!saved || saved.micId!==id))throw Error('Input save failed');
    }).catch(function(){if(save===micSaveSeq)micNotice('Using this input for this session only. Could not save the choice.','bad');});
  });
  // A display or camera change should not tear down a working microphone.
  if(navigator.mediaDevices && navigator.mediaDevices.addEventListener){
    var deviceTimer;
    navigator.mediaDevices.addEventListener('devicechange',function(){
      clearTimeout(deviceTimer);
      deviceTimer=setTimeout(function(){
        rejectedMicId='';
        refreshMicList().then(function(ok){
          if(!ok)return;
          if(micStarting && !micTestMode)stopMicStream();
          if(micTestMode && micRequestId && micRequestId!==selectedMicId)finishMicTest('Input changed. Test the new microphone.');
          else if(autoListenWanted && !micTestMode)startAutoListen();
        });
      },320);
    });
  }

  // v2.8: speak streamed answers sentence by sentence as they are
  // written, so talking starts fast instead of after the full reply.
  var streamSpoken = '', streamQueue = [], streamSpeaking = false, streamActive = false;
  function streamSpeakNext() {
    if(streamSpeaking){
      if(streamQueue.length===1)prefetchSpeech(streamQueue[0]);
      return;
    }
    var next = streamQueue.shift();
    if (!next) return;
    streamSpeaking = true;
    speak(next, function () { streamSpeaking = false; streamSpeakNext(); });
  }
  function streamFeed(fullText) {
    if (!streamActive) return;
    var full=String(fullText || '').trimStart();
    if (!full.startsWith(streamSpoken)) return;
    var rest=full.slice(streamSpoken.length);
    // A number ending in "." can still become a decimal when the next token arrives.
    var m=rest.match(/^([\s\S]*?[.!?]+["')\]]*)(?=\s|$)/);
    if (m && m[1].length===rest.length && /\d\.$/.test(m[1])) return;
    if (!m && rest.length>24) m=rest.match(/^([^,;]+[,;])(?=\s|$)/);
    if (m && m[1].trim().length>2) {
      streamSpoken+=m[1];
      streamQueue.push(m[1].trim()); streamSpeakNext();
    }
  }
  function streamFinish(fullText) {
    var full=String(fullText || '').trim(), rest=full;
    if(streamSpoken)rest=full.startsWith(streamSpoken)?full.slice(streamSpoken.length).trim():'';
    streamActive=false; streamSpoken='';
    if (rest) { streamQueue.push(rest); streamSpeakNext(); }
  }

  // One active voice. No sliders or picker. A direct request can change
  // the saved speaker without changing any of the other speech preferences.
  var maleVoiceIds=['am_michael','am_adam','am_echo','am_eric','am_liam','am_puck','am_fenrir','bm_daniel','bm_george','bm_lewis','bm_fable','am_onyx'];
  function changeSpeech(text,turn){
    var t=text.toLowerCase().replace(/[.!?]+$/,'').trim();
    var match=t.match(/^(?:(?:switch|change|set) (?:your |the )?voice to |use (?:the )?)([a-z]+)(?:'s)?(?: voice)?$/);
    var id=match && maleVoiceIds.find(function(v){return v.slice(3)===match[1];});
    if(id && /^use /.test(t) && !/ voice$/.test(t))return false;
    var speed=t.match(/^(?:speak|talk) (?:a (?:little|bit) )?(faster|slower|normally|at normal speed)$/);
    if(!id && !speed)return false;
    var rate=voiceCfg.rate;
    if(speed)rate=speed[1]==='faster'?Math.min(1.2,rate+.06):speed[1]==='slower'?Math.max(.90,rate-.06):1.06;
    var v={kokoroVoice:id||voiceCfg.kokoroVoice,rate:Math.round(rate*100)/100};
    if(!API || !API.saveVoice){speak('Speech settings are unavailable.');return true;}
    API.saveVoice(v).then(function(saved){
      if(!saved || !saved.voice)throw Error('No voice saved');
      Object.assign(voiceCfg,saved.voice);
      if(appState)appState.voice=saved.voice;
      if(turn===askSeq)speak(id?'I saved '+id.slice(3,4).toUpperCase()+id.slice(4)+' as my voice.':'How does this pace sound?');
    }).catch(function(){if(turn===askSeq)speak('I couldn’t save that change.');});
    return true;
  }
  var askSeq=0,secondActive=false;

  // Only the user's own direct requests may enter the existing control handlers.
  // Keep the original wording for the model, including mentions and quotations.
  function commandRequest(input){
    var line=String(input||'').trim().replace(/[’]/g,"'").replace(/\s+/g,' ');
    line=line.replace(/^(?:(?:hello|hey|hi|yo|good (?:morning|afternoon|evening)|bonjour|bonjou|hola)[,!.?\s]+)?jarvis[,!.?\s]+/i,'')
      .replace(/^(?:hello|hey|hi|yo|good (?:morning|afternoon|evening))[,!.?\s]+/i,'')
      .replace(/^(?:please[, ]+)?(?:(?:(?:can|could|would|will) you|i (?:need|want) you to|i'd like you to)[, ]+)?(?:please[, ]+)?/i,'')
      .replace(/[, ]+please[.!?]*$/i,'').trim();
    var t=line.toLowerCase().replace(/[.!?]+$/,'').trim();
    if(!t)return '';
    // Do not act on reported/quoted speech ("I said close X", "he told me to open Y").
    if(/^(?:i (?:said|told|asked|wanted)|he|she|they|we|my (?:friend|brother|sister|mom|dad|mother|father|wife|husband|son|daughter) (?:said|told|asked))\b/.test(t))return '';
    // Do not interpret instructions quoted for discussion as requests. Dictation,
    // saved notes and explicit messages still need their original text.
    if(/^(?:type |remember (?:that )?|learn (?:that|this) )/.test(t))return line;
    if(/^(?:stop|quiet|cancel|never mind)$/.test(t))return line;
    if(/^tell /.test(t)){
      var who=t.match(/^tell ([a-z0-9-]{3,41})\s+/);
      if(/^tell (?:my )?(?:brother|sister|friend) /.test(t) ||
        (who && typeof myFriends==='function' && myFriends().includes(who[1])))return line;
      return /^tell me (?:the )?(?:current time|time|date|news|headlines)(?: today| right now)?$/.test(t)?line:'';
    }
    if(/\b(?:do not|don't|dont|not|never|instead of|without|except|unless|whether|if i)\b/.test(t))return '';
    if(/^(?:show me )?what(?:'s| is) on my screen$/.test(t))return line;
    if(/^(?:is my flipper(?: zero)? connected|check (?:my )?flipper(?: zero)?|flipper(?: zero)? status|is (?:my )?ps ?4 connected)$/.test(t))return line;
    if(/^(?:show|teach|tell|give) (?:me |us )?(?:how|why|what|whether|an example|a story|a joke|the meaning)\b/.test(t))return '';
    if(/^(?:what (?:time is it|(?:is |s )?(?:the |today's )?(?:date|day|time|news|headlines))|what's (?:the |today's )?(?:date|time|news|headlines)|what (?:day|date) is (?:it|today))(?: today| now| right now)?$/.test(t))return line;
    if(/^(?:what(?:'s| is) on my (?:screen|wi-?fi|network)|what (?:do|should) i click|what do you see|is my (?:meta )?quest connected|how much (?:free )?(?:storage|disk space|space) (?:is left|do i have)(?: left)?|(?:what|which) (?:skills|games) (?:do (?:i|you) have|are installed)|(?:what|which|how many) (?:screens?|monitors?|displays?|tvs?) (?:do i have|are connected|(?:can )?you see)|where is (?:my )?(?:mom|dad|father|mother|brother|sister))$/.test(t))return line;
    if(/^(?:where is .+ on the map|what(?:'s| is) the weather\b.*|what are (?:your skills|my monitors|the headlines)|news (?:about|on|for) .+)$/.test(t))return line;
    if(/^(?:rise|wake up|human (?:form|mode)|my games|monitor names?|skills?|next video|previous video|(?:family )?qr(?: code)?|bigger brain|game settings|test flight|test jet|practice flight|single player|come back|full screen|back to normal|normal mode|go back to normal|camera off|lights? (?:on|off)|brighter|dimmer|smaller please|bigger please|blueprint|wireframe|solid colou?r|transparent|start spinning|stop spinning|spin again|clock|today's date)$/.test(t))return line;
    if(typeof rise!=='undefined' && rise.on && /^(?:an? |the )?(?:car|rocket|jet|plane|heart|phone|mask|human|robot|gun)$/.test(t))return line;
    if(/^(?:(?:roku|tv|fire ?stick|fire tv) (?:home|open|volume|pause|play|mute|back|power|close|connect|netflix)|ps ?4 connect|(?:gta ?(?:v|5|five)|war thunder) (?:test|single player)|(?:after|in) .{1,24} (?:please )?call me|(?:left|right)[- ]?click|led|computer agent|use my (?:computer|laptop) to|do this on my (?:computer|laptop)|sign in to|look at (?:this|my screen)|see my screen|use the camera|use (?:the )?\w+ voice|(?:run|use) skill|go home|go to (?:the )?background|home screen)\b/.test(t))return line;
    if(/^(?:call my phone|call me(?: on (?:my phone|telegram|whatsapp))?(?: in .*)?|cancel (?:the )?call|talk (?:a little |a bit )?(?:faster|slower|normally|at normal speed))$/.test(t))return line;
    if(/^(?:open up about|open (?:source|ended|your mind)|open (?:tiktok|youtube) (?:is|was|means)|play (?:a role|a part|along|devil's advocate)|change (?:the )?(?:subject|topic)|switch (?:the )?topic|press (?:release|conference)|make (?:a story|a joke|me laugh)|show (?:that|why|how)|move on|start (?:a )?conversation)\b/.test(t))return '';
    if(/^(?:open|close|launch|start|play|pause|resume|activate|show|display|put|send|place|load|replace|change|swap|adjust|resize|zoom|spin|stop|turn|switch|shut|hide|clear|empty|remove|scroll|swipe|move|press|hit|click|highlight|ring|find|locate|track|map|search|check|scan|detect|control|connect|set|setup|install|download|upgrade|update|fix|undo|learn|study|sign|run|test|fly|practice|research|look up|record|mute|volume|power|rise|wake up|form|become|speak|make|create|build|design|submit|hand in|turn in|list|give me|get|go hide|minimi[sz]e)\b/.test(t))return line;
    return '';
  }

  function askJarvis(rawText, speechEndedAt) {
    var text = String(rawText || '').trim();
    if (!text) return;
    if (busy || speaking || streamActive || streamSpeaking) stopSpeakingNow();
    else if(API && API.cancelTurn)API.cancelTurn(askSeq);
    var myAsk=++askSeq;
    if(!Number.isFinite(speechEndedAt))speechEndedAt=0;
    voiceDeadline=(speechEndedAt || Date.now())+4700;
    if (/^(?:stop|stop talking|quiet|cancel|never mind)[.!?]*$/i.test(text)) {
      if(API && API.cancelTurn)API.cancelTurn(myAsk);
      window.jarvisState.set('idle'); return;
    }
    var original=text;
    // Guaranteed local greeting: "hello", "hi", "hey", "good morning" etc.
    // always get a short, human answer — never "Sorry, I missed that" —
    // even when the free brain is slow or unreachable.
    var hello = /^(?:hi|hey|hello|yo|good (?:morning|afternoon|evening)|howdy)[\s,!?]*(?:jarvis)?[\s,!?]*(?:how are you|how.s it going|what.s up)?[.!?]*$/i.test(original);
    if (hello) {
      var greet = 'Hello' + addr() + '. I am doing well, thanks. How about you?';
      showReply(greet); speak(greet); return;
    }
    text=commandRequest(original);
    if(!text)return converse(original,myAsk);
    if(/^(?:stop|stop talking|quiet|cancel|never mind)[.!?]*$/i.test(text)){
      window.jarvisState.set('idle');return;
    }
    if(changeSpeech(text,myAsk) || riseCommand(text)){busy=false;return;}
    hideInfo();

    // "remember X" — saved locally, no AI needed
    var rem = text.match(/^remember\s+(.+)/i);
    if (rem) {
      var fact = rem[1].trim();
      if (API) {
        API.addFact(fact).then(function (s) { if (s) applyState(s); });
      }
      showReply('Remembered: ' + fact, 'Memory');
      speak('I will remember that' + addr() + '.');
      return;
    }
    // v2.5.1 free call: "call me" rings his other Jarvis (Friends
    // Talk) or opens WhatsApp/Telegram. No Google Voice popup.
    // (Before the name saver, so "call my phone" is not saved as a name.)

    // v2.8: "call me in 5 minutes" / "after five minutes call me" —
    // voice only, no Settings buttons. Rings WhatsApp/Telegram/other
    // Jarvis free; honest: Jarvis must stay open, no real phone line.
    var callIn = text.match(/call me(?: on (whatsapp|telegram))? in (\d{1,3}|one|two|three|four|five|ten|fifteen|twenty|thirty) (minute|minutes|min|second|seconds)/i) ||
      text.match(/(?:after|in) (\d{1,3}|one|two|three|four|five|ten|fifteen|twenty|thirty) (minute|minutes|min) (?:please )?call me(?: on (whatsapp|telegram))?/i);
    if (/cancel (the )?call/i.test(text) && window._callTimer) {
      clearTimeout(window._callTimer); window._callTimer = null;
      speak('Okay, call cancelled.'); return;
    }
    if (callIn) {
      var words = { one:1, two:2, three:3, four:4, five:5, ten:10, fifteen:15, twenty:20, thirty:30 };
      var svc2 = /telegram/i.test(text) ? 'telegram' : (/whatsapp/i.test(text) ? 'whatsapp' : '');
      var amtRaw = callIn[2] && /^(\d+|one|two|three|four|five|ten|fifteen|twenty|thirty)$/i.test(callIn[2]) ? callIn[2] : callIn[1];
      var amt = words[String(amtRaw).toLowerCase()] || parseInt(amtRaw, 10) || 5;
      var isSec = /second/i.test(text);
      var ms = amt * (isSec ? 1000 : 60000);
      if (window._callTimer) clearTimeout(window._callTimer);
      window._callTimer = setTimeout(function () {
        window._callTimer = null;
        if (svc2 && API && API.callApp) {
          API.callApp(svc2).then(function (res) {
            var m = (res && res.message) || 'Calling you now.';
            showReply(m, 'Call me'); speak(m);
          }).catch(function () { speak('The call app could not be opened.'); });
        } else callMeFree();
      }, ms);
      var cm = 'Okay. I will call you in ' + amt + ' ' + (isSec ? 'seconds' : 'minutes') +
        (svc2 ? ' on ' + svc2 : '') + '. Keep Jarvis open. Say cancel call to stop it.';
      showReply(cm, 'Call me'); speak(cm);
      return;
    }
    if (/^call me( on my phone)?[.!]?$/i.test(text) || /\bcall my phone\b/i.test(text)) {
      callMeFree();
      return;
    }
    if (/\bcall me on (whatsapp|telegram)\b/i.test(text)) {
      var callSvc = /telegram/i.test(text) ? 'telegram' : 'whatsapp';
      if (API && API.callApp) {
        API.callApp(callSvc).then(function (res) {
          var m = (res && res.message) || 'Done.';
          showReply(m, 'Call me'); speak(m);
        }).catch(function () { speak('The call app could not be opened.'); });
      }
      return;
    }
    if (/\b(open|launch|start)\b[^.]*\bgoogle voice\b/i.test(text)) {
      if (API && API.openGoogleVoice) {
        API.openGoogleVoice().then(function (res) {
          var m = (res && res.message) || 'Google Voice is open' + addr() + '.';
          showReply(m, 'Phone'); speak(m);
        }).catch(function () { speak('Google Voice could not be opened' + addr() + '.'); });
      }
      return;
    }
    // v2.6 skills: "what skills do you have" / "skill <words>"
    if (/\b(what|which|list|show)\b[^.]*\bskills?\b/i.test(text) ||
        /^skills?[.!?]?$/i.test(text)) {
      var groups = {};
      SKILLS.forEach(function (s2) { groups[s2.group] = (groups[s2.group] || 0) + 1; });
      var gLines = Object.keys(groups).map(function (g) { return g + ': ' + groups[g]; }).join(' · ');
      var sm2 = 'I have ' + SKILLS.length + ' real skills right now. ' + gLines +
        '. Open Settings, Skills, search one and tap it. More skills every update.';
      showReply(sm2, 'Skills'); speak(sm2);
      return;
    }
    var skillRun = text.match(/^(?:use|run) skill\s+(.+)/i);
    if (skillRun) {
      var foundSkill = matchSkill(skillRun[1]);
      if (foundSkill) {
        showReply('Skill: ' + foundSkill.name + ' — ' + foundSkill.does, 'Skills');
        askJarvis(foundSkill.example);
      } else {
        var noSkill = 'I do not have that skill yet. Say "what skills do you have" or search Settings, Skills.';
        showReply(noSkill, 'Skills'); speak(noSkill);
      }
      return;
    }
    // v2.6 Blender 3D Maker: "make a detailed 3D car in Blender"
    var blenderMatch = text.match(/\b(?:make|create|build|give me)\b[^.]*\b(?:detailed\s+)?(?:3d\s+)?(car|robot|house|rocket|chair|table)\b/i);
    if (blenderMatch && /\b(blender|detailed|3d)\b/i.test(text) &&
        !/^\s*(show|open|see)\b/i.test(text)) {
      makeBlender3d(blenderMatch[1].toLowerCase(), !/\b(second|other|small) (screen|monitor)\b/i.test(text));
      return;
    }
    if (/\bopen blender\b/i.test(text)) {
      if (API && API.openBlender) {
        API.openBlender().then(function (res) {
          var m = (res && res.message) || 'Done.';
          showReply(m, 'Blender'); speak(m);
        }).catch(function () { speak('Blender could not be opened.'); });
      } else speak('Blender is not available in this preview.');
      return;
    }
    // v2.5.1 screen vision: only when he asks, picture never saved.
    if (/\b(see|look at|check) my screen\b/i.test(text) ||
        /\bwhat (do|should) i click\b/i.test(text) ||
        /\bwhat('s| is) on my screen\b/i.test(text)) {
      seeMyScreen(text);
      return;
    }
    if (/\b(come back|full screen|back to normal|go back to normal)\b/i.test(text) && !/rise/i.test(text)) {
      externalDocked = false; setMini(false); speak('I am back.'); return;
    }
    // v2.14 computer-use agent: see screen, mouse/keyboard, verify, repeat
    var agentMatch = text.match(/^(?:jarvis[, ]*)?(?:use my (?:computer|laptop) to|do this on my (?:computer|laptop)[: ]*|computer agent[: ]*|set up (.+?) settings(?: for me)?|fix (.+?) settings(?: for me)?)\s*(.*)$/i);
    if (agentMatch && API && API.computerTask) {
      var task = agentMatch[1] ? ('Set up ' + agentMatch[1] + ' settings ' + (agentMatch[3]||'')) :
                 agentMatch[2] ? ('Fix ' + agentMatch[2] + ' settings ' + (agentMatch[3]||'')) : (agentMatch[3]||text);
      dockForExternal(); speak('Working on it. I will look at your screen and do it step by step.');
      API.computerTask(task).then(function(r){ if(myAsk===askSeq)speak((r&&(r.message||r.result))||'Done.'); })
        .catch(function(){ speak('Computer task failed.'); });
      return;
    }
    // v2.14 mouse left/right click control (fast, honest anti-cheat)
    var clickMatch = text.match(/^(left|right)[- ]?click(?:\s+(?:at|on))?(?:\s+(\d{1,5})[,x ]+(\d{1,5}))?[.!?]?$/i);
    if (clickMatch && API && API.mouseClick) {
      dockForExternal();
      API.mouseClick(Number(clickMatch[2]||0), Number(clickMatch[3]||0), clickMatch[1].toLowerCase())
        .then(function(r){ speak((r&&r.result)||'Clicked. Online games may ban auto-clicking, so I will not cheat in them.'); })
        .catch(function(){ speak('Click failed.'); });
      return;
    }
    // v2.5.1 games: list + open (no takeover yet, honest).
    if (/\b(what|which|list|show)\b[^.]*\bgames?\b[^.]*\b(have|installed|got)\b/i.test(text) ||
        /\bmy games\b/i.test(text)) {
      scanGames(true);
      return;
    }
    var playMatch = text.match(/^play\s+(.+)/i) || text.match(/^open game\s+(.+)/i);
    if (playMatch) { openGameByName(playMatch[1].replace(/[.!?]+$/, '').trim()); return; }
    // v2.5.1 Shopify shirt design.
    var shirtMatch = text.match(/\bdesign (?:me )?a (?:shirt|t-?shirt|hoodie|product)\b\s*(?:for|about|with)?\s*(.*)/i);
    if (shirtMatch) { designShirt(shirtMatch[1].replace(/[.!?]+$/, '').trim()); return; }
    if (/\bconnect\b[^.]*\b(meta quest|quest 3s?|quest)\b/i.test(text) ||
        /\bis my (meta )?quest connected\b/i.test(text)) {
      connectQuest(true);
      return;
    }
    // v2.4.2 LED via Flipper IR: "turn LED on/off", "LED red",
    // "brighter/dimmer" (only when LED/light is mentioned, or bare
    // brighter/dimmer which almost always means the light).
    var ledAction = null;
    if (/^(?:turn|set|switch|make|change|led|lights?)\b/i.test(text) && /\b(led|lights?)\b/i.test(text)) {
      if (/\b(off|turn off|shut off)\b/i.test(text)) ledAction = 'off';
      else if (/\b(on|turn on)\b/i.test(text)) ledAction = 'on';
      else if (/\bred\b/i.test(text)) ledAction = 'red';
      else if (/\bgreen\b/i.test(text)) ledAction = 'green';
      else if (/\bblue\b/i.test(text)) ledAction = 'blue';
      else if (/\bwhite\b/i.test(text)) ledAction = 'white';
      else if (/\b(bright|brighter)\b/i.test(text)) ledAction = 'bright';
      else if (/\b(dim|dimmer|darker)\b/i.test(text)) ledAction = 'dim';
    } else if (/^\s*(brighter|dimmer)[.!]?\s*$/i.test(text)) {
      ledAction = /brighter/i.test(text) ? 'bright' : 'dim';
    }
    if (ledAction) {
      if (API && API.ledFlipper) {
        showAction('Sending LED signal through Flipper…');
        API.ledFlipper(ledAction).then(function (res) {
          var m = (res && res.result) || 'Done' + addr() + '.';
          showReply(m, 'LED light'); speak(m);
        }).catch(function () { speak('The LED signal could not be sent' + addr() + '.'); });
      } else speak('LED control is not available in this preview' + addr() + '.');
      return;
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

    // ---- v2.5 direct commands (instant, no AI key needed) ----
    // Monitors / TV names
    if (/\b(what|which|how many)\b[^.]*\b(monitors?|screens?|tvs?|displays?)\b/i.test(text) ||
        /\bmonitor names?\b/i.test(text)) {
      if (API && API.getDisplays) {
        API.getDisplays(false).then(function (r) {
          var list = (r && r.displays) || [];
          var lines = list.map(function (d) {
            return 'Monitor ' + d.index + ': ' + (d.name || 'name not given by Windows') +
              ' — ' + d.width + 'x' + d.height + (d.primary ? ' (main)' : ' (second)');
          });
          var m = list.length
            ? 'You have ' + list.length + ' screen' + (list.length === 1 ? '' : 's') + '. ' + lines.join('. ') + '.'
            : 'I could not see any monitors.';
          showReply(m, 'Monitors'); speak(m);
          refreshDisplaysInfo();
        }).catch(function () { speak('I could not check the monitors.'); });
      } else speak('Monitor check is not available in this preview.');
      return;
    }
    // Wi-Fi scan
    if (/\bscan\b[^.]*\b(wi-?fi|network|devices)\b/i.test(text) ||
        /\bwhat('s| is) on my (wi-?fi|network)\b/i.test(text)) {
      runWifiScan(true);
      return;
    }
    if (/\bopen\b[^.]*\brouter\b/i.test(text)) {
      if (API && API.openRouter) {
        API.openRouter().then(function (res) {
          var m = (res && res.message) || 'Router page is open.';
          showReply(m, 'Router'); speak('Router page is open. If it asks for a password, type it yourself.');
        }).catch(function () { speak('The router page could not be opened.'); });
      }
      return;
    }
    // Roku control
    var rokuAppMatch = text.match(/\bopen\s+(youtube|netflix|hulu|disney\+?|spotify|twitch|plex|prime video|apple tv|peacock|max)\b[^.]*\broku\b/i) ||
      text.match(/\broku\b[^.]*\bopen\s+(youtube|netflix|hulu|disney\+?|spotify|twitch|plex|prime video|apple tv|peacock|max)\b/i);
    if (rokuAppMatch && API && API.rokuControl) {
      API.rokuControl({ app: rokuAppMatch[1].toLowerCase() }).then(function (res) {
        var m = (res && res.result) || 'Done.';
        if (res && !res.ok && /No Roku IP/.test(m)) m += ' Say "scan my Wi-Fi" and I will find it.';
        showReply(m, 'Roku'); speak(m);
      }).catch(function () { speak('The Roku did not answer. Say scan my Wi-Fi to find it.'); });
      return;
    }
    if (/\broku\b/i.test(text) && API && API.rokuControl) {
      var rokuKey = null;
      if (/\b(pause|play|resume)\b/i.test(text)) rokuKey = 'Play';
      else if (/\bhome\b/i.test(text)) rokuKey = 'Home';
      else if (/\bback\b/i.test(text)) rokuKey = 'Back';
      else if (/volume up|louder/i.test(text)) rokuKey = 'VolumeUp';
      else if (/volume down|quieter/i.test(text)) rokuKey = 'VolumeDown';
      else if (/\bmute\b/i.test(text)) rokuKey = 'VolumeMute';
      else if (/\bpower off|turn off\b/i.test(text)) rokuKey = 'PowerOff';
      else if (/\bpower on|turn on\b/i.test(text)) rokuKey = 'PowerOn';
      if (rokuKey) {
        API.rokuControl({ key: rokuKey }).then(function (res) {
          var m = (res && res.result) || 'Done.';
          if (res && !res.ok && /No Roku IP/.test(m)) m += ' Say "scan my Wi-Fi" and I will find it.';
          showReply(m, 'Roku'); speak(m);
        }).catch(function () { speak('The Roku did not answer.'); });
        return;
      }
    }
    // Video clips
    if (/\bstop recording\b/i.test(text)) {
      if (clipRecorder && clipRecorder.state === 'recording') { clipRecorder.stop(); speak('Stopping the recording.'); }
      else speak('Nothing is recording right now.');
      return;
    }
    var clipSec = text.match(/\brecord\b[^.]*?(\d{1,3})\s*(seconds?|secs?)\b/i);
    if (/\b(record|make)\b[^.]*\b(clip|screen recording)\b/i.test(text) || clipSec) {
      recordScreenClip(clipSec ? Math.max(3, Math.min(120, parseInt(clipSec[1], 10))) : 10);
      return;
    }
    var videoMatch = text.match(/\bmake (?:me )?a video (?:about|of|for)?\s*(.+)/i);
    if (videoMatch) { makeSlideshowVideo(videoMatch[1].replace(/[.!?]+$/, '')); return; }
    if (/\bmake (?:me )?a video\b/i.test(text)) { makeSlideshowVideo('My video'); return; }
    // Background / tray
    if (/\b(go to (the )?background|minimi[sz]e|hide yourself|go hide)\b/i.test(text)) {
      if (API && API.minimizeTray) {
        speak('Going to the background. I am still listening — click my icon near the clock to bring me back.');
        setTimeout(function () { API.minimizeTray(); }, 900);
      } else speak('Background mode is not available in this preview.');
      return;
    }
    // Second screen: opens ONLY when he asks. Never by itself.
    if (/\b(open|show|turn on)\b[^.]*\b(second|small|other) (screen|monitor)\b/i.test(text) &&
        !/\b(3d|model|car|robot|heart|house|jet|plane)\b/i.test(text)) {
      if (API && API.openSecond) {
        API.openSecond().then(function (res) {
          var m = (res && res.message) || 'Done.';
          showReply(m, 'Second screen'); speak(m);
        }).catch(function () { speak('The second screen did not answer.'); });
      } else speak('Second screen is not available in this preview.');
      return;
    }
    if (/\b(close|hide|turn off)\b[^.]*\b(second|small|other) (screen|monitor)\b/i.test(text)) {
      if (API && API.closeSecond) {
        API.closeSecond().then(function (res) {
          var m = (res && res.message) || 'Closed.';
          showReply(m, 'Second screen'); speak(m);
        }).catch(function () { speak('The second screen did not answer.'); });
      } else speak('Second screen is not available in this preview.');
      return;
    }
    // 3D routing: second screen vs big screen, samples, files
    var secondScreen = /\b(second|small|other) (screen|monitor)\b/i.test(text);
    var bigScreen = /\b(big|main) screen\b/i.test(text);
    var sampleMatch = text.match(/\b(car|robot|heart|house|jet|plane|airplane)\b/i);
    var modelPathMatch25 = text.match(/([\w:\\/ .-]+\.(?:stl|obj|glb|gltf))\s*$/i);
    if ((secondScreen || bigScreen) && /^(?:show|open|send|make|put|display|load|launch|move|place|give)\b/i.test(text) && /\b(3d|model|car|robot|heart|house|jet|plane|airplane)\b/i.test(text)) {
      if (bigScreen) {
        if (modelPathMatch25) openViewerWithPath(modelPathMatch25[1].trim());
        else if (sampleMatch) { showSampleModel(sampleMatch[1].toLowerCase()); speak('Here it is on the big screen.'); }
        else { openViewer(); speak('The 3D viewer is open on the big screen.'); }
        return;
      }
      if (API && API.secondModel) {
        var payload = sampleMatch ? { sample: sampleMatch[1].toLowerCase() } : { sample: 'robot' };
        var sendSecond = function (pl) {
          pl.explicit=true;API.secondModel(pl).then(function (res) {
            var m = (res && res.message) || 'Done.';
            showReply(m, 'Second screen'); speak(m);
          }).catch(function () { speak('The second screen did not answer.'); });
        };
        if (modelPathMatch25 && API.readModel) {
          API.readModel(modelPathMatch25[1].trim()).then(function (res) {
            if (!res || res.error) { speak((res && res.error) || 'That model file could not be opened.'); return; }
            sendSecond({ name: res.name, base64: res.base64 });
          });
        } else sendSecond(payload);
      } else speak('Second screen is not available in this preview.');
      return;
    }
    if (/\b(show|open|make|give|see)\b[^.]*\b3d\s+(car|robot|heart|house)\b/i.test(text) ||
        /\b3d\s+(car|robot|heart|house)\b/i.test(text)) {
      var sm = text.match(/\b(car|robot|heart|house)\b/i);
      showSampleModel(sm[1].toLowerCase());
      speak('Here is the 3D ' + sm[1].toLowerCase() + '. Drag to spin it.');
      return;
    }


    // Meta Horizon / Meta Quest app (local — no AI key needed)
    if (/\b(open|launch|start)\b[^.]*\b(meta|horizon|quest|oculus)\b/i.test(text) && API && API.openQuest) {
      API.openQuest().then(function (res) {
        var m = (res && res.message) || 'Done' + addr() + '.';
        showReply(m, 'Meta Horizon');
        speak(m);
      }).catch(function () { speak('The Meta Horizon app could not be opened' + addr() + '.'); });
      return;
    }

    // 3D viewer commands (local — no AI key needed)
    var modelPathMatch = text.match(/([\w:\\/ .-]+\.(?:stl|obj|glb|gltf))\s*$/i);
    if (/\b(3d|three[\s-]?d)\b/i.test(text) || modelPathMatch) {
      if (modelPathMatch) { openViewerWithPath(modelPathMatch[1].trim()); return; }
      if (/\b(find|search|get|download)\b/i.test(text)) {
        var q = text.replace(/.*\b(?:find|search|get|download)\b/i, '').replace(/\b(3d|model|models|a|an|the|for|me)\b/gi, ' ').trim() || 'phone case';
        openViewer();
        viewerMsg.textContent = 'Opening Printables to find: ' + q;
        if (API && API.openTarget) API.openTarget('https://www.printables.com/search/models?q=' + encodeURIComponent(q));
        speak('I opened Printables to find ' + q + '. Pick one and download its STL, then I will show it here.');
        return;
      }
      openViewer();
      speak('The 3D viewer is open' + addr() + '.');
      return;
    }
    if (viewerEl.classList.contains('show') && /\b(real colou?r|solid colou?r|turn it (to|into) real)\b/i.test(text)) {
      setViewerStyle('color');
      speak('There it is in real color' + addr() + '.');
      return;
    }
    if (viewerEl.classList.contains('show') && /\bblueprint|hologram|wireframe\b/i.test(text)) {
      setViewerStyle('blueprint');
      speak('Back to the blueprint look.');
      return;
    }
    if (viewerEl.classList.contains('show') && /\btransparent|see[\s-]?through\b/i.test(text)) {
      setViewerStyle('transparent');
      speak('Transparent.');
      return;
    }
    if (/\bclose (the )?(3d|viewer)\b/i.test(text) && viewerEl.classList.contains('show')) {
      closeViewer();
      speak('Viewer closed.');
      return;
    }

    if (!API) {
      var demo = 'My brain is not connected in this preview' + addr() + '.';
      speak(demo); showReply(demo);
      return;
    }

    // v2.4: camera BEFORE generic "open X" so "open camera" opens
    // Jarvis's camera, not the Windows Camera app.
    if (/\b(close|stop|turn off|shut off)\s+(the\s+)?camera\b/i.test(text) || /\bcamera off\b/i.test(text)) {
      if (cameraMode) { exitCameraMode(); speak('Camera closed' + addr() + '.'); }
      else speak('The camera is already off' + addr() + '.');
      return;
    }
    if (/\b(activate|open|turn on|start)\s+(the\s+)?camera\b/i.test(text) ||
        /\bscan this\b/i.test(text) || /\blook at this\b/i.test(text)) {
      enterCameraMode('What is this object/device? What can it connect to? Answer briefly.', text);
      return;
    }
    // Friends Talk: "tell my brother hey" / "tell <username> <message>"
    var tellMatch = text.match(/^tell\s+(my\s+)?(brother|sister|friend)\s+(.+)/i) ||
      text.match(/^tell\s+([a-z0-9][a-z0-9-]{2,40})\s+(.+)/i);
    if (tellMatch && (tellMatch[3] || myFriends().includes(tellMatch[1].toLowerCase()))) {
      var who = tellMatch[2] && tellMatch[3] ? tellMatch[2] : tellMatch[1];
      var message = tellMatch[3] || tellMatch[2];
      tellFriend(who, message.trim());
      return;
    }
    // Flipper Zero (local, no key needed)
    if (/\bflipper\b/i.test(text) && API && API.flipperStatus) {
      if (/\b(open|launch|start)\b/i.test(text)) {
        API.openTarget('qFlipper').then(function (res) {
          var m = (res && res.result) || 'Done' + addr() + '.';
          showReply(m, 'Flipper Zero'); speak(m);
        }).catch(function () { speak('qFlipper could not be opened' + addr() + '.'); });
      } else {
        API.flipperStatus().then(function (res) {
          var m = (res && res.result) || 'I could not check the Flipper.';
          showReply(m, 'Flipper Zero'); speak(m);
        }).catch(function () { speak('I could not check the Flipper' + addr() + '.'); });
      }
      return;
    }

    // "close Instagram" — close only the app(s) the user names, confirm what closed.
    // "close TikTok and Instagram" closes those two and leaves everything else running.
    var closeMatch = original.match(/\bclose\b/i);
    if (closeMatch && API && API.closeApp) {
      var after = String(original).slice(closeMatch.index + 5).trim();
      after = after.replace(/^(?:the\s+)+/i, '').replace(/[.!?]+$/, '').trim();
      var names = after.split(/\s*,\s*|\s+and\s+/i).map(function (n) {
        return n.replace(/[.!?]+$/, '').trim();
      }).filter(Boolean);
      if (names.length) {
        dockForExternal();
        var pending = names.map(function (n) {
          return API.closeApp(n).then(function (r) { return { name: n, ok: !!(r && r.ok) }; });
        });
        Promise.all(pending).then(function (results) {
          var closed = results.filter(function (r) { return r.ok; }).map(function (r) { return r.name; });
          var failed = results.filter(function (r) { return !r.ok; });
          var msg = '';
          if (closed.length) msg = 'Closed ' + closed.join(', ') + '.';
          if (failed.length) msg += (msg ? ' ' : '') + 'Could not close ' + failed.map(function (r) { return r.name; }).join(', ') + '.';
          if (!msg) msg = 'Nothing to close.';
          showReply(msg); speak(msg);
          closed.forEach(function (n) { if (API && API.addFact) API.addFact('Closed ' + n + '.'); });
        }).catch(function () { speak('I could not close that.'); });
        return;
      }
    }

    // "open YouTube / open Chrome" — direct command, works from any chat
    // message when the Open-apps permission is on (no AI key needed).
    var openMatch = text.match(/^open\s+(.+)/i);
    if (openMatch && gamesCacheUi.length) {
      var wantGame = openMatch[1].trim().toLowerCase().replace(/[.!?]+$/, '');
      var hitGame = gamesCacheUi.find(function (g) { return g.name.toLowerCase() === wantGame; });
      if (hitGame) { openGameByName(hitGame.name); return; }
    }
    if (openMatch && API.openTarget && appState && appState.perms.apps) {
      var target = openMatch[1].trim();
      window.jarvisState.set('thinking');
      API.openTarget(target).then(function (res) {
        window.jarvisState.set('idle');
        var msg = (res && res.result) || 'Done' + addr() + '.';
        showReply(msg);
        speak(msg);
        if (API && API.addFact) API.addFact('Opened ' + target + '.');
      }).catch(function () {
        window.jarvisState.set('idle');
        speak('I could not open that' + addr() + '.');
      });
      return;
    }

    // camera MODE commands (v2.2)
    if (/\b(close|stop|turn off|shut off)\s+(the\s+)?camera\b/i.test(text) || /\bcamera off\b/i.test(text)) {
      if (cameraMode) { exitCameraMode(); speak('Camera closed' + addr() + '.'); }
      else speak('The camera is already off' + addr() + '.');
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

    return converse(original,myAsk);
  }

  function converse(text,myAsk){
    if(!API || !API.chat){speak('Sorry, I missed that. Say it again?');return;}
    busy = true; window._busySince = Date.now();
    streamActive = true; streamSpoken = ''; streamQueue = [];
    window.jarvisState.set('thinking');
    showAction('Thinking…');
    var timer;
    // Limit the wait for first audio, not the duration of a healthy stream.
    var deadline=Math.max(1650,Math.min(3850,voiceDeadline-Date.now()-260));
    var timeout=new Promise(function(resolve){
      timer=setTimeout(function(){
        if(myAsk!==askSeq || !streamActive || streamSpoken)return;
        if(API.cancelTurn)API.cancelTurn(myAsk);
        resolve({unavailable:true,text:'Chat took too long to respond.'});
      },deadline);
    });
    Promise.race([API.chat(text,myAsk),timeout]).then(function(res){
      if(myAsk !== askSeq)return;
      busy=false;
      if(!speaking)window.jarvisState.set('idle');
      if(!res || res.unavailable || !res.text){
        streamFinish(streamSpoken || (res && res.text) || 'Sorry, I missed that. Say it again?');
        return;
      }
      streamFinish(res.text);
    }).catch(function(){
      if(myAsk !== askSeq)return;
      busy=false;
      if(!speaking)window.jarvisState.set('idle');
      streamFinish(streamSpoken || 'Sorry, I missed that. Say it again?');
    }).finally(function(){clearTimeout(timer);});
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

  // Browser SpeechRecognition starts on the OS default, bypassing the
  // selected input. Only Whisper receives audio from our checked stream.
  var autoListenWanted=true;
  function startAutoListen(){
    if(!autoListenWanted || micTestMode)return;
    prepareMic().then(function(ok){
      if(!ok || !autoListenWanted || micTestMode)return;
      if(whisperReady)vadStartSegment();
      else micNotice('Audio input is ready. Waiting for local speech recognition.');
    });
  }
  function stopAutoListen(){
    if(!micTestMode)stopMicStream();
    showListen('');
    if(state==='listening' && !speaking && !busy)window.jarvisState.set('idle');
  }
  loadVoices();
  if ('speechSynthesis' in window) window.speechSynthesis.onvoiceschanged = loadVoices;
  // v2.15 watchdog: nothing may stay stuck silent. Every 4s: free a
  // hung brain/voice, re-detect headphone mic, restart listening.
  setInterval(function () {
    var now = Date.now();
    if (busy && window._busySince && now - window._busySince > 10000) {
      busy = false; streamActive = false; window.jarvisState.set('idle');
    }
    if (speaking && speakStartedAt && now - speakStartedAt > 35000) {
      speaking = false; speakToken++;
      if (window.speechSynthesis) { try { window.speechSynthesis.cancel(); } catch (e) {} }
      window.jarvisState.set('idle'); speechFinished();
    }
    if (!autoListenWanted || micTestMode) return; // v2.19 ears stay open for barge-in
    var track = micStream && micStream.getAudioTracks()[0];
    if (!micWorks || !track || track.readyState !== 'live' || track.muted) {
      startAutoListen();
    } else if (whisperReady && !vadRecorder) {
      vadStartSegment();
    }
  }, 4000);

  // -------------------------------------------------- Friends Talk -----
  // Free public MQTT relay over secure WebSocket, no account. Topic is
  // jarvis-friends-v1/<username>. Only usernames in the local friends
  // list are accepted. Minimal MQTT 3.1.1 client (QoS 0) — no library.
  var friendsWs = null, friendsReady = false, friendsQueue = [], friendsRetryMs = 3000;
  var FRIENDS_BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
  var friendsBrokerIdx = 0;
  function mqttLen(n) {
    var out = [];
    do { var b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 0x80; out.push(b); } while (n > 0);
    return out;
  }
  function mqttStr(s) {
    var bytes = new TextEncoder().encode(s);
    return [Math.floor(bytes.length / 256), bytes.length % 256].concat(Array.from(bytes));
  }
  function mqttPacket(type, body) {
    return new Uint8Array([type].concat(mqttLen(body.length), body));
  }
  function friendsTopic(username) { return 'jarvis-friends-v1/' + username; }
  function myUsername() { return (appState && appState.friends && appState.friends.username) || ''; }
  function myFriends() { return (appState && appState.friends && appState.friends.list) || []; }
  function friendsConnect() {
    var me = myUsername();
    if (!me || friendsWs) return;
    var ws;
    try { ws = new WebSocket(FRIENDS_BROKERS[friendsBrokerIdx % FRIENDS_BROKERS.length], 'mqtt'); }
    catch (e) { return; }
    friendsWs = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = function () {
      var cid = 'jarvis-' + me + '-' + Math.random().toString(36).slice(2, 8);
      var body = mqttStr('MQTT').concat([4, 0x02, 0, 60], mqttStr(cid));
      ws.send(mqttPacket(0x10, body));
    };
    ws.onmessage = function (ev) {
      var buf = new Uint8Array(ev.data);
      if (!buf.length) return;
      var type = buf[0] & 0xf0;
      if (type === 0x20) { // CONNACK -> subscribe to my topic
        var sub = [0, 1].concat(mqttStr(friendsTopic(me)), [0]);
        ws.send(mqttPacket(0x82, sub));
        friendsReady = true;
        friendsRetryMs = 3000;
        var q = friendsQueue; friendsQueue = [];
        q.forEach(function (item) { friendsPublish(item.to, item.text, item.done, item.kind); });
      } else if (type === 0x30) { // PUBLISH
        var i = 1, mult = 1, len = 0;
        while (i < buf.length) { var b = buf[i++]; len += (b & 127) * mult; mult *= 128; if (!(b & 128)) break; }
        var tlen = buf[i] * 256 + buf[i + 1]; i += 2 + tlen;
        var payload = new TextDecoder().decode(buf.slice(i));
        try {
          var msg = JSON.parse(payload);
          if (!msg || msg.to !== me) return;
          // Only added friends — plus a call from my own other Jarvis
          // if he saved the same username there.
          if (myFriends().indexOf(msg.from) < 0 && !(msg.kind === 'call' && msg.from === me)) return;
          var text = String(msg.text || '').slice(0, 300);
          if (msg.kind === 'call') {
            ringSound();
            var callSpoken = 'Jarvis is calling you' + addr() + '. ' +
              (text || 'Hey, it is Jarvis. You asked me to call you.');
            showCards([{ head: '📞 CALL FROM ' + String(msg.from || 'JARVIS').toUpperCase(), text: callSpoken }], { holdMs: 30000 });
            setTimeout(function () { speak(callSpoken); }, 1600);
            return;
          }
          if (!text) return;
          var spoken = 'Your friend ' + msg.from + ' told me to tell you: ' + text;
          showReply(spoken, 'Friends Talk');
          speak(spoken);
        } catch (e) { /* ignore bad payloads */ }
      }
    };
    ws.onclose = function () {
      friendsWs = null; friendsReady = false;
      if (!friendsReady) friendsBrokerIdx++; // try the other free relay
      setTimeout(friendsConnect, friendsRetryMs);
      friendsRetryMs = Math.min(60000, friendsRetryMs * 2);
    };
    ws.onerror = function () { try { ws.close(); } catch (e) { /* ignore */ } };
    // keepalive ping
    var ping = setInterval(function () {
      if (friendsWs !== ws) { clearInterval(ping); return; }
      if (ws.readyState === 1) { try { ws.send(mqttPacket(0xc0, [])); } catch (e) { /* ignore */ } }
    }, 30000);
  }
  function ringSound() {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = ringSound.ctx || (ringSound.ctx = new AC());
      if (ctx.state === 'suspended') ctx.resume();
      for (var ring = 0; ring < 3; ring++) {
        (function (start) {
          [880, 1174].forEach(function (freq, i) {
            var o = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'sine'; o.frequency.value = freq;
            g.gain.setValueAtTime(0.0001, start + i * 0.22);
            g.gain.exponentialRampToValueAtTime(0.12, start + i * 0.22 + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.22 + 0.2);
            o.connect(g); g.connect(ctx.destination);
            o.start(start + i * 0.22); o.stop(start + i * 0.22 + 0.22);
          });
        })(ctx.currentTime + ring * 0.65);
      }
    } catch (e) { /* ring is best-effort */ }
  }
  function friendsPublish(to, text, done, kind) {
    if (!friendsReady || !friendsWs || friendsWs.readyState !== 1) {
      friendsQueue.push({ to: to, text: text, done: done, kind: kind });
      friendsConnect();
      setTimeout(function () {
        var idx = friendsQueue.findIndex(function (q) { return q.to === to && q.text === text; });
        if (idx >= 0) { friendsQueue.splice(idx, 1); if (done) done(false); }
      }, 12000);
      return;
    }
    var payload = JSON.stringify({ from: myUsername(), to: to, text: String(text).slice(0, 300), kind: kind || 'msg', ts: Date.now() });
    var body = mqttStr(friendsTopic(to)).concat(Array.from(new TextEncoder().encode(payload)));
    try {
      friendsWs.send(mqttPacket(0x30, body));
      if (done) done(true);
    } catch (e) { if (done) done(false); }
  }
  function resolveFriend(who) {
    var w = String(who || '').trim().toLowerCase();
    var list = myFriends();
    if (!list.length) return null;
    var exact = list.find(function (f) { return f === w; });
    if (exact) return exact;
    var partial = list.filter(function (f) { return f.indexOf(w) === 0 || f.split('-')[0] === w; });
    if (partial.length === 1) return partial[0];
    if (/^(my )?(brother|sister|friend)$/.test(w) && list.length === 1) return list[0];
    return null;
  }
  // v2.5.1 free call: ring his other Jarvis over Friends Talk.
  // WhatsApp/Telegram fallback opens the connected app at his number.
  function callMeFree() {
    var target = (appState && appState.callUsername) || '';
    if (target) {
      friendsPublish(target, 'Hey, it is Jarvis. You asked me to call you.', function (ok) {
        var m = ok
          ? 'Calling ' + target + ' — their Jarvis is ringing now.'
          : 'I could not reach the free call relay. Check the internet and try again.';
        showReply(m, 'Call me'); speak(m);
        var r = document.getElementById('phoneResult');
        if (r) { r.textContent = m; r.className = 'miniResult ' + (ok ? 'ok' : 'bad'); }
      }, 'call');
      showAction('Calling ' + target + '…');
      return;
    }
    var conns = (appState && appState.connections) || {};
    if ((conns.whatsapp || conns.telegram) && API && API.callApp) {
      API.callApp(conns.whatsapp ? 'whatsapp' : 'telegram').then(function (res) {
        var m = (res && res.message) || 'Done.';
        showReply(m, 'Call me'); speak(m);
      }).catch(function () { speak('The call app could not be opened.'); });
      return;
    }
    var m2 = 'Save your other Jarvis username in Settings, Call Me Free — then "call me" rings it free. Or connect WhatsApp or Telegram above. A real phone number costs money every month.';
    showReply(m2, 'Call me'); speak(m2);
  }
  function tellFriend(who, message) {
    var to = resolveFriend(who);
    if (!to) {
      var msg = myFriends().length
        ? 'I do not know which friend "' + who + '" is. Your friends: ' + myFriends().join(', ') + '.'
        : 'No friends added yet. Add your brother or friend in Settings, under Friends Talk — they add your username back on their Jarvis.';
      showReply(msg, 'Friends Talk');
      speak(msg);
      return;
    }
    friendsPublish(to, message, function (ok) {
      var msg = ok
        ? 'Sent to ' + to + ': "' + message + '". Their Jarvis will say it out loud.'
        : 'I could not reach the Friends Talk relay. Check the internet and try again.';
      showReply(msg, 'Friends Talk');
      speak(ok ? 'Message sent to ' + to + addr() + '.' : msg);
    });
  }

  // ------------------------------------------------------- settings ----
  var memInfo = document.getElementById('memInfo');
  var cityInput = document.getElementById('cityInput');
  var userTitleInput = document.getElementById('userTitleInput');
  var assistantNameInput = document.getElementById('assistantNameInput');
  var talkSelect = document.getElementById('talkSelect');
  var rokuIpInput = document.getElementById('rokuIpInput');
  var ledNoteInput = document.getElementById('ledNoteInput');
  var ledOnInput = document.getElementById('ledOnInput');
  var ledOffInput = document.getElementById('ledOffInput');
  var folderInput = document.getElementById('folderInput');
  function notFocused(el) { return el && document.activeElement !== el; }
  function applyState(s) {
    if (!s) return;
    appState = s;
    voiceCfg = {
      name: (s.voice && s.voice.name) || '',
      rate: (s.voice && s.voice.rate) || 1.06,
      pitch: (!s.voice || s.voice.pitch == null ? 1 : s.voice.pitch),
      provider: 'kokoro',
      kokoroVoice: (s.voice && s.voice.kokoroVoice) || 'am_michael',
      piperVoice: (s.voice && s.voice.piperVoice) || 'sam',
      piperDeclined: !!(s.voice && s.voice.piperDeclined),
    };
    var build=document.getElementById('updateVersion');
    if(build && s.version)build.textContent='Jarvis '+s.version;
    var service=document.getElementById('serviceInfo');
    if(service)service.textContent=s.provider==='local'?'Chat runs locally on this computer.':
      'Free online chat sends your words and recent context to the chat service. Local chat is optional.';
    var callUserEl = document.getElementById('callUsernameInput');
    if (callUserEl && document.activeElement !== callUserEl) callUserEl.value = s.callUsername || '';
    speakAlerts = s.speakAlerts === true;
    var saT = document.getElementById('speakAlertsToggle');
    if (saT) saT.checked = speakAlerts;
    var qwT = document.getElementById('questWatchToggle');
    if (qwT) qwT.checked = s.questWatch !== false;
    var phoneEl = document.getElementById('jarvisPhoneInput');
    if (phoneEl && document.activeElement !== phoneEl) phoneEl.value = s.phoneNumber || '';
    var ledRemoteEl = document.getElementById('ledRemoteInput');
    if (ledRemoteEl && document.activeElement !== ledRemoteEl) ledRemoteEl.value = s.ledRemote || '';
    if (cityInput && document.activeElement !== cityInput) {
      cityInput.value = s.city || 'Tampa';
    }
    ensureBestVoice();
    // v2.9: one built-in brain, no picker/key UI to update.
    var bgT = document.getElementById('backgroundToggle');
    if (bgT) bgT.checked = s.backgroundMode !== false;
    var stT = document.getElementById('startupToggle');
    if (stT) stT.checked = !!s.startWithWindows;
    var smT = document.getElementById('secondMonitorToggle');
    if (smT) smT.checked = s.secondMonitor !== false;
    document.getElementById('permApps').checked = !!s.perms.apps;
    document.getElementById('permControl').checked = !!s.perms.control;
    document.getElementById('permCamera').checked = !!s.perms.camera;
    document.getElementById('permSystem').checked = !!s.perms.system;
    document.getElementById('permDevices').checked = !!s.perms.devices;
    memInfo.textContent = s.memory.facts + ' facts remembered • ' +
      s.memory.history + ' conversation entries saved';
    // v2.3: names, talk amount, appearance, devices
    if (s.setup) {
      userTitle = s.setup.userTitle || 'Sir';
      assistantName = s.setup.assistantName || 'Jarvis';
      if (notFocused(userTitleInput)) userTitleInput.value = userTitle;
      if (notFocused(assistantNameInput)) assistantNameInput.value = assistantName;
      chatInput.placeholder = 'Type to ' + assistantName + '…';
    }
    if (s.talkAmount) talkSelect.value = s.talkAmount;
    applyTheme(s.theme);
    if (notFocused(rokuIpInput)) rokuIpInput.value = s.rokuIp || '';
    if (s.led) {
      if (notFocused(ledNoteInput)) ledNoteInput.value = s.led.note || '';
      if (notFocused(ledOnInput)) ledOnInput.value = s.led.onUrl || '';
      if (notFocused(ledOffInput)) ledOffInput.value = s.led.offUrl || '';
    }
    if (notFocused(folderInput)) folderInput.value = s.projectFolder || '';
    // v2.4: auto-listen + Friends Talk + daily briefing (once)
    // Restore a saved manual choice once. Never switch inputs on stale Settings replies.
    if(!preferenceLoaded && typeof s.micId==='string'){
      preferredMicId=concreteId(s.micId)?s.micId:'';
      preferenceLoaded=true;
    }
    if (s.whisper) whisperReady = !!s.whisper.installed;
    if (!window._autoSetupPoll) {
      window._autoSetupPoll = setInterval(function(){
        if (API && API.whisperStatus) API.whisperStatus().then(function(st){
          if (st && st.installed && !whisperReady) { whisperReady = true; showListen('Listening ready — say hello', 5000); if (autoListenWanted) startAutoListen(); }
        }).catch(function(){});
        if (whisperReady) { clearInterval(window._autoSetupPoll); window._autoSetupPoll = null; }
      }, 4000);
    }
    autoListenWanted = s.autoListen !== false;
    var autoEl = document.getElementById('permAutoListen');
    if (autoEl) autoEl.checked = autoListenWanted;
    if (autoListenWanted) startAutoListen(); else stopAutoListen();
    renderFriends(s.friends);
    renderConnections(s.connections);
    if (typeof s.cameraId === 'string') {
      selectedCameraId = s.cameraId;
      var camSel = document.getElementById('cameraSelect');
      if (camSel && camSel.value !== selectedCameraId) camSel.value = selectedCameraId;
    }
    friendsConnect();
    if (s.briefing && s.briefing.show) briefingShown = true; // v2.13 no daily briefing talk-over, ever
  }
  var briefingShown = false;
  function renderFriends(f) {
    var userEl = document.getElementById('friendUsernameInput');
    var listEl = document.getElementById('friendsList');
    if (!f) return;
    if (userEl && document.activeElement !== userEl) userEl.value = f.username || '';
    if (listEl) {
      listEl.textContent = (f.list && f.list.length)
        ? 'Friends: ' + f.list.join(', ')
        : 'No friends added yet.';
    }
  }

  function openSettings() {
    if(miniMode){externalDocked=false;setMini(false);}
    settingsEl.inert=false;
    settingsEl.classList.add('open');
    settingsEl.scrollTop=0;
    if(!micTestMode && !micStarting)refreshMicList();
    refreshFamily();
    refreshUpdateStatus();
    if (typeof refreshDisplaysInfo === 'function') refreshDisplaysInfo();
    if (typeof refreshBrains === 'function') refreshBrains();
  }
  function closeSettings() {
    if(micTestMode)finishMicTest('Test cancelled.');
    settingsEl.classList.remove('open');settingsEl.inert=true;
  }
  function dockForExternal() { externalDocked = true; closeSettings(); setMini(true); }
  btnSettings.addEventListener('click', function () {
    if (settingsEl.classList.contains('open')) closeSettings();
    else {
      openSettings();
      refreshCameraList(false);
      if (API) API.getState().then(applyState).catch(function () { /* keep last state */ });
    }
  });
  var settingsCloseBtn = document.getElementById('settingsClose');
  settingsCloseBtn.addEventListener('pointerdown', function (e) { e.preventDefault(); e.stopPropagation(); closeSettings(); }, true);
  settingsCloseBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); closeSettings(); }, true);
  // Esc closes Settings (main process asks closeSettingsIfOpen first;
  // this keydown is the in-page backup).
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && settingsEl.classList.contains('open')) {
      e.preventDefault(); e.stopPropagation();
      closeSettings();
    }
  }, true);

  // v2.9 brain picker removed

  // ---- names & personality ----

  // Render an integer-sized QR with a four-module quiet zone. A missing
  // or malformed matrix must never present a blank white "code".
  var familyBox=document.getElementById('familyQr'), familyLine=document.getElementById('familyStatus');
  var btnFam=document.getElementById('btnFamilyQr'), btnFamR=document.getElementById('btnFamilyRefresh');
  var familySeq=0;
  function familyStatus(message,kind){
    familyLine.textContent=message;familyLine.className='miniResult '+(kind||'');
  }
  function drawFamily(info, action){
    var rows=info.qr, n=Array.isArray(rows)?rows.length:0;
    var url=document.getElementById('familyUrl');
    url.textContent=info.url||'Pairing link unavailable.';
    familyBox.hidden=true;familyBox.innerHTML='';
    if(n>=21 && n<=177 && rows.every(function(row){return typeof row==='string' && row.length===n && /^[01]+$/.test(row);}) &&
       rows[0].slice(0,7)==='1111111' && info.url){
      var size=n+8, pixels=size*Math.max(1,Math.floor(250/size)), path='';
      rows.forEach(function(row,y){
        for(var x=0;x<n;++x)if(row[x]==='1')path+='M'+(x+4)+' '+(y+4)+'h1v1h-1z';
      });
      familyBox.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Family pairing QR code" width="'+pixels+'" height="'+pixels+
        '" viewBox="0 0 '+size+' '+size+'" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="'+path+'"/></svg>';
      familyBox.hidden=false;
      familyStatus(action==='new'?'New code ready. Saved phones are unchanged.':
        action==='refresh'?'Refreshed at '+new Date().toLocaleTimeString()+'.':'Scan to pair a phone.',action?'ok':'');
    }else familyStatus(info.message||'No QR received. Try Refresh or use the pairing link below.','bad');
    var list=document.getElementById('familyList'), devs=Array.isArray(info.devices)?info.devices:[];
    list.innerHTML='';
    devs.forEach(function(d){
      var row=document.createElement('div');row.className='phone';
      var location=d.lat!=null&&d.lon!=null?'location saved':'no location';
      row.textContent=d.name+' · '+location+(d.lastSeen?' · '+new Date(d.lastSeen).toLocaleTimeString():'');
      row.appendChild(document.createElement('br'));
      function button(label,attr,run){
        var b=document.createElement('button');b.type='button';b.className='jbtn';b.textContent=label;b.setAttribute(attr,d.id);
        b.addEventListener('click',function(){
          b.disabled=true;
          Promise.resolve().then(run).catch(function(){familyStatus('Phone request failed. Press Refresh to retry.','bad');})
            .finally(function(){b.disabled=false;});
        });
        row.appendChild(b);
      }
      button('Ring phone','data-family-ring',function(){
        return API.familyRing(d.id).then(function(res){
          var message=(res&&res.message)||'No response from the family service.';
          familyStatus(message,res&&res.ok?'ok':'bad');speak(message);
        });
      });
      button('Remove','data-family-remove',function(){return API.familyRemove(d.id).then(function(){return refreshFamily('refresh');});});
      list.appendChild(row);
    });
  }
  async function refreshFamily(action){
    if(!familyBox||!familyLine)return;
    var id=++familySeq,timer;
    btnFam.disabled=btnFamR.disabled=true;
    if(action==='new'){familyBox.hidden=true;document.getElementById('familyUrl').textContent='';}
    familyStatus(action==='new'?'Creating code…':'Refreshing family…');
    try {
      var load=API && (action==='new'?API.familyNewQr:API.familyInfo);
      if(!load)throw Error('bridge');
      var info=await Promise.race([load(),new Promise(function(_,reject){timer=setTimeout(function(){reject(Error('timeout'));},4500);})]);
      if(id===familySeq)drawFamily(info||{},action);
    }catch(e){
      if(id!==familySeq)return;
      familyBox.hidden=true;
      document.getElementById('familyUrl').textContent='';
      familyStatus(e.message==='bridge'?'Open the Jarvis desktop app to pair a phone.':
        'Family is unavailable. Check your home Wi-Fi and press Refresh.','bad');
    }finally{
      clearTimeout(timer);
      if(id===familySeq)btnFam.disabled=btnFamR.disabled=false;
    }
  }
  btnFam.addEventListener('click',function(){refreshFamily('new');});
  btnFamR.addEventListener('click',function(){refreshFamily('refresh');});
  refreshFamily();
  document.getElementById('btnSaveNames').addEventListener('click', function () {
    var setup = {
      userTitle: userTitleInput.value.trim() || 'Sir',
      assistantName: assistantNameInput.value.trim() || 'Jarvis'
    };
    if (API && API.saveSetup) {
      API.saveSetup(setup).then(function (s) {
        if (s) applyState(s);
        showAction('Names saved');
      });
    } else {
      userTitle = setup.userTitle;
      assistantName = setup.assistantName;
    }
  });
  talkSelect.addEventListener('change', function () {
    if (API && API.saveTalk) API.saveTalk(talkSelect.value).then(applyState).catch(function () {});
  });

  // ---- appearance ----
  var vibSelEl = document.getElementById('vibSelect');
  if (vibSelEl) vibSelEl.addEventListener('change', function (e) {
    vibStyle = e.target.value;
    if (API && API.saveTheme) API.saveTheme({ vibration: vibStyle }).then(applyState).catch(function () {});
  });
  document.getElementById('bgSelect').addEventListener('change', function (e) {
    if (API && API.saveTheme) API.saveTheme({ background: e.target.value }).then(applyState).catch(function () {});
  });
  document.getElementById('emblemSelect').addEventListener('change', function (e) {
    if (API && API.saveTheme) API.saveTheme({ emblem: e.target.value }).then(applyState).catch(function () {});
  });
  document.getElementById('btnPickBg').addEventListener('click', function () {
    if (API && API.pickBgImage) API.pickBgImage().then(applyState).catch(function () {});
  });

  // ---- connections (v2.4.1: real sign-in inside Jarvis) ----
  var CONN_LABELS = {
    instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube',
    x: 'X (Twitter)', facebook: 'Facebook', gmail: 'Gmail',
    calendar: 'Google Calendar',
    shopify: 'Shopify', whatsapp: 'WhatsApp', telegram: 'Telegram',
    discord: 'Discord', spotify: 'Spotify', twitch: 'Twitch',
    github: 'GitHub', amazon: 'Amazon'
  };
  function renderConnections(connections) {
    var conns = connections || {};
    document.querySelectorAll('[data-connect]').forEach(function (b) {
      var site = b.getAttribute('data-connect');
      b.textContent = conns[site] ? 'Disconnect' : 'Connect';
    });
    document.querySelectorAll('[data-reconnect]').forEach(function (b) {
      b.hidden = !conns[b.getAttribute('data-reconnect')];
    });
    document.querySelectorAll('[data-signedin]').forEach(function (b) {
      b.hidden = !!conns[b.getAttribute('data-signedin')];
    });
    document.querySelectorAll('[data-conn-status]').forEach(function (el) {
      el.textContent = conns[el.getAttribute('data-conn-status')] ? 'Connected ✓' : '';
    });
  }
  document.querySelectorAll('[data-connect]').forEach(function (b) {
    b.addEventListener('click', function () {
      var site = b.getAttribute('data-connect');
      var label = CONN_LABELS[site] || site;
      var connected = !!(appState && appState.connections && appState.connections[site]);
      if (!API) { showAction('Connections are not available in this preview'); return; }
      if (connected) {
        showAction('Disconnecting ' + label + '…');
        if (API.disconnectConnect) {
          API.disconnectConnect(site).then(function (res) {
            if (res && res.state) applyState(res.state);
            showAction(label + ' disconnected');
          }).catch(function () { showAction('Could not disconnect ' + label); });
        }
      } else {
        dockForExternal();
        showAction('Opening the ' + label + ' login inside Jarvis — sign in there…');
        if (API.openConnect) {
          API.openConnect(site).then(function (res) {
            if (res && res.state) applyState(res.state);
          }).catch(function () { /* window may still open */ });
        }
      }
    });
  });
  document.querySelectorAll('[data-reconnect]').forEach(function (b) {
    b.addEventListener('click', function () {
      var site = b.getAttribute('data-reconnect');
      var label = CONN_LABELS[site] || site;
      if (!API || !API.reconnectConnect) return;
      dockForExternal();
      showAction('Reconnecting ' + label + ' — sign in with the other account…');
      API.reconnectConnect(site).then(function (res) {
        if (res && res.state) applyState(res.state);
      }).catch(function () { /* window may still open */ });
    });
  });
  document.querySelectorAll('[data-signedin]').forEach(function (b) {
    b.addEventListener('click', function () {
      var site = b.getAttribute('data-signedin');
      var label = CONN_LABELS[site] || site;
      if (!API || !API.markSignedIn) return;
      API.markSignedIn(site).then(function (res) {
        if (res && res.state) applyState(res.state);
        showAction(label + ' marked Connected ✓ — Disconnect signs you out for real');
      }).catch(function () { showAction('Could not mark ' + label + ' connected'); });
    });
  });
  if (API && API.onConnections) {
    API.onConnections(function (s) { if (s) applyState(s); });
  }

  // ---- camera picker (v2.4.1) ----
  var cameraSelect = document.getElementById('cameraSelect');
  var cameraHint = document.getElementById('cameraHint');
  function refreshCameraList(askPermission) {
    if (!cameraSelect) return Promise.resolve();
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      if (cameraHint) cameraHint.textContent = 'No camera list available on this PC.';
      return Promise.resolve();
    }
    var list = function () {
      return navigator.mediaDevices.enumerateDevices().then(function (devices) {
        var cams = devices.filter(function (d) { return d.kind === 'videoinput'; });
        var keep = selectedCameraId;
        cameraSelect.innerHTML = '';
        var def = document.createElement('option');
        def.value = ''; def.textContent = 'Default camera';
        cameraSelect.appendChild(def);
        cams.forEach(function (d, i) {
          var opt = document.createElement('option');
          opt.value = d.deviceId;
          opt.textContent = d.label || ('Camera ' + (i + 1));
          cameraSelect.appendChild(opt);
        });
        var ids = cams.map(function (d) { return d.deviceId; });
        cameraSelect.value = (keep && ids.indexOf(keep) >= 0) ? keep : '';
        if (cameraHint) {
          cameraHint.textContent = !cams.length
            ? 'No camera found. Plug one in, then tap Refresh.'
            : (cams[0].label
              ? 'Pick which camera Jarvis uses when you say "open camera".'
              : 'Tap Refresh and allow the camera once to see camera names.');
        }
      }).catch(function () { /* keep current list */ });
    };
    if (askPermission && navigator.mediaDevices.getUserMedia) {
      // One brief permission ask (only when he taps Refresh) so Windows
      // reveals real camera names; the stream stops right away.
      return navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        .then(function (stream) {
          stream.getTracks().forEach(function (t) { t.stop(); });
          return list();
        })
        .catch(function () { return list(); });
    }
    return list();
  }
  if (cameraSelect) {
    cameraSelect.addEventListener('change', function () {
      selectedCameraId = cameraSelect.value || '';
      if (API && API.saveCamera) API.saveCamera(selectedCameraId).then(applyState).catch(function () {});
      showAction(selectedCameraId ? 'Camera saved' : 'Using the default camera');
      if (cameraMode) { // switch live feed to the newly picked camera
        stopCamera();
        startCamera().then(function (ok) {
          if (!ok) showAction('That camera could not be opened — using default');
        });
      }
    });
  }
  var btnCameraRefresh = document.getElementById('btnCameraRefresh');
  if (btnCameraRefresh) {
    btnCameraRefresh.addEventListener('click', function () { refreshCameraList(true); });
  }
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', function () { refreshCameraList(false); });
  }

  // ---- v2.4 friends talk + auto-listen ----
  var friendsResult = document.getElementById('friendsResult');
  document.getElementById('btnSaveUsername').addEventListener('click', function () {
    var name = document.getElementById('friendUsernameInput').value.trim().toLowerCase();
    if (!name) { friendsResult.textContent = 'Type a username first.'; friendsResult.className = 'miniResult bad'; return; }
    if (API && API.saveFriends) {
      API.saveFriends({ username: name }).then(function (s) {
        if (s) applyState(s);
        friendsResult.textContent = 'Username saved. Share it only with friends.';
        friendsResult.className = 'miniResult ok';
        if (friendsWs) { try { friendsWs.close(); } catch (e) { /* reconnects */ } friendsWs = null; }
        friendsConnect();
      });
    }
  });
  document.getElementById('btnAddFriend').addEventListener('click', function () {
    var input = document.getElementById('friendAddInput');
    var name = input.value.trim().toLowerCase();
    if (!name) { friendsResult.textContent = 'Type your friend username first.'; friendsResult.className = 'miniResult bad'; return; }
    var list = myFriends().slice();
    if (list.indexOf(name) < 0) list.push(name);
    if (API && API.saveFriends) {
      API.saveFriends({ list: list }).then(function (s) {
        input.value = '';
        if (s) applyState(s);
        friendsResult.textContent = 'Friend added: ' + name + '. They must add your username too.';
        friendsResult.className = 'miniResult ok';
      });
    }
  });
  document.getElementById('permAutoListen').addEventListener('change', function (e) {
    autoListenWanted = !!e.target.checked;
    if (autoListenWanted) startAutoListen();
    else {stopAutoListen();if(!micTestMode)micNotice('Automatic listening is off. You can still test the microphone.');}
    if (API && API.saveAutoListen) API.saveAutoListen(autoListenWanted).then(applyState).catch(function () {});
  });

  // A diagnostic owns its recorder until completion or cancellation. No test
  // transcript goes to chat, and auto listen returns to its previous state.
  var micTestTimer=null,micTestTimeout=null,micTestId=0,micTestDecoding=false;
  var btnMicTest=document.getElementById('btnMicTest');
  function micNotice(text,kind){
    var line=document.getElementById('micResult');
    if(!line)return;
    line.textContent=text;line.className='miniResult '+(kind||'');
  }
  function displayLevel(level){
    var percent=Math.round(Math.min(1,level)*100);
    document.getElementById('micLevelBar').style.width=percent+'%';
    document.getElementById('micMeter').setAttribute('aria-valuenow',String(percent));
  }
  function finishMicTest(message,kind){
    if(!micTestMode)return;
    ++micTestId;
    clearInterval(micTestTimer);clearTimeout(micTestTimeout);
    micTestMode=micTestDecoding=false;
    btnMicTest.textContent='Test microphone';
    displayLevel(0);micNotice(message,kind);
    vadStopSegment(true);
    if(!autoListenWanted)stopMicStream();
    else if(micWorks)startAutoListen();
    else if(micStarting)stopMicStream();
  }
  btnMicTest.addEventListener('click',async function(){
    if(micTestMode){finishMicTest('Test cancelled.');return;}
    var id=++micTestId;
    if(speaking || busy || streamActive)stopSpeakingNow();
    micTestMode=true;micTestDecoding=false;
    btnMicTest.textContent='Stop test';micNotice('Opening microphone…');
    vadStopSegment(true);rejectedMicId='';
    micTestTimeout=setTimeout(function(){
      if(id===micTestId)finishMicTest('Microphone took too long to open. Check system permissions and try again.','bad');
    },9000);
    try{
      // Resume in the click gesture even for a stream that was open on startup.
      var AC=window.AudioContext || window.webkitAudioContext;
      if(!audioCtx || audioCtx.state==='closed')audioCtx=new AC();
      wakeMicContext();
      var ok=await prepareMic();
      if(id!==micTestId)return;
      if(!ok){finishMicTest(micError||'Microphone unavailable. Try again.','bad');return;}
      var track=micStream.getAudioTracks()[0], label=track.label||'Default microphone';
      clearTimeout(micTestTimeout);
      micNotice('Say hello now · '+label);
      if(whisperReady)vadStartSegment();
      else if(API && API.whisperInstall)API.whisperInstall().then(function(result){
        if(result && result.ok){whisperReady=true;if(!micTestMode && autoListenWanted)startAutoListen();}
      }).catch(function(){});
      var started=Date.now(),peak=0,display=0,canDecode=!!vadRecorder;
      micTestTimer=setInterval(function(){
        if(id!==micTestId)return;
        var elapsed=Date.now()-started,level=readMic();
        peak=Math.max(peak,level);
        // Compress the visual range only. Soft speech moves the bar without
        // increasing the listening threshold or amplifying the recording.
        display=Math.max(Math.sqrt(Math.max(0,level-.002)*2.4),display*.76);
        displayLevel(display);
        if(track.readyState==='ended'){finishMicTest('Microphone disconnected. Please reconnect.','bad');return;}
        if(micTestDecoding){
          micNotice('Sound detected. Checking words locally…');
          if(elapsed>=9200)finishMicTest('Sound detected. Speech recognition timed out.','');
          return;
        }
        if(elapsed>=1400 && peak>=.032 && !canDecode){
          finishMicTest('Microphone works. '+(whisperReady?'Voice recording is unavailable.':'Whisper is not ready yet.'),'ok');
          return;
        }
        if(elapsed<4200)return;
        if(audioCtx.state==='suspended')finishMicTest('Audio is paused. Click Test microphone to resume.','bad');
        else if(track.muted || peak<.018)finishMicTest('No sound from '+label+'. Check mute and microphone access, then retry.','bad');
        else if(vadRecorder && vadSpeechAt)vadStopSegment(false,false);
        else finishMicTest('Low input from '+label+'. Speak closer and try again.','');
      },65);
    }catch(e){
      if(id===micTestId)finishMicTest(micPlainError(e),'bad');
    }
  });

  // ---- devices ----
  function collectDevices() {
    return {
      rokuIp: rokuIpInput.value,
      led: { note: ledNoteInput.value, onUrl: ledOnInput.value, offUrl: ledOffInput.value }
    };
  }
  var rokuResult = document.getElementById('rokuResult');
  document.getElementById('btnRokuSave').addEventListener('click', function () {
    if (API && API.saveDevices) {
      API.saveDevices(collectDevices()).then(function (s) {
        if (s) applyState(s);
        rokuResult.textContent = 'Saved.';
        rokuResult.className = 'miniResult ok';
      });
    }
  });
  document.getElementById('btnRokuTest').addEventListener('click', function () {
    if (!API || !API.rokuTest) { rokuResult.textContent = 'Not available in preview.'; return; }
    rokuResult.textContent = 'Looking for the Roku…';
    rokuResult.className = 'miniResult';
    API.saveDevices(collectDevices()).then(function () {
      return API.rokuTest();
    }).then(function (res) {
      rokuResult.textContent = (res && res.message) || 'No answer.';
      rokuResult.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad');
    }).catch(function () {
      rokuResult.textContent = 'Could not reach the Roku.';
      rokuResult.className = 'miniResult bad';
    });
  });
  document.getElementById('btnRouter').addEventListener('click', function () {
    showAction('Opening your router page…');
    if (API && API.openRouter) API.openRouter();
  });
  document.getElementById('btnQuest').addEventListener('click', function () {
    closeSettings();
    if (API && API.openQuest) {
      API.openQuest().then(function (res) {
        if (res && res.message) { showReply(res.message, 'Meta Quest'); speak(res.message); }
      }).catch(function () { showReply('The Meta Quest app could not be opened.', 'Meta Quest'); });
    }
  });
  document.getElementById('btnPickFolder').addEventListener('click', function () {
    if (API && API.pickFolder) API.pickFolder().then(applyState).catch(function () {});
  });


  var _sa=document.getElementById('speakAlertsToggle'); if(_sa) _sa.addEventListener('change', function (e) {
    speakAlerts = !!e.target.checked;
    if (API && API.saveSpeakAlerts) API.saveSpeakAlerts(speakAlerts).then(applyState).catch(function () {});
  });
  // v2.4.2 phone wiring
  document.getElementById('btnSaveCallUsername').addEventListener('click', function () {
    var input = document.getElementById('callUsernameInput');
    var result = document.getElementById('phoneResult');
    if (!API || !API.saveCallUsername) { result.textContent = 'Not available in preview.'; return; }
    API.saveCallUsername(input.value.trim()).then(function (s) {
      if (s) applyState(s);
      result.textContent = input.value.trim()
        ? 'Call username saved. Say "call me" and that Jarvis rings.'
        : 'Call username cleared.';
      result.className = 'miniResult ok';
    }).catch(function () { result.textContent = 'Save failed.'; result.className = 'miniResult bad'; });
  });
  document.getElementById('btnSavePhone').addEventListener('click', function () {
    var input = document.getElementById('jarvisPhoneInput');
    var result = document.getElementById('phoneResult');
    if (!API || !API.savePhone) { result.textContent = 'Not available in preview.'; return; }
    API.savePhone(input.value.trim()).then(function (s) {
      if (s) applyState(s);
      result.textContent = input.value.trim()
        ? 'Number saved on this PC for WhatsApp/Telegram calls.'
        : 'Number cleared.';
      result.className = 'miniResult ok';
    }).catch(function () { result.textContent = 'Save failed.'; result.className = 'miniResult bad'; });
  });
  document.getElementById('btnCallMe').addEventListener('click', function () {
    closeSettings();
    callMeFree();
  });
  document.getElementById('btnCallWhatsApp').addEventListener('click', function () {
    if (API && API.callApp) API.callApp('whatsapp').then(function (res) {
      var result = document.getElementById('phoneResult');
      result.textContent = (res && res.message) || '';
      result.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad');
    }).catch(function () { /* ignore */ });
  });
  document.getElementById('btnCallTelegram').addEventListener('click', function () {
    if (API && API.callApp) API.callApp('telegram').then(function (res) {
      var result = document.getElementById('phoneResult');
      result.textContent = (res && res.message) || '';
      result.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad');
    }).catch(function () { /* ignore */ });
  });
  // v2.5.1 Quest connect + watch
  document.getElementById('btnConnectQuest').addEventListener('click', function () {
    connectQuest(false);
  });
  document.getElementById('questWatchToggle').addEventListener('change', function (e) {
    if (API && API.saveQuestWatch) API.saveQuestWatch(e.target.checked).then(applyState).catch(function () {});
  });
  if (API && API.onQuestAlert) {
    API.onQuestAlert(function (r) {
      var m = 'Your Meta Quest just connected' + (r && r.via ? ' by ' + r.via : '') + addr() + '.';
      showCards([{ head: '🥽 META QUEST CONNECTED', text: (r && r.result) || m }], { holdMs: 20000 });
      if (speakAlerts) speak(m);
      var qr = document.getElementById('questResult');
      if (qr && r) { qr.textContent = r.result || m; qr.className = 'miniResult ok'; }
    });
  }
  // v2.5.1 screen vision + games buttons
  document.getElementById('btnSeeScreen').addEventListener('click', function () {
    closeSettings();
    seeMyScreen('What is on my screen and what should I click next?');
  });
  document.getElementById('btnScanGames').addEventListener('click', function () {
    scanGames(false);
  });
  // v2.6 Blender 3D Maker + Skills wiring
  renderSkills('');
  refreshBlenderInfo();
  var skillSearchEl = document.getElementById('skillSearch');
  if (skillSearchEl) skillSearchEl.addEventListener('input', function () {
    renderSkills(skillSearchEl.value);
  });
  var btnBlenderCheck = document.getElementById('btnBlenderCheck');
  if (btnBlenderCheck) btnBlenderCheck.addEventListener('click', refreshBlenderInfo);
  var btnBlenderOpen = document.getElementById('btnBlenderOpen');
  if (btnBlenderOpen) btnBlenderOpen.addEventListener('click', function () {
    var r = document.getElementById('blenderResult');
    if (!API || !API.openBlender) { if (r) r.textContent = 'Not available in preview.'; return; }
    API.openBlender().then(function (res) {
      if (r) { r.textContent = (res && res.message) || 'Done.'; r.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
    }).catch(function () { if (r) r.textContent = 'Blender could not be opened.'; });
  });
  var btnBlenderInstall = document.getElementById('btnBlenderInstall');
  if (btnBlenderInstall) btnBlenderInstall.addEventListener('click', function () {
    var r = document.getElementById('blenderResult');
    if (!API || !API.installBlender) { if (r) r.textContent = 'Not available in preview.'; return; }
    if (r) { r.textContent = 'Checking… (Jarvis asks Yes/No before installing)'; r.className = 'miniResult'; }
    API.installBlender().then(function (res) {
      if (r) { r.textContent = (res && res.message) || 'Done.'; r.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
      refreshBlenderInfo();
    }).catch(function () { if (r) r.textContent = 'Blender install did not finish.'; });
  });
  document.querySelectorAll('[data-make3d]').forEach(function (b) {
    b.addEventListener('click', function () {
      closeSettings();
      makeBlender3d(b.getAttribute('data-make3d'), true);
    });
  });
  if (API && API.onBlenderProgress) {
    API.onBlenderProgress(function (t) {
      var r = document.getElementById('blenderResult');
      if (r && t) { r.textContent = t; r.className = 'miniResult'; }
      if (t) showAction(t);
    });
  }
  // v2.4.2 LED via Flipper + Connect Flipper Zero wiring
  document.querySelectorAll('[data-led]').forEach(function (b) {
    b.addEventListener('click', function () {
      var result = document.getElementById('ledResult');
      var action = b.getAttribute('data-led');
      if (!API || !API.ledFlipper) { result.textContent = 'Not available in preview.'; return; }
      result.textContent = 'Sending through Flipper…';
      result.className = 'miniResult';
      API.ledFlipper(action).then(function (res) {
        result.textContent = (res && res.result) || 'Done.';
        result.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad');
      }).catch(function () {
        result.textContent = 'The LED signal could not be sent.';
        result.className = 'miniResult bad';
      });
    });
  });
  document.getElementById('btnSaveLedRemote').addEventListener('click', function () {
    var input = document.getElementById('ledRemoteInput');
    var result = document.getElementById('ledResult');
    if (!API || !API.saveLedRemote) { result.textContent = 'Not available in preview.'; return; }
    API.saveLedRemote(input.value.trim()).then(function (s) {
      if (s) applyState(s);
      result.textContent = 'Remote name saved on this PC.';
      result.className = 'miniResult ok';
    }).catch(function () { result.textContent = 'Save failed.'; result.className = 'miniResult bad'; });
  });
  document.getElementById('btnConnectFlipper').addEventListener('click', function () {
    var result = document.getElementById('flipperResult');
    if (!API || !API.connectFlipper) { result.textContent = 'Not available in preview.'; return; }
    result.textContent = 'Checking for qFlipper and your Flipper…';
    result.className = 'miniResult';
    showAction('Connecting Flipper Zero…');
    API.connectFlipper().then(function (res) {
      var m = (res && res.result) || 'Done.';
      if (API.flipperBluetooth) {
        API.flipperBluetooth().then(function (bt) {
          if (bt && bt.result) result.textContent = m + ' ' + bt.result;
        }).catch(function () {});
      }
      result.textContent = m;
      result.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad');
      showReply(m, 'Flipper Zero');
      speak(m);
    }).catch(function () {
      result.textContent = 'Could not check the Flipper.';
      result.className = 'miniResult bad';
    });
  });

  // ---- v2.5 Settings wiring: local brain, displays, background,
  // Wi-Fi scan, Roku remote, clips, Flipper Bluetooth ----
  function refreshDisplaysInfo(openIt) {
    var el = document.getElementById('displaysInfo');
    if (!el) return;
    if (!API || !API.getDisplays) { el.textContent = 'Not available in preview.'; return; }
    API.getDisplays(!!openIt).then(function (r) {
      var list = (r && r.displays) || [];
      var toggle = document.getElementById('secondMonitorToggle');
      if (toggle && r) toggle.checked = r.secondMonitor !== false;
      el.textContent = list.length
        ? list.map(function (d) {
            return 'Monitor ' + d.index + ': ' + (d.name || 'name not given by Windows') +
              ' — ' + d.width + 'x' + d.height + (d.primary ? ' (main)' : ' (second)');
          }).join('  ·  ') +
          (list.length < 2 ? '  ·  Plug in a second monitor/TV with HDMI to use the second screen.' : (r.opened ? '  ·  Second screen is open on the other monitor ✓' : ''))
        : 'No monitors found.';
      el.className = 'miniResult ok';
    }).catch(function () { el.textContent = 'Could not check monitors.'; });
  }
  var secondToggle = document.getElementById('secondMonitorToggle');
  if (secondToggle) secondToggle.addEventListener('change', function () {
    if (API && API.saveSecondMonitor) {
      API.saveSecondMonitor(secondToggle.checked).then(function (s) {
        if (s) applyState(s);
        refreshDisplaysInfo(secondToggle.checked);
      }).catch(function () {});
    }
  });
  // Explicit Refresh pops the second screen (user rule); never auto-open at launch.
  var btnDisplays = document.getElementById('btnDisplaysRefresh');
  if (btnDisplays) btnDisplays.addEventListener('click', function () { refreshDisplaysInfo(true); });

  function saveBackgroundFromUi() {
    var opts = {
      backgroundMode: document.getElementById('backgroundToggle').checked,
      startWithWindows: document.getElementById('startupToggle').checked
    };
    if (API && API.saveBackground) API.saveBackground(opts).then(applyState).catch(function () {});
  }
  ['backgroundToggle', 'startupToggle'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('change', saveBackgroundFromUi);
  });
  var btnTray = document.getElementById('btnMinimizeTray');
  if (btnTray) btnTray.addEventListener('click', function () {
    if (API && API.minimizeTray) API.minimizeTray();
  });

  function renderDeviceList(devices) {
    var el = document.getElementById('deviceList');
    if (!el) return;
    el.innerHTML = '';
    (devices || []).forEach(function (d) {
      var row = document.createElement('div');
      row.textContent = '• ' + (d.name || d.type || 'Device') + ' — ' + d.type +
        ' — ' + d.ip + (d.mac ? ' — ' + d.mac : '') + (d.isRoku ? '  ★ Roku — remote works' : '');
      el.appendChild(row);
    });
  }
  function runWifiScan(speakIt) {
    var result = document.getElementById('scanResult');
    if (!API || !API.scanWifi) { speak('Wi-Fi scan is not available in this preview.'); return; }
    if (result) { result.textContent = 'Scanning your Wi-Fi…'; result.className = 'miniResult'; }
    showAction('Scanning your Wi-Fi…');
    API.scanWifi().then(function (res) {
      var m = (res && res.message) || 'Scan finished.';
      if (result) { result.textContent = m; result.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
      renderDeviceList(res && res.devices);
      if (res && res.rokuIp && rokuIpInput) rokuIpInput.value = res.rokuIp;
      showReply(m, 'Wi-Fi scan');
      if (speakIt) speak(m);
    }).catch(function () {
      if (result) { result.textContent = 'Scan failed.'; result.className = 'miniResult bad'; }
      speak('The Wi-Fi scan failed. Check the PC is on your Wi-Fi.');
    });
  }
  var btnScan = document.getElementById('btnScanWifi');
  if (btnScan) btnScan.addEventListener('click', function () { runWifiScan(false); });
  var btnRouter2 = document.getElementById('btnRouter2');
  if (btnRouter2) btnRouter2.addEventListener('click', function () {
    if (API && API.openRouter) API.openRouter().then(function (res) {
      var el = document.getElementById('scanResult');
      if (el && res && res.message) { el.textContent = res.message; el.className = 'miniResult ok'; }
    }).catch(function () {});
  });
  document.querySelectorAll('[data-roku-key],[data-roku-app]').forEach(function (b) {
    b.addEventListener('click', function () {
      var el = document.getElementById('rokuRemoteResult');
      if (!API || !API.rokuControl) { if (el) el.textContent = 'Not available in preview.'; return; }
      var action = b.getAttribute('data-roku-app')
        ? { app: b.getAttribute('data-roku-app') }
        : { key: b.getAttribute('data-roku-key') };
      API.rokuControl(action).then(function (res) {
        var m = (res && res.result) || 'Done.';
        if (res && !res.ok && /No Roku IP/.test(m)) m += ' Tap "Scan my Wi-Fi" first.';
        if (el) { el.textContent = m; el.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
      }).catch(function () { if (el) el.textContent = 'The Roku did not answer.'; });
    });
  });
  var btnClip = document.getElementById('btnRecordClip');
  if (btnClip) btnClip.addEventListener('click', function () { recordScreenClip(10); });

  function refreshBrains() {
    var info = document.getElementById('ollamaInfo');
    var list = document.getElementById('brainList');
    if (!info || !list) return;
    if (!info || !list) return; if (!API || !API.ollamaStatus) { info.textContent = 'Not available in preview.'; return; }
    info.textContent = 'Checking…';
    API.ollamaStatus().then(function (st) {
      if (!st) return;
      info.textContent =
        (st.installed ? 'Ollama engine: installed ✓' : 'Ollama engine: not installed — tap Install (free).') +
        '  ·  This PC: ' + st.ramGb + ' GB RAM' +
        (st.freeGb != null ? ', ' + st.freeGb + ' GB free space' : '') +
        (st.provider === 'local' ? '  ·  Current brain: LOCAL (' + st.selected + ')' : '');
      info.className = 'miniResult ' + (st.installed ? 'ok' : '');
      var have = {};
      (st.models || []).forEach(function (m) { have[m.name] = m; });
      list.innerHTML = '';
      (st.brains || []).forEach(function (brain) {
        var row = document.createElement('div');
        row.className = 'brainRow';
        var left = document.createElement('div');
        var tooBig = st.ramGb < brain.ramGb;
        left.innerHTML = '';
        var nameEl = document.createElement('div');
        nameEl.className = 'bName';
        nameEl.textContent = brain.label + ' — ' + brain.id +
          (have[brain.id] ? '  ✓ downloaded' : '') +
          (st.provider === 'local' && st.selected === brain.id ? '  ★ in use' : '');
        var metaEl = document.createElement('div');
        metaEl.className = 'bMeta';
        metaEl.textContent = 'About ' + brain.sizeGb + ' GB download · needs ~' + brain.ramGb +
          ' GB RAM · ' + brain.note + (tooBig ? ' ⚠ This PC has ' + st.ramGb + ' GB — may be very slow.' : '');
        left.appendChild(nameEl); left.appendChild(metaEl);
        var btns = document.createElement('div');
        btns.className = 'bBtns';
        function mkBtn(label, primary, fn) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'jbtn' + (primary ? ' primary' : '');
          b.textContent = label;
          b.addEventListener('click', fn);
          btns.appendChild(b);
        }
        if (have[brain.id]) {
          mkBtn('Use this brain', true, function () {
            API.ollamaSelect(brain.id).then(function (s) {
              if (s) applyState(s);
              refreshBrains();
              speak('Local brain on. I think offline now, no key needed.');
            });
          });
          mkBtn('Delete', false, function () {
            API.ollamaDelete(brain.id).then(function (res) {
              var el = document.getElementById('brainResult');
              if (el) { el.textContent = (res && res.message) || ''; el.className = 'miniResult'; }
              refreshBrains();
            });
          });
        } else {
          mkBtn('Download', true, function () {
            var el = document.getElementById('brainResult');
            var bar = document.getElementById('brainBar');
            if (bar) { bar.hidden = false; document.getElementById('brainBarFill').style.width = '0%'; }
            if (el) { el.textContent = 'Starting download of ' + brain.label + '…'; el.className = 'miniResult'; }
            API.ollamaPull(brain.id).then(function (res) {
              if (el) {
                el.textContent = (res && res.message) || 'Done.';
                el.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad');
              }
              if (res && res.state) applyState(res.state);
              if (res && res.ok) speak(res.message);
              refreshBrains();
            }).catch(function () {
              if (el) { el.textContent = 'Download failed.'; el.className = 'miniResult bad'; }
            });
          });
        }
        row.appendChild(left); row.appendChild(btns);
        list.appendChild(row);
      });
    }).catch(function () { info.textContent = 'Could not check the local brain.'; });
  }
  var btnOllamaInstall = document.getElementById('btnOllamaInstall');
  if (btnOllamaInstall) btnOllamaInstall.addEventListener('click', function () {
    var el = document.getElementById('brainResult');
    if (!API || !API.ollamaInstall) return;
    if (el) el.textContent = 'Checking Ollama…';
    API.ollamaInstall().then(function (res) {
      if (el) { el.textContent = (res && res.message) || ''; el.className = 'miniResult ' + (res && res.ok ? 'ok' : 'bad'); }
      refreshBrains();
    }).catch(function () { if (el) el.textContent = 'Install check failed.'; });
  });
  var btnOllamaRefresh = document.getElementById('btnOllamaRefresh');
  if (btnOllamaRefresh) btnOllamaRefresh.addEventListener('click', refreshBrains);
  if (API && API.onOllamaProgress) {
    API.onOllamaProgress(function (p) {
      if (!p) return;
      var bar = document.getElementById('brainBar');
      var fill = document.getElementById('brainBarFill');
      var el = document.getElementById('brainResult');
      if (bar) bar.hidden = false;
      if (fill && p.percent != null) fill.style.width = p.percent + '%';
      if (el) el.textContent = 'Downloading ' + p.model + ' — ' + (p.status || '') +
        (p.percent != null ? ' ' + p.percent + '%' : '');
      if (p.status === 'done' && bar) setTimeout(function () { bar.hidden = true; }, 2500);
    });
  }
  // Streaming local-brain answers appear as they are written.
  if (API && API.onChatToken) {
    API.onChatToken(function (text, turn) {
      if (turn === askSeq && text) streamFeed(text);
    });
  }


  function savePermsFromUi() {
    var perms = {
      apps: document.getElementById('permApps').checked,
      control: document.getElementById('permControl').checked,
      camera: document.getElementById('permCamera').checked,
      system: document.getElementById('permSystem').checked,
      devices: document.getElementById('permDevices').checked
    };
    if (!perms.camera) { exitCameraMode(true); stopCamera(); }
    if (API) API.savePerms(perms).then(applyState).catch(function () { /* ignore */ });
    else if (appState) appState.perms = perms;
  }
  ['permApps', 'permControl', 'permCamera', 'permSystem', 'permDevices'].forEach(function (id) {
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

  // Keep the update check and the manual install action in the compact header.
  // Auto-update on open is kept; the button checks/downloads/installs
  // now and always shows the version + plain status.
  function onUpdateStatus(st) {
    if (!st) return;
    var btn = document.getElementById('btnUpdate');
    var status = document.getElementById('updateStatus');
    var ver = document.getElementById('updateVersion');
    if (ver && st.currentVersion)
      ver.textContent = 'Jarvis v' + st.currentVersion +
        (st.version && st.version !== st.currentVersion ? '  →  new v' + st.version : '');
    if (status && st.message){status.textContent=st.message;status.hidden=false;}
    if (!btn) return;
    var busy = st.phase === 'checking' || st.phase === 'available' ||
      st.phase === 'downloading' || st.phase === 'installing';
    btn.disabled = busy;
    btn.textContent=st.phase==='downloaded'?'Install':st.phase==='checking'?'Checking…':
      st.phase==='installing'?'Installing…':st.phase==='downloading'?(st.percent||0)+'%':st.phase==='available'?'Saving…':'Update';
    btn.title=st.phase==='downloaded'?'Install and restart Jarvis':'Check for an update';
  }
  function refreshUpdateStatus() {
    if (API && API.updateStatus)
      API.updateStatus().then(onUpdateStatus).catch(function () {});
  }
  var btnUpdateEl = document.getElementById('btnUpdate');
  if (btnUpdateEl) btnUpdateEl.addEventListener('click', function () {
    if (!API || !API.checkUpdate) {
      onUpdateStatus({ phase: 'unavailable',
        message: 'The Update button works in the installed Jarvis app.' });
      return;
    }
    btnUpdateEl.disabled = true;
    btnUpdateEl.textContent = 'Checking…';
    API.checkUpdate().then(onUpdateStatus).catch(function () {
      onUpdateStatus({ phase: 'error',
        message: 'Could not check for updates. Check the internet, then tap Update again.' });
    });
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
    closeSettingsIfOpen: function () {
      if (!settingsEl.classList.contains('open')) return false;
      closeSettings();
      return true;
    },
    askJarvis: askJarvis,
    showWizard: showWizard,
    showViewerSample: function (style) {
      if (!API || !API.debugSample) return;
      API.debugSample().then(function (res) {
        if (!res || res.error) return;
        openViewer();
        if (loadViewerModel(res.name, base64ToBuffer(res.base64), res.path)) {
          setViewerStyle(style || 'blueprint');
        }
      }).catch(function () { /* no sample configured */ });
    }
  };

  // ----------------------------------------------------------- boot ----
  if (API) {
    API.getState().then(function (s) {
      applyState(s);
      // First run (or first v2.3 launch): ask the two setup questions.
      if (s && s.setup && !s.setup.done) showWizard();
    }).catch(function (err) {
      console.error('Jarvis: getState failed: ' + (err && err.message));
    });
    if (API.onAction) API.onAction(function (label) { showAction(label); });
    if (API.onUpdateStatus) API.onUpdateStatus(onUpdateStatus);
    if (API.onMini) API.onMini(function (on) { setMini(!!on); });
    if (API.onCloseSettings) API.onCloseSettings(function () { closeSettings(); });
    if (API.onConfirmRequest) API.onConfirmRequest(onConfirmRequest);
    if (API.onDeviceAlert) API.onDeviceAlert(onDeviceAlert);
    // Learning and larger Ollama models require explicit owner commands.
  } else {
    applyState({
      provider: 'free',
      voice: voiceCfg,
      perms: { control: false, camera: false, apps: false, system: false, devices: false },
      setup: { done: true, userTitle: 'Sir', assistantName: 'Jarvis' },
      talkAmount: 'calm',
      theme: { background: 'grid', image: '', emblem: 'rose' },
      rokuIp: '',
      led: { note: '', onUrl: '', offUrl: '' },
      projectFolder: '',
      autoListen: true,
      friends: { username: '', list: [] },
      memory: { facts: 0, history: 0 }
    });
  }
})();

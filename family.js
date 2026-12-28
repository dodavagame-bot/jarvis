'use strict';
/*
 * family.js — v2.18 Family QR (consent only, no secret tracking).
 *
 * Each Jarvis install has its OWN family data file in its own userData
 * folder (installs never see each other's phones). Every app launch
 * makes a NEW pairing token, so the QR code in Settings is different
 * every restart. A family phone scans it, types their name (Mom, Dad),
 * taps "I agree" themselves, and only then shares location to THIS PC
 * on the home Wi-Fi. The phone keeps its own device secret in its
 * browser storage, so it stays saved after pairing. Location only
 * updates while that page is open on the phone — honest browser limit:
 * phones block GPS on plain http pages, so if GPS is refused the page
 * offers a manual "check in" instead and says so plainly. Nobody is
 * tracked without scanning + agreeing on their own phone.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

/* ---------------- QR encoder (byte mode, ECC M, versions 1-6) ------- */
const GF_EXP = new Array(512), GF_LOG = new Array(256);
(function () { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
function gfMul(a, b) { return (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0; }
function rsGen(n) { let g = [1]; for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= gfMul(g[j], GF_EXP[i]); } g = ng; } return g; } // coeff high->low, g[0]=1
function rsEc(data, n) { const g = rsGen(n), res = new Array(n).fill(0); for (const b of data) { const f = b ^ res.shift(); res.push(0); if (f) for (let i = 0; i < n; i++) res[i] ^= gfMul(g[i + 1], f); } return res; }
// version -> [totalCodewords, ecPerBlock, blocks, alignmentCenters]
const QR_V = { 1: [26, 10, 1, []], 2: [44, 16, 1, [6, 18]], 3: [70, 26, 1, [6, 22]], 4: [100, 18, 2, [6, 26]], 5: [134, 24, 2, [6, 30]], 6: [172, 16, 4, [6, 34]] };
function qrMatrix(text) {
  const bytes = Buffer.from(text, 'utf8');
  let ver = 0;
  for (let v = 1; v <= 6; v++) { const [tot, ec, nb] = QR_V[v]; if (bytes.length + 2 <= tot - ec * nb) { ver = v; break; } }
  if (!ver) throw new Error('QR text too long');
  const [tot, ecLen, nBlocks, align] = QR_V[ver];
  const dataCw = tot - ecLen * nBlocks;
  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0x4, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, dataCw * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < dataCw; pad ^= 0xec ^ 0x11) data.push(pad);
  const per = dataCw / nBlocks, blocks = [], ecs = [];
  for (let i = 0; i < nBlocks; i++) { const blk = data.slice(i * per, (i + 1) * per); blocks.push(blk); ecs.push(rsEc(blk, ecLen)); }
  const finalBits = [];
  for (let i = 0; i < per; i++) for (const blk of blocks) push2(finalBits, blk[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) push2(finalBits, e[i]);
  function push2(arr, val) { for (let i = 7; i >= 0; i--) arr.push((val >> i) & 1); }
  const size = 17 + ver * 4;
  const m = Array.from({ length: size }, () => new Array(size).fill(-1));
  const set = (x, y, v) => { if (x >= 0 && y >= 0 && x < size && y < size) m[y][x] = v; };
  function finder(x0, y0) { for (let dy = -1; dy < 8; dy++) for (let dx = -1; dx < 8; dx++) { const x = x0 + dx, y = y0 + dy; if (x < 0 || y < 0 || x >= size || y >= size) continue; const ring = Math.max(Math.abs(dx - 3), Math.abs(dy - 3)); m[y][x] = (ring === 3 || ring <= 1) ? 1 : 0; } }
  finder(0, 0); finder(size - 7, 0); finder(0, size - 7);
  for (let i = 8; i < size - 8; i++) { m[6][i] = m[i][6] = (i % 2 === 0) ? 1 : 0; }
  for (const cy of align) for (const cx of align) {
    if ((cx < 9 && cy < 9) || (cx > size - 10 && cy < 9) || (cx < 9 && cy > size - 10)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) m[cy + dy][cx + dx] = (Math.max(Math.abs(dx), Math.abs(dy)) !== 1) ? 1 : 0;
  }
  set(8, size - 8, 1); // dark module
  // reserve format areas
  for (let i = 0; i < 9; i++) { if (m[8][i] === -1) m[8][i] = 2; if (m[i][8] === -1) m[i][8] = 2; }
  for (let i = 0; i < 8; i++) { if (m[8][size - 1 - i] === -1) m[8][size - 1 - i] = 2; if (m[size - 1 - i][8] === -1) m[size - 1 - i][8] = 2; }
  // data placement, mask 0: (row+col) even -> flip
  let bi = 0, upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (m[row][c] !== -1) continue;
        let bit = bi < finalBits.length ? finalBits[bi++] : 0;
        if ((row + c) % 2 === 0) bit ^= 1;
        m[row][c] = bit;
      }
    }
    upward = !upward;
  }
  // format bits: ECC M = 00, mask 0 -> data 00000, BCH + mask 0x5412
  let fmt = 0; { let d = 0; for (let i = 0; i < 10; i++) d = (d << 1) ^ (((d >> 9) & 1) ? 0x537 : 0); fmt = ((0 << 10) | d) ^ 0x5412; }
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    if (i < 6) m[i][8] = bit; else if (i < 8) m[i + 1][8] = bit; else m[size - 15 + i][8] = bit;
    if (i < 8) m[8][size - i - 1] = bit; else if (i < 9) m[8][7] = bit; else m[8][15 - i - 1] = bit;
  }
  set(8, size - 8, 1);
  return m.map(row => row.map(v => (v === 1 ? '1' : '0')).join(''));
}

/* ---------------- family pairing server ------------------------------ */
function lanIp() {
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) for (const a of ifs[name] || [])
    if (a.family === 'IPv4' && !a.internal) return a.address;
  return '127.0.0.1';
}
function createFamily(userDataDir) {
  const file = path.join(userDataDir, 'family.json');
  let store = { installId: crypto.randomBytes(8).toString('hex'), devices: [] };
  try { const raw = JSON.parse(fs.readFileSync(file, 'utf8')); if (raw && raw.installId) store = raw; } catch (e) {}
  const save = () => { try { fs.mkdirSync(userDataDir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(store, null, 2)); } catch (e) {} };
  save();
  let pairToken = crypto.randomBytes(9).toString('hex'); // NEW every launch
  let server = null, port = 0;
  const page = `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
<title>Jarvis Family</title><body style="font-family:sans-serif;background:#000;color:#fff;padding:24px">
<h2>Jarvis Family</h2><p>Only share if YOU agree. Jarvis sees your location only while this page is open. Close the page to stop.</p>
<label>Your name (Mom, Dad, your name)<br><input id=n style="font-size:20px;padding:8px;width:90%"></label>
<p><label><input type=checkbox id=ok> I agree to share my location with this Jarvis</label></p>
<button id=b style="font-size:20px;padding:12px 20px">Share my location</button>
<button id=c style="font-size:18px;padding:12px">Check in only (no GPS)</button>
<p id=s></p><button id=stop style="display:none;font-size:22px;padding:14px;background:#c00;color:#fff">STOP RINGING</button><script>
var ringTimer=null,ringCtx=null,ringTimeout=null,lastRing=0;
function stopRing(){if(ringTimer)clearInterval(ringTimer);clearTimeout(ringTimeout);ringTimer=null;document.getElementById('s').textContent='Ringing stopped.';document.body.style.background='#000';document.getElementById('stop').style.display='none';if(navigator.vibrate)navigator.vibrate(0);}
document.getElementById('stop').onclick=stopRing;
function startRing(){if(ringTimer)return;document.getElementById('stop').style.display='block';document.getElementById('s').textContent='Jarvis is ringing this phone! Tap STOP RINGING.';
try{ringCtx=ringCtx||new (window.AudioContext||window.webkitAudioContext)();}catch(e){}
var flash=false;var beep=function(){flash=!flash;document.body.style.background=flash?'#700':'#000';if(navigator.vibrate)navigator.vibrate(400);
if(ringCtx){try{var o=ringCtx.createOscillator(),g=ringCtx.createGain();o.frequency.value=880;g.gain.value=0.25;o.connect(g);g.connect(ringCtx.destination);o.start();o.stop(ringCtx.currentTime+0.45);}catch(e){}}};
beep();ringTimer=setInterval(beep,900);ringTimeout=setTimeout(stopRing,60000);}
function poll(){if(!dev||!sec)return;fetch('/poll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({deviceId:dev,secret:sec})}).then(r=>r.json()).then(j=>{if(j.ring && j.ringUntil>lastRing){
  if(ringTimer)stopRing();
  lastRing=j.ringUntil;
  startRing();
}}).catch(function(){});}
setInterval(poll,3000);
var T=new URLSearchParams(location.search).get('t');
var dev=localStorage.jarvisFamilyDevice||'';var sec=localStorage.jarvisFamilySecret||'';
function post(extra){var body=Object.assign({token:T,deviceId:dev,secret:sec,name:document.getElementById('n').value},extra);
fetch('/loc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json()).then(j=>{
if(j.deviceId){dev=j.deviceId;sec=j.secret;localStorage.jarvisFamilyDevice=dev;localStorage.jarvisFamilySecret=sec;}
document.getElementById('s').textContent=j.message||'Saved.';}).catch(()=>{document.getElementById('s').textContent='Could not reach Jarvis. Same Wi-Fi?';});}
document.getElementById('b').onclick=function(){if(!document.getElementById('ok').checked){alert('Tap I agree first.');return;}
if(!navigator.geolocation){document.getElementById('s').textContent='This phone browser blocks GPS here. Use Check in.';return;}
navigator.geolocation.watchPosition(function(p){post({lat:p.coords.latitude,lon:p.coords.longitude,acc:p.coords.accuracy});
document.getElementById('s').textContent='Sharing. Keep this page open.';},
function(e){document.getElementById('s').textContent='GPS blocked by the phone browser (needs a secure page). Tap Check in only — Jarvis will know you checked in, not your map spot.';},
{enableHighAccuracy:true});};
document.getElementById('c').onclick=function(){if(!document.getElementById('ok').checked){alert('Tap I agree first.');return;}post({checkin:true});};
</script></body>`;
  function start() {
    if (server) return Promise.resolve(port);
    return new Promise(resolve => {
      server = http.createServer((req, res) => {
        if (req.method === 'GET' && req.url.startsWith('/pair')) {
          const t = new URL(req.url, 'http://x').searchParams.get('t');
          res.writeHead(t === pairToken ? 200 : 403, { 'Content-Type': 'text/html' });
          res.end(t === pairToken ? page : 'Old QR code. Scan the new one in Jarvis Settings.');
          return;
        }
        if (req.method === 'POST' && req.url === '/poll') { // v2.19 ring lost phone (page open only, honest)
          let body = ''; req.on('data', c => { body += c; if (body.length > 4096) req.destroy(); });
          req.on('end', () => { let j = {}; try { j = JSON.parse(body); } catch (e) {}
            const dev = store.devices.find(d => d.id === j.deviceId && d.secret === j.secret);
            if (dev) dev.lastSeen = Date.now();
            res.writeHead(dev ? 200 : 403, { 'Content-Type': 'application/json' });
            const ringUntil = dev && dev.ringUntil > Date.now() ? dev.ringUntil : 0;
            res.end(JSON.stringify({ ring: !!ringUntil, ringUntil })); });
          return;
        }
        if (req.method === 'POST' && req.url === '/loc') {
          let body = ''; req.on('data', c => { body += c; if (body.length > 4096) req.destroy(); });
          req.on('end', () => {
            let j = {}; try { j = JSON.parse(body); } catch (e) {}
            const name = String(j.name || '').trim().slice(0, 40);
            let dev = store.devices.find(d => d.id === j.deviceId && d.secret === j.secret);
            if (!dev) {
              if (j.token !== pairToken || !name) { res.writeHead(403, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ message: 'Scan the QR in Jarvis Settings and type your name.' })); return; }
              dev = { id: crypto.randomBytes(8).toString('hex'), secret: crypto.randomBytes(16).toString('hex'), name, pairedAt: Date.now() };
              store.devices.push(dev);
            }
            if (name) dev.name = name;
            dev.lastSeen = Date.now();
            if (Number.isFinite(j.lat) && Number.isFinite(j.lon)) { dev.lat = j.lat; dev.lon = j.lon; dev.acc = j.acc || null; dev.moving = dev.prevLat != null && (Math.abs(dev.prevLat - j.lat) > 0.0002 || Math.abs(dev.prevLon - j.lon) > 0.0002); dev.prevLat = j.lat; dev.prevLon = j.lon; }
            if (j.checkin) dev.checkinAt = Date.now();
            save();
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ deviceId: dev.id, secret: dev.secret, message: 'Saved, ' + dev.name + '. Jarvis can find you now while you share.' }));
          });
          return;
        }
        res.writeHead(404); res.end('Jarvis Family');
      });
      server.on('error', () => resolve(0));
      server.listen(8791, '0.0.0.0', () => { port = 8791; resolve(port); });
    });
  }
  return {
    async info() {
      await start();
      const url = 'http://' + lanIp() + ':' + (port || 8791) + '/pair?t=' + pairToken;
      let qr = []; try { qr = qrMatrix(url); } catch (e) {}
      return { url, qr, installId: store.installId, devices: this.list() };
    },
    newToken() { pairToken = crypto.randomBytes(9).toString('hex'); return this.info(); },
    list() { return store.devices.map(d => ({ id: d.id, name: d.name, lat: d.lat, lon: d.lon, acc: d.acc, moving: !!d.moving, lastSeen: d.lastSeen || null, checkinAt: d.checkinAt || null })); },
    ring(who) { const w = String(who || '').toLowerCase();
      const dev = store.devices.find(d => d.id === who) ||
        store.devices.find(d => d.name.toLowerCase() === w) ||
        store.devices.find(d => w && d.name.toLowerCase().includes(w)) ||
        (!w && store.devices.length === 1 ? store.devices[0] : null) // 'ring my phone' only;
      if (!dev) return { ok: false, message: 'I do not have that phone saved yet. They scan the QR in Settings, Family, and tap I agree themselves first.' };
      dev.ringUntil = Date.now() + 60000; save();
      return { ok: true, name: dev.name, message: 'Ringing ' + dev.name + ' now for one minute. Honest limit: the family page must be open on that phone, and the phone must be on this Wi-Fi.' }; },
    remove(id) { store.devices = store.devices.filter(d => d.id !== id); save(); return this.list(); },
    _qrMatrix: qrMatrix, _store: () => store
  };
}
module.exports = { createFamily, qrMatrix };

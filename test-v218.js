'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { qrMatrix, createFamily } = require('./family');
let pass = 0, fail = 0;
const ok = (name, cond) => { console.log((cond ? 'PASS' : 'FAIL') + ' ' + name); cond ? pass++ : fail++; };
const rend = fs.readFileSync(path.join(__dirname, 'renderer.js'), 'utf8');
const idx = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const main = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');

const m = qrMatrix('http://192.168.1.50:8791/pair?t=0123456789abcdef01');
ok('qr size 33 (v4)', m.length === 33 && m.every(r => r.length === 33));
ok('qr finder TL', m[0].slice(0, 7) === '1111111' && m[1][0] === '1' && m[1][1] === '0');
ok('qr dark module', m[33 - 8][8] === '1');
ok('no X button panels', !/jarvisPanelHead.*button/.test(rend) && !idx.includes('appPanelClose'));
ok('research workspace', rend.includes('showResearch') && rend.includes('CHART //') && idx.includes('.newsCard.chart'));
ok('zoom middle', rend.includes('zoomMiddle') && /click\|zoom/.test(rend));
ok('family settings QR', idx.includes('familyQr') && idx.includes('track Mom'));
ok('track voice', rend.includes('trackFamily') && rend.includes('big map'));
ok('learn daily owner', rend.includes('jarvisLearnDaily') && main.includes("kind === 'learn'"));
ok('self upgrade', rend.includes('upgrade yourself') && main.includes("kind === 'upgrade'"));
ok('brain bigger', rend.includes('ollamaPull') && /brain/.test(rend));
ok('games gta war thunder', rend.includes('Grand Theft Auto V') && rend.includes('War Thunder') && rend.includes('banned'));
ok('school canvas no password', rend.includes('never see or save your password') && rend.includes('not submit graded'));
ok('devices scan', rend.includes('Scanning your house devices'));
ok('voice section removed', !idx.includes('kokoroVoiceSelect'));
ok('version 2.20', JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).version === '2.29.0');
ok('family in build files', JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8')).build.files.includes('family.js'));

function post(port, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({ host: '127.0.0.1', port, path: '/loc', method: 'POST', headers: { 'Content-Type': 'application/json' } },
      res => { let b = ''; res.on('data', c => b += c); res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(b || '{}') })); });
    req.on('error', reject); req.end(data);
  });
}
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-fam-'));
  const fam = createFamily(dir,true);
  const info = await fam.info();
  const port=Number(new URL(info.url).port);
  ok('family url+qr', /\/pair\?t=/.test(info.url) && info.qr.length >= 25);
  // Simulate another local process already holding the default pairing port.
  const busy=createFamily(fs.mkdtempSync(path.join(os.tmpdir(),'jarvis-busy-')),true,port);
  const [first,second]=await Promise.all([busy.info(),busy.info()]);
  ok('busy port falls back and concurrent refreshes share one listener',
    !!first.url && new URL(first.url).port!==String(port) && second.url===first.url && first.qr.length>20);
  busy.close();
  const token = info.url.split('t=')[1];
  const bad = await post(port, { agree:true, token: 'wrong', name: 'Mom', lat: 1, lon: 2 });
  ok('wrong token refused', bad.status === 403 && fam.list().length === 0);
  const denied = await post(port,{token,name:'Mom',lat:28.02,lon:-82.36});
  ok('explicit consent required',denied.status===403&&fam.list().length===0);
  const good = await post(port, { agree:true, token, name: 'Mom', lat: 28.02, lon: -82.36, acc: 10 });
  ok('pair mom saved', good.status === 200 && fam.list()[0].name === 'Mom' && fam.list()[0].lat === 28.02);
  const again = await post(port, { agree:true,deviceId: good.body.deviceId, secret: good.body.secret, name: 'Mom', lat: 28.03, lon: -82.36 });
  ok('saved phone updates, moving', again.status === 200 && fam.list()[0].moving === true);
  const saved=createFamily(dir,true);
  const restarted=await saved.info();
  ok('restart changes QR and keeps install ID',new URL(restarted.url).search!==new URL(info.url).search && restarted.installId===info.installId);
  ok('saved phone survives restart',saved.list()[0].name==='Mom' && !!saved.list()[0].fixAt);
  const clear=await post(port,{deviceId:good.body.deviceId,secret:good.body.secret,clear:true});
  ok('stop sharing clears GPS without unpairing',clear.status===200&&fam.list()[0].lat==null);
  const info2 = await fam.newToken();
  ok('new QR token differs',info2.url!==info.url && info2.qr.join('')!==info.qr.join(''));
  const stale=await fetch(info.url);
  ok('old QR refused after rotation',stale.status===403);
  const fresh=await fetch(info2.url);
  ok('new QR opens the consent page',fresh.status===200 && (await fresh.text()).includes('I agree'));
  ok('saved phone survives QR rotation',fam.list().length===1 && fam.list()[0].name==='Mom');
  fam.close();saved.close();
  ok('separate install data', createFamily(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-fam2-'))).list().length === 0);
  console.log(pass + '/' + (pass + fail) + ' pass');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

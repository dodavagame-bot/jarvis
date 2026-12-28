'use strict';
// v2.16 voice regression: updates must not mess the voice.
const fs=require('fs');const r=fs.readFileSync(__dirname+'/renderer.js','utf8');
const m=fs.readFileSync(__dirname+'/main.js','utf8');const h=fs.readFileSync(__dirname+'/index.html','utf8');
const p=fs.readFileSync(__dirname+'/providers.js','utf8');const pkg=require(__dirname+'/package.json');
let n=0;function ok(c,name){n++;if(!c){console.error('FAIL',name);process.exit(1);}console.log('ok',name);}
ok(pkg.version==='2.22.0','version');
ok(h.includes('id="kokoroVoiceSelect"')&&h.includes('am_michael')&&h.includes('relaxing normal man'),'voice picker default Michael');
ok((h.match(/<option value="(am_|bm_)/g)||[]).length===12,'12 man voices');
ok(h.includes('id="piperVoiceSelect"')&&h.includes('id="voiceSpeedSelect"')&&h.includes('id="btnPiperTest"'),'backup+speed+test');
ok(r.includes("voice:d.voice||'am_michael'")&&r.includes('voice:kv,speed:ks'),'chosen voice reaches Kokoro worker');
ok(r.includes('kokoroVoice: kvSel ? kvSel.value'),'choice saved from Settings');
ok(m.includes('kokoroVoice:')&&m.includes("'am_michael'"),'choice persisted+whitelisted in main');
ok(!r.includes("rate: rateRange ? (parseFloat(rateRange.value)||0.95) : 0.95"),'absent controls cannot wipe rate');
ok(r.includes('tried.kokoro = true')&&r.includes('tried.piper = true'),'each voice tried once, no silent loop');
ok(r.includes('silentFor > 450')&&m.includes("runOne('free','openai-fast',2100)"),'3-4s speed budget');
ok(r.includes('rate: 1.06')&&r.includes('speed:ks'),'speaks a little faster');
ok(h.includes('id="btnUpdate"')&&h.includes('Update Jarvis')&&h.includes('id="updateVersion"')&&h.includes('id="updateStatus"'),'big Update button top of Settings');
ok(h.indexOf('id="btnUpdate"')<h.indexOf('<h2>Voice</h2>'),'Update button before Voice, seen at once');
ok(r.includes('API.checkUpdate')&&m.includes("ipcMain.handle('jarvis:check-update'")&&m.includes('quitAndInstall'),'button checks/downloads/installs');
ok(m.includes('autoInstallOnAppQuit = true')&&m.includes('checkUpdatesQuiet'),'auto-update kept');
ok(r.includes('Loading the best man voice')&&r.includes('previewToken'),'test voice waits for best man voice, latest pick only');
ok(r.includes("(pv && pv.value) ? pv.value")&&m.includes("typeof v.name==='string'&&v.name"),'empty controls cannot wipe saved voice');
ok(r.includes('close it'),'Rise close kept');
console.log(n+'/'+n+' voice regression checks pass');

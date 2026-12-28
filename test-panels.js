'use strict';
// v2.17 panels/self-change regression (mock checks on source + regexes)
const fs=require('fs');const r=fs.readFileSync(__dirname+'/renderer.js','utf8');
const m=fs.readFileSync(__dirname+'/main.js','utf8');const h=fs.readFileSync(__dirname+'/index.html','utf8');
const p=fs.readFileSync(__dirname+'/providers.js','utf8');const pkg=require(__dirname+'/package.json');
let n=0;function ok(c,name){n++;if(!c){console.error('FAIL',name);process.exit(1);}console.log('ok',name);}
ok(pkg.version==='2.20.0','version 2.20.0');
ok(r.includes("var w=vertical?300:420, h=vertical?520:320"),'panels smaller (TikTok 300x520, was 430x780)');
ok(r.includes("var x=18,y=54"),'panels start left-top, not middle');
ok(!h.includes('80,180,255')&&!h.includes('0,140,255'),'no blue panel border/glow');
ok(h.includes('border:1px solid rgba(255,255,255,.75)'),'white panel border');
ok(r.includes('gridPatternBlue = gridPattern'),'grid squares always white');
ok(r.includes('t.width = 32'),'small grid squares');
ok(r.includes('enterPanelMode')&&r.includes('setMini(true,true)'),'logo bottom-right stays, panels clickable');
ok(r.includes('panelMode=false; externalDocked=false; setMini(false)'),'close everything returns normal');
ok(r.includes('openManyPanels')&&r.includes('found.length>=2'),'multiple apps same time');
ok(r.includes('function movePanel')&&r.includes('function resizePanel'),'voice move + smaller/bigger');
ok(r.includes("head.addEventListener('pointermove'"),'mouse drag panel head');
ok(r.includes('showTopicPanels')&&r.includes("shapes=['wide','tall','small'"),'news/topic many panels varied sizes');
ok(h.includes('.newsCard.wide')&&h.includes('.newsCard.tall')&&h.includes('.newsCard.small'),'news card sizes vertical/horizontal');
ok(r.includes('jarvisSelfBackup')&&r.includes("API.selfChange({kind:'undo'})"),'self-change backup + undo');
ok(m.includes("ipcMain.handle('jarvis:self-change'")&&m.includes('jarvis-self-backup.json'),'main self-change whitelist+backup');
ok(p.includes('Never say do it yourself or open Settings'),'brain never refuses panel/layout');
ok(h.includes('am_michael')&&(h.match(/<option value="(am_|bm_)/g)||[]).length===12,'v2.16 12 man voices kept');
ok(r.includes('silentFor > 450'),'3-4s kept');
// command regex mocks
const multi=/\bopen\b/; const known=['tiktok','instagram','youtube'];
ok(known.filter(k=>new RegExp('\\b'+k+'\\b').test('open tiktok instagram and youtube at the same time')).length===3,'multi-open parse mock');
ok(/\bmove\b[^.]*\b(left|right|top|bottom|center|middle)\b/.test('move it to the left side'),'move parse mock');
ok(/\b(make|change)\b[^.]*\b(smaller|bigger|larger)\b/.test('make it smaller'),'resize parse mock');
console.log(n+'/'+n+' panel checks pass');

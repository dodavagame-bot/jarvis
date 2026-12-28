'use strict';
/* second.js — Jarvis second-monitor dashboard (different from main):
 * clock/date, weather, PC stats, status line, and the 3D model area.
 * Light: one small WebGL canvas, timers at 1s/5s, weather every 15 min. */
(function () {
  var API = window.jarvis || null;
  var $ = function (id) { return document.getElementById(id); };

  // ---------------------------------------------------------- clock ----
  function tickClock() {
    var now = new Date();
    var h = now.getHours(), ap = h >= 12 ? 'PM' : 'AM';
    var h12 = h % 12 || 12;
    $('clock').textContent = h12 + ':' + String(now.getMinutes()).padStart(2, '0') + ' ' + ap;
    $('dateLine').textContent = now.toLocaleDateString(undefined,
      { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }
  tickClock(); setInterval(tickClock, 1000);

  // -------------------------------------------------------- weather ----
  var city = 'Tampa';
  function loadWeather() {
    $('weatherHead').textContent = 'Weather — ' + city;
    fetch('https://geocoding-api.open-meteo.com/v1/search?name=' +
      encodeURIComponent(city) + '&count=1&language=en&format=json')
      .then(function (r) { return r.json(); })
      .then(function (g) {
        var place = g && g.results && g.results[0];
        if (!place) throw new Error('city not found');
        return fetch('https://api.open-meteo.com/v1/forecast?latitude=' + place.latitude +
          '&longitude=' + place.longitude +
          '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m' +
          '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
          '&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=1');
      })
      .then(function (r) { return r.json(); })
      .then(function (w) {
        var c = w.current || {}, d = w.daily || {};
        $('weatherBig').textContent = Math.round(c.temperature_2m) + '°F';
        $('weatherSmall').textContent =
          'Feels like ' + Math.round(c.apparent_temperature) + '° · High ' +
          Math.round(d.temperature_2m_max && d.temperature_2m_max[0]) + '° / Low ' +
          Math.round(d.temperature_2m_min && d.temperature_2m_min[0]) + '° · Rain chance ' +
          ((d.precipitation_probability_max && d.precipitation_probability_max[0]) || 0) +
          '% · Humidity ' + Math.round(c.relative_humidity_2m) + '% · Wind ' +
          Math.round(c.wind_speed_10m) + ' mph';
      })
      .catch(function () {
        $('weatherBig').textContent = 'Weather offline';
        $('weatherSmall').textContent = 'No internet answer right now — clock and PC stats still work.';
      });
  }

  // ------------------------------------------------------ PC stats -----
  function loadStats() {
    if (!API || !API.systemStats) return;
    API.systemStats().then(function (s) {
      if (!s) return;
      $('cpuLine').textContent = 'CPU ' + s.cpuPct + '% · ' + s.cpus + ' cores';
      $('cpuBar').style.width = Math.min(100, s.cpuPct) + '%';
      $('ramLine').textContent = 'Memory ' + s.ramUsedGb + ' / ' + s.ramTotalGb + ' GB (' + s.ramPct + '%)';
      $('ramBar').style.width = Math.min(100, s.ramPct) + '%';
      $('sysLine').textContent = (s.hostname || '') + (s.uptimeH ? ' · on for ' + s.uptimeH + ' h' : '');
    }).catch(function () {});
  }
  loadStats(); setInterval(loadStats, 5000);

  if (API && API.getState) {
    API.getState().then(function (s) {
      if (s && s.city) city = s.city;
      if (s && s.setup && s.setup.assistantName) $('ring').textContent = s.setup.assistantName;
      loadWeather();
    }).catch(function () { loadWeather(); });
  } else loadWeather();
  setInterval(loadWeather, 15 * 60 * 1000);

  if (API && API.onSecondStatus) {
    API.onSecondStatus(function (text) {
      if (!text) return;
      var t = String(text).replace(/\s+/g, ' ').trim();
      $('statusLine').textContent = t.length > 150 ? t.slice(0, 147) + '…' : t;
    });
  }

  // ------------------------------------------------------- 3D area -----
  var host = $('modelCanvas');
  var renderer = null, scene = null, camera = null, group = null, geo = null;
  var activeWeb=null, webName='',webReady=false,webScale=1,webClose=null;
  var fitDistance=128,modelZoom=1,dirty=true,previousFrame=0,shadow;
  var dragging = false, px = 0, py = 0, raf = 0, spinOn = true;
  function init3d() {
    if (typeof THREE === 'undefined' || renderer) return !!renderer;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.3));
    renderer.outputEncoding=THREE.sRGBEncoding;
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 5000);
    camera.position.set(0, 14, 128); camera.lookAt(0, 0, 0);
    scene.add(new THREE.HemisphereLight(0xf0f6ff,0x73585f,.82));
    var key = new THREE.DirectionalLight(0xfff6e9,1.48);
    key.position.set(55,85,55); scene.add(key);
    var rim = new THREE.DirectionalLight(0xc9e4ff,1.8);
    rim.position.set(-60,45,-85); scene.add(rim);
    var fill = new THREE.DirectionalLight(0xffe1e4,.56);
    fill.position.set(0,12,90); scene.add(fill);
    group = new THREE.Group(); scene.add(group);
    // Fade the contact shadow into the floor without a shadow-map render pass.
    var texels=new Uint8Array(64*64*4);
    for(var k=0;k<4096;k++){
      var d=Math.hypot((k%64-31.5)/32,(Math.floor(k/64)-31.5)/32);
      texels[k*4+3]=Math.floor(218*Math.pow(Math.max(0,1-d*d),2));
    }
    var map=new THREE.DataTexture(texels,64,64,THREE.RGBAFormat);map.needsUpdate=true;
    shadow=new THREE.Mesh(new THREE.PlaneGeometry(105,52),new THREE.MeshBasicMaterial({map:map,transparent:true,depthWrite:false}));
    shadow.rotation.x=-Math.PI/2;shadow.position.y=-15;scene.add(shadow);
    var grid=new THREE.GridHelper(140,28,0x85858e,0x474751);
    grid.position.y=-15.3;grid.material.transparent=true;grid.material.opacity=.22;
    scene.add(grid);
    var el = renderer.domElement;
    el.addEventListener('pointerdown', function (e) {
      dragging = true; px = e.clientX; py = e.clientY;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      group.rotation.y += (e.clientX - px) * 0.01;
      group.rotation.x += (e.clientY - py) * 0.01;dirty=true;
      px = e.clientX; py = e.clientY;
    });
    el.addEventListener('pointerup', function () { dragging = false; });
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      updateCamera(modelZoom*Math.exp(-e.deltaY*.001));
    }, { passive: false });
    resize(); loop();
    return true;
  }
  function resize() {
    if (!renderer) return;
    var w = host.clientWidth || 600, h = host.clientHeight || 600;
    renderer.setSize(w, h);
    camera.aspect=w/h;camera.updateProjectionMatrix();updateCamera(modelZoom);
  }
  function updateCamera(zoom){
    modelZoom=Math.min(2.4,Math.max(.52,zoom));
    var z=fitDistance/Math.min(camera.aspect||1,1)/modelZoom;
    camera.position.set(0,z*.22,z);camera.lookAt(0,0,0);dirty=true;
  }
  window.addEventListener('resize',resize);
  function paint(){
    if(!renderer || !group || activeWeb)return;
    shadow.rotation.z=group.rotation.y;
    renderer.render(scene,camera);dirty=false;
  }
  function loop(now) {
    raf=requestAnimationFrame(loop);
    if(activeWeb || document.hidden || !renderer)return;
    now=now||0;
    var delta=now-previousFrame;
    if(delta<30 && !dirty)return;
    previousFrame=now;
    if(!dragging && spinOn && group){
      group.rotation.y+=Math.max(0,Math.min(70,delta))*.00025;
      dirty=true;
    }
    if(dirty)paint();
  }
  function clearModel(){
    var resources=new Set();
    group.traverse(function(m){
      if(m.geometry)resources.add(m.geometry);
      if(m.material)(Array.isArray(m.material)?m.material:[m.material]).forEach(function(t){resources.add(t);});
      if(m.isInstancedMesh && m.dispose)resources.add(m);
    });
    while(group.children.length)group.remove(group.children[0]);
    resources.forEach(function(t){t.dispose();});
    geo=null;dirty=true;
  }
  function showGeometry(name, geometry) {
    if (!init3d()) return;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    var s = geometry.boundingSphere;
    geometry.translate(-s.center.x, -s.center.y, -s.center.z);
    var scale = 32 / (s.radius || 1);
    geometry.scale(scale, scale, scale);
    clearModel();geo=geometry;fitDistance=114;updateCamera(1);
    group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: 0xd9dade, metalness: 0.25, roughness: 0.4 })));
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      wireframe: true, color: 0xff2d55, transparent: true, opacity: 0.16 })));
    group.rotation.set(-0.3, 0.6, 0);
    $('modelName').textContent = name || 'Model';
  }
  function positionsToGeo(pos) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return g;
  }
  function parseSTL(buffer) {
    var dv = new DataView(buffer), pos = [], count = 0, binary = false;
    if (buffer.byteLength >= 84) {
      count = dv.getUint32(80, true);
      if (84 + count * 50 === buffer.byteLength) binary = true;
    }
    if (binary) {
      for (var i = 0; i < count; i++) {
        var off = 84 + i * 50 + 12;
        for (var v = 0; v < 3; v++) pos.push(
          dv.getFloat32(off + v * 12, true),
          dv.getFloat32(off + v * 12 + 4, true),
          dv.getFloat32(off + v * 12 + 8, true));
      }
    } else {
      var text = new TextDecoder('utf-8').decode(buffer);
      var re = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g, m;
      while ((m = re.exec(text))) pos.push(+m[1], +m[2], +m[3]);
    }
    return new Float32Array(pos);
  }
  function parseOBJ(text) {
    var verts = [], pos = [];
    function pushIdx(tok) {
      var idx = parseInt(tok.split('/')[0], 10);
      if (isNaN(idx)) return;
      if (idx < 0) idx = verts.length / 3 + idx + 1;
      var v = verts.slice((idx - 1) * 3, (idx - 1) * 3 + 3);
      if (v.length === 3) pos.push(v[0], v[1], v[2]);
    }
    String(text).split(/\r?\n/).forEach(function (line) {
      var p = line.trim().split(/\s+/);
      if (p[0] === 'v' && p.length >= 4) verts.push(+p[1], +p[2], +p[3]);
      else if (p[0] === 'f' && p.length >= 4) {
        for (var i = 2; i < p.length - 1; i++) { pushIdx(p[1]); pushIdx(p[i]); pushIdx(p[i + 1]); }
      }
    });
    return new Float32Array(pos);
  }
  // Minimal GLB/glTF reader: positions + indices, embedded buffer only.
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
      if (stride === comps * Arr.BYTES_PER_ELEMENT) {
        return new Arr(bin, start, acc.count * comps);
      }
      var out = new Arr(acc.count * comps), dv = new DataView(bin);
      var getter = { 5126: 'getFloat32', 5123: 'getUint16', 5125: 'getUint32', 5121: 'getUint8' }[acc.componentType];
      for (var i = 0; i < acc.count * comps; i++) {
        out[i] = dv[getter](start + Math.floor(i / comps) * stride + (i % comps) * Arr.BYTES_PER_ELEMENT, true);
      }
      return out;
    }
    (json.meshes || []).forEach(function (mesh) {
      (mesh.primitives || []).forEach(function (prim) {
        if (prim.attributes == null || prim.attributes.POSITION == null) return;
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
  function loadBuffer(name, buffer) {
    var pos = null;
    try {
      if (/\.obj$/i.test(name)) pos = parseOBJ(new TextDecoder('utf-8').decode(buffer));
      else if (/\.glb$/i.test(name)) pos = parseGLB(buffer);
      else if (/\.gltf$/i.test(name)) {
        var json = JSON.parse(new TextDecoder('utf-8').decode(buffer));
        var uri = json.buffers && json.buffers[0] && json.buffers[0].uri;
        if (!uri || uri.indexOf('data:') !== 0) {
          $('modelHint').textContent = 'That .gltf keeps its model data in a separate file. Use the .glb version instead — one file, everything inside.';
          return false;
        }
        var b64 = uri.split(',')[1] || '';
        var binStr = atob(b64), bytes = new Uint8Array(binStr.length);
        for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        pos = parseGLTF(json, bytes.buffer);
      } else pos = parseSTL(buffer);
    } catch (e) { pos = null; }
    if (!pos || pos.length < 9) {
      $('modelHint').textContent = 'That file did not contain a readable 3D model.';
      return false;
    }
    showGeometry(name, positionsToGeo(pos));
    $('modelHint').textContent = 'Drag to spin it 360°. Scroll to zoom.';
    return true;
  }
  function box(w, h, d, x, y, z) {
    var g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  }
  function mergeGeos(list) {
    var pos = [];
    list.forEach(function (g) {
      var ng = g.index ? g.toNonIndexed() : g;
      var arr = ng.attributes.position.array;
      for (var i = 0; i < arr.length; i++) pos.push(arr[i]);
    });
    return positionsToGeo(new Float32Array(pos));
  }
  function mat(color, metal, rough, emissive) {
    return new THREE.MeshStandardMaterial({ color: color, metalness: metal == null ? 0.6 : metal,
      roughness: rough == null ? 0.32 : rough,
      emissive: emissive || 0x000000, emissiveIntensity: emissive ? 0.9 : 0 });
  }
  function addMesh(parent, geo, material, x, y, z, rx, ry, rz) {
    var m = new THREE.Mesh(geo, material);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m); return m;
  }
  function showGroup(name, model, rotX) {
    if (!init3d()) return;
    clearModel();
    var bounds=new THREE.Box3().setFromObject(model);
    var center=bounds.getCenter(new THREE.Vector3());model.position.sub(center);
    fitDistance=Math.max(78,bounds.getSize(new THREE.Vector3()).length()*1.55);
    updateCamera(1);
    group.add(model);
    group.rotation.set(rotX == null ? 0.04 : rotX, -0.64, 0);
    $('modelName').textContent = name;
  }
  // Sections are [lengthwise x, height of centre, vertical radius, half width].
  // A superellipse gives the glass and sheet metal a shallow, rounded crown.
  function shell(parent,sections,material,power){
    var positions=[],indices=[],steps=32;
    function shape(t){return Math.sign(t)*Math.pow(Math.abs(t),power||1);}
    sections.forEach(function(s,k){
      for(var i=0;i<steps;i++){
        var a=i*Math.PI*2/steps;
        positions.push(s[0],s[1]+s[2]*shape(Math.cos(a)),s[3]*shape(Math.sin(a)));
        if(!k)continue;
        var prev=(k-1)*steps,lo=prev+i,hi=prev+(i+1)%steps;
        indices.push(lo,hi,lo+steps,hi,hi+steps,lo+steps);
      }
    });
    var geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geo.setIndex(indices);geo.computeVertexNormals();return addMesh(parent,geo,material);
  }
  function trimLine(parent,points,radius,material){
    var curve=new THREE.CatmullRomCurve3(points.map(function(p){return new THREE.Vector3(p[0],p[1],p[2]);}));
    addMesh(parent,new THREE.TubeGeometry(curve,Math.max(5,points.length*4),radius,6,false),material);
  }
  function repeatAround(parent,count,geometry,material,radius,offset,skew){
    var parts=new THREE.InstancedMesh(geometry,material,count),place=new THREE.Object3D();
    for(var i=0;i<count;i++){
      var a=i*2*Math.PI/count;
      place.position.set(Math.sin(a)*radius,Math.cos(a)*radius,offset);
      place.rotation.z=-a+(skew||0);place.updateMatrix();parts.setMatrixAt(i,place.matrix);
    }
    parts.instanceMatrix.needsUpdate=true;parent.add(parts);return parts;
  }
  function buildCar() {
    var car=new THREE.Group(),paint=mat(0xc31838,.48,.25),trim=mat(0x242832,.36,.38);
    var alloy=mat(0xcbd0da,.6,.26),glass=mat(0x183042,.42,.16),rubber=mat(0x16181c,.05,.74);
    var dark=mat(0x090c11,.15,.5),led=mat(0xf8ffff,.12,.18,0xc7eaff),red=mat(0xff303e,.16,.2,0xfe131d);
    var prof=new THREE.Shape();
    prof.moveTo(-36,-9);prof.quadraticCurveTo(-38,2,-34,3.5);prof.quadraticCurveTo(-23,5,-13,4.8);
    prof.lineTo(13,4.7);prof.quadraticCurveTo(27,5,35,.4);prof.quadraticCurveTo(38,-2,36,-9);
    // Wheel arches are cut into the body, including clearance for the tyre shoulders.
    [22,-22].forEach(function(x){
      prof.lineTo(x+9,-9);prof.lineTo(x+9,-5.8);
      prof.bezierCurveTo(x+9,6.45,x-9,6.45,x-9,-5.8);
      prof.lineTo(x-9,-9);
    });
    prof.closePath();
    var panel=new THREE.ExtrudeGeometry(prof,{depth:24,bevelEnabled:true,bevelThickness:1.18,bevelSize:.75,bevelSegments:4,curveSegments:18});
    panel.translate(0,0,-12);
    addMesh(car,panel,paint);
    addMesh(car,new THREE.BoxGeometry(59,2,18.4),dark,0,-8.6,0);
    shell(car,[[-28,4.4,.1,8],[-20,5.5,1.8,10.6],[-10,7.2,3.8,10.8],[-6,7.4,4.25,10.9],[2,7.2,4.2,10.8],[8,6.4,3.3,11.1],[18,4.65,.43,10.8]],glass,.64);
    shell(car,[[-21,6.7,.1,8.4],[-12,10.5,.35,8.8],[-6,11.6,.37,8.8],[2,11.4,.32,8.8],[5,10.85,.09,8.5]],paint,.42);
    [-1,1].forEach(function(side){
      function rail(coords,width,m){trimLine(car,coords.map(function(v){return [v[0],v[1],v[2]*side];}),width,m);}
      rail([[-25,4.8,10.5],[-10,10.9,9.1],[-4,11.45,9],[4,10.9,9],[16,5,11.2]],.48,paint);
      rail([[-7,5.1,11],[-7.6,10.8,9.5]],.48,trim);
      rail([[-19,5,11],[1,5.35,11.15],[16,5,11.5]],.2,alloy);
      rail([[-9,4.6,12.8],[-10,-1,13.22],[-8,-7.8,13.2],[9,-7.8,13.2],[13,4.4,12.9]],.095,trim);
      rail([[14,5.3,10.6],[13,6,13.6]],.33,trim);
      var mirror=addMesh(car,new THREE.SphereGeometry(1,14,10),paint,12.8,6.4,14.3*side);mirror.scale.set(1.9,.72,1);
      addMesh(car,new THREE.BoxGeometry(3.2,.4,.35),alloy,-6,2,side*13.25);
      addMesh(car,new THREE.BoxGeometry(26,1,1.5),trim,0,-9.4,side*12.7);
      // Light signatures, air ducts, rear exhausts and separate brake components.
      rail([[31,2.3,12.2],[34,.99,10.7],[36.45,-.4,6.9]],.52,led);
      rail([[-36.3,1,11.4],[-36.95,1,8],[-37,1,1]],.56,red);
      rail([[17,5.1,6],[25,4.45,7],[31,2.8,8.2]],.18,paint);
      addMesh(car,new THREE.BoxGeometry(1,2.4,4.2),dark,36.9,-6,side*10);
      addMesh(car,new THREE.CylinderGeometry(1.1,1.1,3,24),alloy,-36,-8.1,side*8.4,0,0,Math.PI/2);
      addMesh(car,new THREE.CircleGeometry(.85,24),dark,-37.55,-8.1,side*8.4,0,-Math.PI/2);
      [-22,22].forEach(function(x){
        var wheel=new THREE.Group();wheel.name='Wheel '+x+'/'+side;
        wheel.position.set(x,-5.9,side*11.8);if(side<0)wheel.rotation.y=Math.PI;
        var profile=[[5.1,-2.4],[6.4,-2.65],[7.2,-2.5],[7.65,-2.1],[7.8,-1.6],[7.8,1.6],[7.65,2.1],[7.2,2.5],[6.4,2.65],[5.1,2.4],[5.1,-2.4]];
        var tyre=new THREE.LatheGeometry(profile.map(function(v){return new THREE.Vector2(v[0],v[1]);}),56);
        addMesh(wheel,tyre,rubber,0,0,0,Math.PI/2);
        repeatAround(wheel,54,new THREE.BoxGeometry(.13,.12,3.6),trim,7.78,0);
        [-1,0,1].forEach(function(z){addMesh(wheel,new THREE.TorusGeometry(7.83,.062,6,56),dark,0,0,z);});
        addMesh(wheel,new THREE.TorusGeometry(6.75,.058,6,56),trim,0,0,2.63);
        addMesh(wheel,new THREE.CylinderGeometry(5.3,5.3,3,40),dark,0,0,0,Math.PI/2);
        addMesh(wheel,new THREE.CylinderGeometry(4.27,4.27,.4,40),mat(0x858792,.45,.4),0,0,1.58,Math.PI/2);
        repeatAround(wheel,20,new THREE.CircleGeometry(.14,7),dark,3.67,1.8);
        addMesh(wheel,new THREE.BoxGeometry(1.36,3.6,.42),paint,3.48,0,1.95);
        addMesh(wheel,new THREE.TorusGeometry(5.25,.35,10,50),alloy,0,0,2.25);
        [-1,1].forEach(function(sign){repeatAround(wheel,5,new THREE.BoxGeometry(.42,4.7,.36),alloy,2.97,2.31,sign*.24);});
        addMesh(wheel,new THREE.CylinderGeometry(1.35,1.35,.8,18),trim,0,0,2.35,Math.PI/2);
        repeatAround(wheel,5,new THREE.CircleGeometry(.16,10),alloy,.91,2.8);
        addMesh(wheel,new THREE.CircleGeometry(.58,20),paint,0,0,2.8);
        car.add(wheel);
      });
    });
    addMesh(car,new THREE.BoxGeometry(1.42,4.6,13.8),dark,37,-5.75,0);
    for(var y=-7.2;y<=-4.2;y+=.76)addMesh(car,new THREE.BoxGeometry(.35,.15,13.1),trim,37.85,y,0);
    addMesh(car,new THREE.BoxGeometry(5,.65,26.5),trim,35,-9.68,0);
    addMesh(car,new THREE.BoxGeometry(5,.75,26),trim,-34,-9.66,0);
    addMesh(car,new THREE.BoxGeometry(4.4,.58,26.8),trim,-33.45,7.75,0,0,0,-.14);
    [-7,7].forEach(function(z){addMesh(car,new THREE.BoxGeometry(.65,4.5,.62),trim,-32.9,5.68,z,0,0,.18);});
    return car;
  }
  function buildJet() {
    var jet=new THREE.Group(),body=mat(0x98a5b6,.42,.34),leading=mat(0x667788,.42,.37);
    var dark=mat(0x202835,.42,.39),nozzle=mat(0x3c414d,.6,.28),glass=mat(0x21405a,.5,.17);
    var seam=mat(0x45515d,.22,.49),mark=mat(0xe6e9e9,.24,.34),red=mat(0xff472c,.12,.3,0xe83725);
    var green=mat(0x13ef94,.15,.2,0x17ee82);
    shell(jet,[[-39,0,.2,2],[-37,.3,2.5,5.7],[-30,.4,4.1,8.8],[-21,.4,4.7,10.4],
      [-8,.2,5.4,10.8],[3,.15,5.9,9.8],[13,.5,5.6,6.4],[19,.4,5,5.25],[26,.28,4.25,4.45],
      [34,-.05,3.55,3.6],[45,-1.1,.2,.2]],body,.79);
    shell(jet,[[34,0,3.64,3.7],[38,-.26,2.9,2.92],[43,-.8,1.21,1.3],[45.4,-1.12,.08,.08]],leading,.98);
    // Raised canopy, gasket and structural frames.
    var canopy=addMesh(jet,new THREE.SphereGeometry(1,32,20),glass,14.6,5.1,0);
    canopy.scale.set(12.4,4.3,3.84);canopy.rotation.z=-.09;
    [8.9,19.4].forEach(function(x){
      var r=Math.sqrt(1-Math.pow((x-14.6)/12.4,2)),points=[];
      for(var j=0;j<=16;j++){
        var a=j*Math.PI/16;
        points.push([x,5.1-.09*(x-14.6)+4.36*r*Math.sin(a),3.9*r*Math.cos(a)]);
      }
      trimLine(jet,points,.17,leading);
    });
    function plate(points,depth,matl,y,angle,z){
      var sh=new THREE.Shape();
      points.forEach(function(p,i){if(i===0)sh.moveTo(p[0],p[1]);else sh.lineTo(p[0],p[1]);});
      sh.closePath();
      var plateGeo=new THREE.ExtrudeGeometry(sh,{depth:depth,bevelEnabled:true,bevelSize:.18,bevelThickness:.16,bevelSegments:2});
      plateGeo.translate(0,0,-depth/2);
      return addMesh(jet,plateGeo,matl,0,y,z||0,angle);
    }
    [-1,1].forEach(function(s){
      function sideLine(arr,width,m){
        trimLine(jet,arr.map(function(p){return [p[0],p[1],p[2]*s];}),width,m);
      }
      // Shape coordinates are in the X/Z plane. The vertical fins alone
      // stay upright. Both horizontal stabilizers and wings sweep back.
      plate([[14,4*s],[3,12*s],[-16,32*s],[-23,32*s],[-21,17*s],[-19,5*s]],1.32,body,.35,Math.PI/2);
      plate([[-20,5*s],[-34,18*s],[-41,18*s],[-37,7*s],[-33,4*s]],.98,body,.66,Math.PI/2);
      plate([[-15,0],[-29,14.3],[-35,14.3],[-34,4],[-38,0]],1.05,leading,2.6,s*.27,6.25*s);
      sideLine([[-16,1.18,31.8],[-8,1.18,23.2],[1,1.18,13.85]],.19,leading);
      sideLine([[-20,1.19,30],[-18,1.19,17],[-16.8,1.19,12]],.087,seam);
      sideLine([[-21.5,1.19,24.5],[-19,1.19,24.5],[-9.8,1.19,24.5]],.07,seam);
      sideLine([[-37.4,1.33,16],[-35.6,1.33,10]],.09,seam);
      sideLine([[-28.7,15.6,10.45],[-34.3,15.6,10.45]],.36,red);
      sideLine([[6,5.6,3.27],[14.8,5.25,3.86],[22,4.69,3.1],[26.5,4.08,1.22]],.15,dark);
      addMesh(jet,new THREE.CylinderGeometry(.48,.52,9.4,14),leading,-19,.4,s*31.9,0,0,Math.PI/2);
      addMesh(jet,new THREE.SphereGeometry(.61,10,8),s>0?green:red,-14.35,.45,s*31.9);
      // Separate engine nacelles, intake lips and exhaust nozzles.
      var engine=shell(jet,[[-37,-1.28,3.69,3.45],[-31,-1.1,4.1,4.5],[-18,-1.4,4.34,4.4],
        [-3,-2.1,4,4.1],[6,-2.48,3.67,3.85],[9,-2.22,3.54,3.75]],body,.8);
      engine.position.z=6.7*s;
      var inlet=addMesh(jet,new THREE.CircleGeometry(3.46,32),dark,9.05,-2.22,6.7*s,0,Math.PI/2);
      inlet.scale.x=1.05;
      var lip=addMesh(jet,new THREE.TorusGeometry(3.57,.28,8,36),leading,9.05,-2.22,6.7*s,0,Math.PI/2);
      lip.scale.x=1.07;
      addMesh(jet,new THREE.CylinderGeometry(3.15,3.73,5.5,24),nozzle,-38.5,-1.25,6.7*s,0,0,Math.PI/2);
      addMesh(jet,new THREE.CircleGeometry(3.12,26),dark,-41.32,-1.25,6.7*s,0,-Math.PI/2);
      [3.16,2.58,1.67].forEach(function(r){addMesh(jet,new THREE.TorusGeometry(r,.11,8,32),nozzle,-41.39,-1.25,6.7*s,0,-Math.PI/2);});
      for(var k=0;k<16;k++){
        var a=k*Math.PI/8,c=Math.cos(a),v=Math.sin(a);
        sideLine([[-40.9,-1.25+c*3.26,6.7+3.26*v],[-36.4,-1.25+c*3.77,6.7+3.77*v]],.082,leading);
      }
      addMesh(jet,new THREE.BoxGeometry(1.2,.14,5.8),mark,-12,1.22,s*20);
      addMesh(jet,new THREE.BoxGeometry(4.8,.15,1.1),mark,-12,1.22,s*20);
    });
    for(var k=0;k<7;k++){
      addMesh(jet,new THREE.BoxGeometry(.5,.18,4.9),dark,-9-k*1.13,5.55-.05*k,0);
    }
    return jet;
  }
  function buildRobot() {
    var bot = new THREE.Group();
    var shell = mat(0xe8e9ee, 0.55, 0.28);
    var dark = mat(0x17171d, 0.6, 0.35);
    var pinkGlow = mat(0xff2d55, 0.2, 0.3, 0xff2d55);
    var eyeGlow = mat(0x9be7ff, 0.1, 0.2, 0x55ccff);
    var body = addMesh(bot, new THREE.SphereGeometry(14, 28, 22), shell, 0, -2, 0);
    body.scale.set(1, 1.18, 0.82);
    addMesh(bot, new THREE.CylinderGeometry(7.5, 9, 4, 24), dark, 0, -17, 0); // base
    var head = addMesh(bot, new THREE.SphereGeometry(11, 28, 22), shell, 0, 19, 0);
    head.scale.set(1.12, 0.92, 0.95);
    var face = addMesh(bot, new THREE.SphereGeometry(9.4, 28, 22), dark, 0, 19, 2.6);
    face.scale.set(1.02, 0.78, 0.72);
    [-3.8, 3.8].forEach(function (x) {
      var eye = addMesh(bot, new THREE.SphereGeometry(1.7, 16, 12), eyeGlow, x, 20.5, 9.6);
      eye.scale.set(1, 1.35, 0.5);
    });
    addMesh(bot, new THREE.TorusGeometry(3.2, 0.45, 10, 24, Math.PI), pinkGlow, 0, 16.2, 9.8, 0, 0, Math.PI); // smile
    addMesh(bot, new THREE.CylinderGeometry(0.7, 0.7, 7, 10), dark, 0, 31, 0);
    addMesh(bot, new THREE.SphereGeometry(2.1, 16, 12), pinkGlow, 0, 35.5, 0);
    [-13.5, 13.5].forEach(function (x) { // round ears
      addMesh(bot, new THREE.CylinderGeometry(3.4, 3.4, 2, 20), pinkGlow, x, 19, 0, 0, 0, Math.PI / 2);
    });
    [-16, 16].forEach(function (x) { // arms
      var arm = addMesh(bot, new THREE.CylinderGeometry(2.6, 3.1, 17, 14), shell, x, -3, 0);
      arm.rotation.z = x < 0 ? 0.35 : -0.35;
      addMesh(bot, new THREE.SphereGeometry(3.6, 16, 12), dark, x * 1.18, -11.5, 0);
    });
    var heart = addMesh(bot, new THREE.SphereGeometry(3, 16, 12), pinkGlow, 0, 2, 10.6);
    heart.scale.set(1, 1, 0.45);
    bot.position.y = -2;
    return bot;
  }
  function sample(name) {
    if (typeof THREE === 'undefined') return;
    if (name === 'car') { showGroup('Sports Car', buildCar()); return; }
    if (name === 'jet' || name === 'plane' || name === 'airplane') { showGroup('Fighter Jet', buildJet(), 0.19); return; }
    if (name === 'robot') { showGroup('Robot', buildRobot(), -0.05); return; }
    if (name === 'house') {
      var house = new THREE.Group();
      addMesh(house, new THREE.BoxGeometry(34, 24, 28), mat(0xe8e2d4, 0.1, 0.7), 0, -4, 0);
      var roof = addMesh(house, new THREE.ConeGeometry(27, 16, 4), mat(0xb80f2e, 0.4, 0.45), 0, 16, 0);
      roof.rotation.y = Math.PI / 4; roof.scale.set(1.15, 1, 0.95);
      addMesh(house, new THREE.BoxGeometry(8, 14, 1), mat(0x4a2c17, 0.2, 0.6), 0, -9, 14.2);
      [-10, 10].forEach(function (x) {
        addMesh(house, new THREE.BoxGeometry(7, 7, 1), mat(0xffe9a8, 0.1, 0.3, 0xffc966), x, 0, 14.2);
      });
      showGroup('House', house, -0.08); return;
    }
    var shape = new THREE.Shape(); // heart
    shape.moveTo(0, -16);
    shape.bezierCurveTo(-26, 2, -18, 22, 0, 12);
    shape.bezierCurveTo(18, 22, 26, 2, 0, -16);
    var heartGeo = new THREE.ExtrudeGeometry(shape, { depth: 9, bevelEnabled: true, bevelSize: 2, bevelThickness: 2, bevelSegments: 3 });
    heartGeo.center();
    var heart = new THREE.Group();
    addMesh(heart, heartGeo, mat(0xd8113a, 0.65, 0.25, 0x550011), 0, 2, 0);
    showGroup('Heart', heart, -0.05);
  }
  // One confirmed view at a time. Loading a new model releases the old
  // scene; a failed web navigation restores the last working model.
  function clearWeb(){
    if(webClose)webClose();
    if(activeWeb)activeWeb.remove();
    activeWeb=webClose=null;webName='';webReady=false;webScale=1;dirty=true;
  }
  function openWeb(payload,reply){
    var src;
    try{src=new URL(payload.url);}catch(_){reply('','Invalid app URL.');return;}
    if(src.protocol!=='https:' || src.username || src.password){reply('','Invalid app URL.');return;}
    clearWeb();
    var web=activeWeb=document.createElement('webview');
    webName=payload.app;web.id='secondWeb';
    web.setAttribute('partition','persist:jarvis-panel');
    web.setAttribute('webpreferences','contextIsolation=yes,nodeIntegration=no,sandbox=yes');
    var timer=setTimeout(function(){
      if(web===activeWeb && !webReady){reply('','That site took too long to open.');clearWeb();}
    },4550);
    webClose=function(){
      clearTimeout(timer);
      if(!webReady)reply('','The app was replaced before it loaded.');
    };
    web.addEventListener('dom-ready',function(){
      if(web!==activeWeb)return;
      clearTimeout(timer);webReady=true;reply(webName);
    });
    web.addEventListener('did-fail-load',function(e){
      if(web!==activeWeb || e.isMainFrame===false || e.errorCode===-3)return;
      reply('','That site failed to load on the second screen.');
      clearWeb();$('statusLine').textContent='That page could not be opened.';
    });
    web.setAttribute('src',src.href);
    document.body.appendChild(web);
  }
  function handleDisplay(payload){
    if(!payload)return;
    var answered=false;
    function reply(name,error){
      if(answered)return;answered=true;
      if(payload.id && API.secondConfirm)API.secondConfirm({id:payload.id,name:name,error:error||''});
    }
    try{
      if(payload.app){openWeb(payload,reply);return;}
      var action=payload.action;
      if(action==='closeApp'){
        if(!activeWeb || (payload.target && payload.target!==webName)){reply('','That app is not open on the second screen.');return;}
        clearWeb();paint();reply('Closed the app');return;
      }
      if(action && activeWeb){
        if(!webReady){reply('','The app is still loading.');return;}
        if(action==='zoomIn'||action==='zoomOut'){
          webScale=Math.min(2.25,Math.max(.55,webScale*(action==='zoomIn'?1.2:1/1.2)));
          activeWeb.setZoomFactor(webScale);reply(action==='zoomIn'?'Zoomed in':'Zoomed out');return;
        }
        if(action==='scrollDown'||action==='scrollUp'){
          var key=action==='scrollDown'?'Down':'Up';
          activeWeb.sendInputEvent({type:'keyDown',keyCode:key});activeWeb.sendInputEvent({type:'keyUp',keyCode:key});
          reply('Scroll sent');return;
        }
        reply('','Open a model first to control spinning.');return;
      }
      if(payload.text){
        clearWeb();$('modelName').textContent=payload.title||'Jarvis';$('statusLine').textContent=payload.text;reply(payload.title||'Text');return;
      }
      if(!init3d())throw Error('3D is unavailable');
      var label='';
      if(action){
        if(action==='zoomIn'||action==='zoomOut'){
          updateCamera(modelZoom*(action==='zoomIn'?1.24:1/1.24));
          label=action==='zoomIn'?'Zoomed in':'Zoomed out';
        }else if(action==='stopSpin' || action==='startSpin'){
          spinOn=action==='startSpin';label=spinOn?'Spinning':'Spinning stopped';
        }else{reply('','That control is unavailable here.');return;}
      }else if(payload.sample && /^(car|jet|plane|airplane|house|robot|heart)$/.test(payload.sample)){
        clearWeb();sample(payload.sample);label=$('modelName').textContent;
        $('modelHint').textContent='Drag to rotate · Scroll to zoom';
      }else if(payload.base64){
        var data=atob(payload.base64),bytes=new Uint8Array(data.length);
        for(var j=0;j<data.length;j++)bytes[j]=data.charCodeAt(j);
        if(!loadBuffer(payload.name||'model',bytes.buffer)){reply('','That 3D file could not be displayed.');return;}
        clearWeb();label=payload.name||'Model';
      }else{reply('','I could not identify a model.');return;}
      paint();reply(label);
    }catch(e){reply('','The second display could not render that request.');}
  }
  if(API && API.onSecondModel)API.onSecondModel(handleDisplay);
  try{sample('car');paint();}
  catch(_){$('modelHint').textContent='3D graphics are unavailable. You can still open a web app.';}

  // Drag & drop a model file onto the second screen.
  var veil = $('dropVeil');
  window.addEventListener('dragover', function (e) { e.preventDefault(); veil.style.display = 'flex'; });
  window.addEventListener('dragleave', function (e) { if (!e.relatedTarget) veil.style.display = 'none'; });
  window.addEventListener('drop', function (e) {
    e.preventDefault(); veil.style.display = 'none';
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    file.arrayBuffer().then(function(buf){
      if(loadBuffer(file.name,buf)){clearWeb();paint();}
    }).catch(function(){$('modelHint').textContent='Could not open that file.';});
  });
})();

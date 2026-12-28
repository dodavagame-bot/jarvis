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
  var dragging = false, px = 0, py = 0, raf = 0, spinOn = true;
  function init3d() {
    if (typeof THREE === 'undefined' || renderer) return !!renderer;
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x000000, 0);
    host.appendChild(renderer.domElement);
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 5000);
    camera.position.set(0, 14, 128); camera.lookAt(0, 0, 0);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    var key = new THREE.DirectionalLight(0xffffff, 0.95);
    key.position.set(60, 90, 70); scene.add(key);
    var rim = new THREE.DirectionalLight(0xff5c8a, 0.55);
    rim.position.set(-70, -30, -60); scene.add(rim);
    group = new THREE.Group(); scene.add(group);
    // Ground shadow + faint pink grid (stays still while model spins)
    var ground = new THREE.Mesh(new THREE.CircleGeometry(52, 48),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -24; scene.add(ground);
    var grid = new THREE.GridHelper(110, 22, 0xff2d55, 0x2a2a33);
    grid.position.y = -23.8;
    if (grid.material) { grid.material.transparent = true; grid.material.opacity = 0.35; }
    scene.add(grid);
    var el = renderer.domElement;
    el.addEventListener('pointerdown', function (e) {
      dragging = true; px = e.clientX; py = e.clientY;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      group.rotation.y += (e.clientX - px) * 0.01;
      group.rotation.x += (e.clientY - py) * 0.01;
      px = e.clientX; py = e.clientY;
    });
    el.addEventListener('pointerup', function () { dragging = false; });
    el.addEventListener('wheel', function (e) {
      e.preventDefault();
      camera.position.z = Math.max(40, Math.min(360, camera.position.z + e.deltaY * 0.12));
    }, { passive: false });
    resize(); loop();
    return true;
  }
  function resize() {
    if (!renderer) return;
    var w = host.clientWidth || 600, h = host.clientHeight || 600;
    renderer.setSize(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!dragging && spinOn && group) group.rotation.y += 0.005;
    if (renderer) renderer.render(scene, camera);
  }
  function showGeometry(name, geometry) {
    if (!init3d()) return;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    var s = geometry.boundingSphere;
    geometry.translate(-s.center.x, -s.center.y, -s.center.z);
    var scale = 32 / (s.radius || 1);
    geometry.scale(scale, scale, scale);
    if (geo) geo.dispose();
    geo = geometry;
    while (group.children.length) group.remove(group.children[0]);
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
    if (geo) { geo.dispose(); geo = null; }
    while (group.children.length) group.remove(group.children[0]);
    group.add(model);
    group.rotation.set(rotX == null ? -0.12 : rotX, 0.65, 0);
    $('modelName').textContent = name;
  }
  function buildCar() {
    var car = new THREE.Group();
    var paint = mat(0xb80f2e, 0.85, 0.22);          // deep red metallic
    var paintDark = mat(0x5c0716, 0.8, 0.3);
    var glass = mat(0x0b1622, 0.9, 0.08);
    var chrome = mat(0xd9dade, 1.0, 0.18);
    var black = mat(0x111114, 0.4, 0.55);
    var pinkGlow = mat(0xff2d55, 0.2, 0.3, 0xff2d55);
    var lightGlow = mat(0xfff2cc, 0.1, 0.2, 0xffdf99);
    // Sleek side profile, extruded across the width with bevelled edges
    var prof = new THREE.Shape();
    prof.moveTo(-34, -8);
    prof.quadraticCurveTo(-36, -1, -31, 1);          // rear
    prof.quadraticCurveTo(-24, 4, -15, 5);          // rear deck
    prof.quadraticCurveTo(-8, 12, 2, 13);           // roof curve
    prof.quadraticCurveTo(13, 12, 19, 6);           // windshield
    prof.quadraticCurveTo(30, 3, 35, -1);           // long hood to nose
    prof.quadraticCurveTo(37, -5, 34, -8);          // nose
    prof.lineTo(-34, -8);
    var bodyGeo = new THREE.ExtrudeGeometry(prof,
      { depth: 19, bevelEnabled: true, bevelThickness: 2.4, bevelSize: 2.2, bevelSegments: 3, steps: 1 });
    bodyGeo.translate(0, 0, -9.5);
    addMesh(car, bodyGeo, paint, 0, 0, 0);
    // Glass cabin
    var cab = new THREE.Shape();
    cab.moveTo(-14, 5);
    cab.quadraticCurveTo(-7, 11.5, 2, 12.2);
    cab.quadraticCurveTo(11, 11.5, 17, 6);
    cab.lineTo(-14, 5);
    var cabGeo = new THREE.ExtrudeGeometry(cab,
      { depth: 15, bevelEnabled: true, bevelThickness: 1.6, bevelSize: 1.5, bevelSegments: 2 });
    cabGeo.translate(0, 0, -7.5);
    addMesh(car, cabGeo, glass, 0, 0.4, 0);
    // Pink side stripe + skirts
    [-11.2, 11.2].forEach(function (z) {
      addMesh(car, new THREE.BoxGeometry(52, 1.1, 0.7), pinkGlow, 0, -3.4, z);
      addMesh(car, new THREE.BoxGeometry(46, 2.2, 0.8), black, 0, -7.6, z);
    });
    // Wheels: tire torus + rim + spokes
    [[-21, -10.6], [22, -10.6], [-21, 10.6], [22, 10.6]].forEach(function (w) {
      var wheel = new THREE.Group();
      addMesh(wheel, new THREE.TorusGeometry(6.4, 2.5, 14, 32), black, 0, 0, 0);
      addMesh(wheel, new THREE.CylinderGeometry(5.6, 5.6, 2.2, 24), mat(0x1b1b20, 0.7, 0.35), 0, 0, 0, Math.PI / 2, 0, 0);
      for (var i = 0; i < 5; i++) {
        var spoke = addMesh(wheel, new THREE.BoxGeometry(1.5, 9.6, 2.6), chrome, 0, 0, 0);
        spoke.rotation.z = i * Math.PI * 2 / 5;
      }
      addMesh(wheel, new THREE.CylinderGeometry(1.7, 1.7, 3, 16), pinkGlow, 0, 0, 0, Math.PI / 2, 0, 0);
      wheel.position.set(w[0], -9.5, w[1]);
      car.add(wheel);
    });
    // Headlights, taillight bar, grille
    [-6.5, 6.5].forEach(function (z) {
      var hl = addMesh(car, new THREE.SphereGeometry(2.1, 16, 12), lightGlow, 34.5, -1.5, z);
      hl.scale.set(0.55, 0.8, 1.25);
    });
    addMesh(car, new THREE.BoxGeometry(1.2, 1.6, 17), pinkGlow, -35.2, 0.5, 0);
    addMesh(car, new THREE.BoxGeometry(1.4, 3.4, 13), black, 35.4, -5.4, 0);
    // Spoiler
    addMesh(car, new THREE.BoxGeometry(7, 0.9, 22), paintDark, -32, 8.6, 0, 0, 0, 0.16);
    [-7, 7].forEach(function (z) {
      addMesh(car, new THREE.BoxGeometry(1.1, 5.5, 1.1), black, -31, 5.4, z, 0, 0, 0.25);
    });
    // Mirrors
    [-11.6, 11.6].forEach(function (z) {
      addMesh(car, new THREE.BoxGeometry(4.4, 2, 1), paint, 15, 7.2, z);
    });
    car.position.y = 6;
    return car;
  }

  function buildJet() {
    var jet=new THREE.Group();
    var body=mat(0x8f9bb0,0.9,0.25), dark=mat(0x14181f,0.7,0.35),
        glass=mat(0x0b2a44,0.95,0.06), glow=mat(0xff2d55,0.2,0.3,0xff2d55),
        fire=mat(0xffa028,0.1,0.2,0xff7a00), white=mat(0xe8ecf4,0.6,0.3);
    var fus=addMesh(jet,new THREE.CylinderGeometry(6.5,8.5,62,24),body,0,0,0,0,0,Math.PI/2);
    var nose=addMesh(jet,new THREE.ConeGeometry(6.5,26,24),body,44,0,0,0,0,-Math.PI/2);
    addMesh(jet,new THREE.CylinderGeometry(1.2,3.2,10,12),dark,60,0,0,0,0,-Math.PI/2);
    var can=addMesh(jet,new THREE.SphereGeometry(7,24,16),glass,24,4.5,0); can.scale.set(1.9,0.62,0.78);
    // swept wings (extruded shape, both sides)
    [-1,1].forEach(function(side){
      var sh=new THREE.Shape(); sh.moveTo(8,0); sh.lineTo(-16,34*side); sh.lineTo(-24,34*side); sh.lineTo(-14,0); sh.closePath();
      var wg=new THREE.ExtrudeGeometry(sh,{depth:1.6,bevelEnabled:true,bevelThickness:0.5,bevelSize:0.5,bevelSegments:1});
      var w=addMesh(jet,wg,body,0,-2.5,-0.8); w.rotation.x=side>0?0:0;
      addMesh(jet,new THREE.BoxGeometry(10,1.2,2.2),glow,-19,-1.4,32*side,0,side*0.35,0); // wingtip light
      // tail fin + stabilizer
      var tf=new THREE.Shape(); tf.moveTo(-24,0); tf.lineTo(-36,17); tf.lineTo(-42,17); tf.lineTo(-38,0); tf.closePath();
      if(side===1){ var tg=new THREE.ExtrudeGeometry(tf,{depth:1.4,bevelEnabled:false}); addMesh(jet,tg,dark,0,4,-0.7);
        addMesh(jet,new THREE.BoxGeometry(8,6,1.8),glow,-38,14,0,0,0,0.2); }
      var st=new THREE.Shape(); st.moveTo(-30,0); st.lineTo(-42,16*side); st.lineTo(-47,16*side); st.lineTo(-40,0); st.closePath();
      addMesh(jet,new THREE.ExtrudeGeometry(st,{depth:1.2,bevelEnabled:false}),body,0,1,-0.6);
      // engine intake + exhaust flame
      addMesh(jet,new THREE.CylinderGeometry(4.2,4.8,20,18),dark,-8,-5.5,8.5*side,0,0,Math.PI/2);
      addMesh(jet,new THREE.CircleGeometry(3.6,18),mat(0x05070a,0.4,0.6),2.2,-5.5,8.5*side,0,Math.PI/2,0);
      var fl=addMesh(jet,new THREE.ConeGeometry(3.4,16,16),fire,-26,-5.5,8.5*side,0,0,Math.PI/2); fl.scale.set(1,1,0.8);
      // missiles under wing
      [18,26].forEach(function(z){ addMesh(jet,new THREE.CylinderGeometry(1.3,1.3,15,10),white,-8,-5,z*side,0,0,Math.PI/2);
        addMesh(jet,new THREE.ConeGeometry(1.3,4,10),glow,1.5,-5,z*side,0,0,-Math.PI/2); });
    });
    addMesh(jet,new THREE.BoxGeometry(46,1,13.6),glow,2,5.8,0); // spine stripe
    jet.position.y=4; return jet;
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
    if (name === 'jet' || name === 'plane' || name === 'airplane') { showGroup('Fighter Jet', buildJet(), -0.18); return; }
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
  sample('car'); // v2.5.3 professional default, not the boxy robot

  if (API && API.onSecondModel) {
    API.onSecondModel(function (payload) {
      if (!payload) return;
      var confirm = function (name) { if (payload.id && API.secondConfirm) API.secondConfirm({ id: payload.id, name: name }); };
      if (payload.action) {
        init3d();
        if (payload.action === 'zoomIn' && camera) camera.position.z = Math.max(40, camera.position.z - 28);
        if (payload.action === 'zoomOut' && camera) camera.position.z = Math.min(360, camera.position.z + 28);
        if (payload.action === 'stopSpin') spinOn = false;
        if (payload.action === 'startSpin') spinOn = true;
        confirm(payload.action === 'stopSpin' ? 'Spinning stopped' : payload.action === 'startSpin' ? 'Spinning' : 'Zoom');
        return;
      }
      if (payload.sample) { sample(payload.sample); confirm(payload.sample); return; }
      if (payload.text) { $('modelName').textContent=payload.title||'Jarvis'; $('statusLine').textContent=payload.text; confirm(payload.text); return; }
      if (payload.base64) {
        var binStr = atob(payload.base64), bytes = new Uint8Array(binStr.length);
        for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        loadBuffer(payload.name || 'model', bytes.buffer); confirm(payload.name || 'Model');
      }
    });
  }

  // Drag & drop a model file onto the second screen.
  var veil = $('dropVeil');
  window.addEventListener('dragover', function (e) { e.preventDefault(); veil.style.display = 'flex'; });
  window.addEventListener('dragleave', function (e) { if (!e.relatedTarget) veil.style.display = 'none'; });
  window.addEventListener('drop', function (e) {
    e.preventDefault(); veil.style.display = 'none';
    var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (!file) return;
    file.arrayBuffer().then(function (buf) { loadBuffer(file.name, buf); });
  });
})();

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
    API.onSecondStatus(function (text) { if (text) $('statusLine').textContent = text; });
  }

  // ------------------------------------------------------- 3D area -----
  var host = $('modelCanvas');
  var renderer = null, scene = null, camera = null, group = null, geo = null;
  var dragging = false, px = 0, py = 0, raf = 0;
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
    if (!dragging && group) group.rotation.y += 0.005;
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
  function sample(name) {
    if (typeof THREE === 'undefined') return;
    var parts = [];
    if (name === 'car') {
      parts.push(box(46, 10, 20, 0, 2, 0), box(24, 9, 18, -2, 11, 0));
      [[-15, -11], [15, -11], [-15, 11], [15, 11]].forEach(function (w) {
        var wheel = new THREE.CylinderGeometry(6, 6, 4, 20);
        wheel.rotateX(Math.PI / 2); wheel.translate(w[0], -4, w[1]);
        parts.push(wheel);
      });
      showGeometry('Car', mergeGeos(parts));
    } else if (name === 'heart') {
      var shape = new THREE.Shape();
      shape.moveTo(0, -16);
      shape.bezierCurveTo(-26, 2, -18, 22, 0, 12);
      shape.bezierCurveTo(18, 22, 26, 2, 0, -16);
      var heart = new THREE.ExtrudeGeometry(shape, { depth: 9, bevelEnabled: true, bevelSize: 2, bevelThickness: 2 });
      showGeometry('Heart', heart);
    } else { // robot
      parts.push(box(22, 26, 14, 0, 0, 0));            // body
      parts.push(box(18, 15, 14, 0, 22, 0));           // head
      parts.push(box(3, 10, 3, 0, 34, 0));             // antenna
      var ball = new THREE.SphereGeometry(3.4, 16, 12); ball.translate(0, 41, 0); parts.push(ball);
      parts.push(box(6, 24, 6, -16, 0, 0), box(6, 24, 6, 16, 0, 0));   // arms
      parts.push(box(7, 18, 7, -6, -22, 0), box(7, 18, 7, 6, -22, 0)); // legs
      showGeometry('Robot', mergeGeos(parts));
    }
  }
  sample('robot');

  if (API && API.onSecondModel) {
    API.onSecondModel(function (payload) {
      if (!payload) return;
      if (payload.sample) { sample(payload.sample); return; }
      if (payload.base64) {
        var binStr = atob(payload.base64), bytes = new Uint8Array(binStr.length);
        for (var i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
        loadBuffer(payload.name || 'model', bytes.buffer);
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

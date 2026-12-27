'use strict';
/*
 * blender.js — Jarvis 3D Maker (v2.6).
 *
 * Finds Blender on this PC and runs it in the background
 * (blender -b --python script.py) to build a DETAILED model — real
 * form, bevels, smooth shading, colored materials with metalness /
 * roughness / reflection, emissive lights, ground and studio lights —
 * then exports a .glb the Jarvis 3D viewer / second monitor can show.
 * Templates: car, robot, house, rocket, chair, table.
 *
 * Honest rules: never fake a render. If Blender is missing, the caller
 * asks the user Yes/No before installing it free (winget). If the
 * build fails, the real error tail is returned.
 */
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const IS_WIN = process.platform === 'win32';
const TEMPLATES = ['car', 'robot', 'house', 'rocket', 'chair', 'table'];

function scanDirForBlender(dir) {
  try {
    if (!fs.existsSync(dir)) return '';
    const direct = path.join(dir, IS_WIN ? 'blender.exe' : 'blender');
    if (fs.existsSync(direct)) return direct;
    const entries = fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .sort().reverse(); // newest version folder first
    for (const name of entries) {
      const exe = path.join(dir, name, IS_WIN ? 'blender.exe' : 'blender');
      if (fs.existsSync(exe)) return exe;
    }
  } catch (e) { /* ignore */ }
  return '';
}

function candidatePaths() {
  const list = [];
  if (IS_WIN) {
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env['LOCALAPPDATA'] || '';
    list.push(path.join(pf, 'Blender Foundation'));
    list.push(path.join(pf86, 'Blender Foundation'));
    if (local) list.push(path.join(local, 'Programs', 'Blender Foundation'));
    // Steam install of Blender
    list.push(path.join(pf86, 'Steam', 'steamapps', 'common', 'Blender'));
    list.push(path.join(pf, 'Steam', 'steamapps', 'common', 'Blender'));
  } else if (process.platform === 'darwin') {
    list.push('/Applications/Blender.app/Contents/MacOS');
  } else {
    list.push('/usr/bin', '/usr/local/bin', '/snap/bin');
  }
  return list;
}

function findBlender() {
  for (const dir of candidatePaths()) {
    const found = scanDirForBlender(dir);
    if (found) return found;
  }
  return '';
}

function blenderOnPath() {
  return new Promise(resolve => {
    execFile(IS_WIN ? 'where.exe' : 'which', ['blender'],
      { timeout: 8000, windowsHide: true }, (err, stdout) => {
        if (err) { resolve(''); return; }
        const first = String(stdout || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0] || '';
        resolve(first && fs.existsSync(first) ? first : '');
      });
  });
}

async function blenderStatus() {
  let exe = findBlender();
  if (!exe) exe = await blenderOnPath();
  if (!exe) {
    return { ok: false, installed: false, exe: '',
      message: 'Blender is not on this PC yet. It is free — Jarvis can install it for you (asks Yes/No first), or you can install it from blender.org.' };
  }
  return { ok: true, installed: true, exe: exe,
    message: 'Blender is on this PC: ' + exe + '. Say "make a detailed 3D car in Blender" and Jarvis builds it in the background, then shows it on the second screen.' };
}

async function openBlender() {
  let exe = findBlender();
  if (!exe) exe = await blenderOnPath();
  if (!exe) return { ok: false, message: 'Blender is not on this PC yet. Use "Install Blender (free)" in Settings → 3D Maker, or say "make a 3D car" and Jarvis will ask first.' };
  try {
    const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { ok: true, message: 'Blender is opening.' };
  } catch (e) {
    return { ok: false, message: 'Blender would not open: ' + e.message };
  }
}

// Caller MUST ask the user Yes/No before calling this (install rule).
function installBlender(onProgress) {
  return new Promise(resolve => {
    if (!IS_WIN) {
      resolve({ ok: false, message: 'Automatic Blender install is Windows-only here. Get Blender free from blender.org, then try again.' });
      return;
    }
    if (onProgress) onProgress('Installing Blender free with winget… this can take a few minutes.');
    const child = execFile('winget',
      ['install', '--id', 'BlenderFoundation.Blender', '-e', '--silent',
       '--accept-package-agreements', '--accept-source-agreements'],
      { timeout: 15 * 60 * 1000, windowsHide: true },
      (err, stdout, stderr) => {
        const exe = findBlender();
        if (exe) { resolve({ ok: true, exe: exe, message: 'Blender is installed.' }); return; }
        const tail = String(stderr || stdout || (err && err.message) || '').trim().slice(-300);
        resolve({ ok: false, message: 'Blender install did not finish. ' + (tail || 'Try blender.org — it is free.') });
      });
    if (child.stdout) child.stdout.on('data', d => {
      const line = String(d).split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop();
      if (line && onProgress) onProgress(line.slice(0, 120));
    });
  });
}

// ------------------------------------------------------------------
// The Blender Python builder. Detail rule baked in: every template has
// real form (bevels, smooth shading, tapered/rounded parts), materials
// with color + metallic + roughness (reflection), emissive detail
// lights, small parts (rivets, spokes, frames, buttons), a ground disc
// and studio lights. Never a plain box.
// ------------------------------------------------------------------
const BLENDER_PY = [
'import bpy, math, os, sys',
'argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []',
'KIND = argv[0] if len(argv) > 0 else "car"',
'OUT = argv[1] if len(argv) > 1 else os.path.expanduser("~/Documents/Jarvis3D/model.glb")',
'',
'bpy.ops.wm.read_factory_settings(use_empty=True)',
'',
'def mat(name, color, metallic=0.0, roughness=0.45, emission=None, emission_strength=2.0):',
'    m = bpy.data.materials.new(name)',
'    m.use_nodes = True',
'    bsdf = m.node_tree.nodes["Principled BSDF"]',
'    bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)',
'    bsdf.inputs["Metallic"].default_value = metallic',
'    bsdf.inputs["Roughness"].default_value = roughness',
'    if emission is not None:',
'        for key in ("Emission Color", "Emission"):',
'            if key in bsdf.inputs:',
'                bsdf.inputs[key].default_value = (emission[0], emission[1], emission[2], 1.0)',
'                break',
'        if "Emission Strength" in bsdf.inputs:',
'            bsdf.inputs["Emission Strength"].default_value = emission_strength',
'    return m',
'',
'def finish(obj, material, bevel=0.0, smooth=True):',
'    if material:',
'        obj.data.materials.append(material)',
'    if smooth:',
'        for p in obj.data.polygons:',
'            p.use_smooth = True',
'    if bevel > 0:',
'        mod = obj.modifiers.new("soft edges", "BEVEL")',
'        mod.width = bevel',
'        mod.segments = 3',
'    return obj',
'',
'def box(name, loc, scale, material, bevel=0.03, rot=(0, 0, 0)):',
'    bpy.ops.mesh.primitive_cube_add(location=loc, rotation=rot)',
'    o = bpy.context.active_object',
'    o.name = name',
'    o.dimensions = scale',
'    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)',
'    return finish(o, material, bevel)',
'',
'def cyl(name, loc, radius, depth, material, rot=(0, 0, 0), vertices=40, bevel=0.0):',
'    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=loc, rotation=rot, vertices=vertices)',
'    o = bpy.context.active_object',
'    o.name = name',
'    return finish(o, material, bevel)',
'',
'def cone(name, loc, r1, r2, depth, material, rot=(0, 0, 0), vertices=40):',
'    bpy.ops.mesh.primitive_cone_add(radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot, vertices=vertices)',
'    o = bpy.context.active_object',
'    o.name = name',
'    return finish(o, material)',
'',
'def ball(name, loc, scale, material):',
'    bpy.ops.mesh.primitive_uv_sphere_add(radius=1.0, location=loc, segments=36, ring_count=24)',
'    o = bpy.context.active_object',
'    o.name = name',
'    o.scale = scale',
'    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)',
'    return finish(o, material)',
'',
'def torus(name, loc, major, minor, material, rot=(0, 0, 0)):',
'    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=loc, rotation=rot, major_segments=44, minor_segments=14)',
'    o = bpy.context.active_object',
'    o.name = name',
'    return finish(o, material)',
'',
'# shared materials: paint reflects, chrome shines, glass is dark + glossy',
'PAINT = mat("Jarvis red paint", (0.72, 0.02, 0.10), 0.55, 0.22)',
'PAINT2 = mat("deep black paint", (0.03, 0.03, 0.045), 0.6, 0.28)',
'CHROME = mat("chrome", (0.85, 0.87, 0.90), 1.0, 0.12)',
'STEEL = mat("brushed steel", (0.55, 0.58, 0.62), 0.9, 0.32)',
'DARK = mat("dark trim", (0.05, 0.05, 0.07), 0.3, 0.55)',
'GLASS = mat("tinted glass", (0.04, 0.10, 0.16), 0.9, 0.08)',
'TIRE = mat("tire rubber", (0.02, 0.02, 0.02), 0.0, 0.9)',
'WHITE = mat("warm white", (0.92, 0.90, 0.86), 0.05, 0.5)',
'WOOD = mat("wood", (0.42, 0.24, 0.12), 0.0, 0.62)',
'WOOD_L = mat("light wood", (0.72, 0.50, 0.30), 0.0, 0.58)',
'PINK = mat("jarvis pink glow", (1.0, 0.10, 0.30), 0.2, 0.3, (1.0, 0.10, 0.30), 2.4)',
'HEADLAMP = mat("headlamp", (1.0, 0.95, 0.75), 0.1, 0.2, (1.0, 0.93, 0.65), 3.0)',
'WARM = mat("warm window light", (1.0, 0.80, 0.45), 0.0, 0.4, (1.0, 0.72, 0.35), 1.8)',
'LEAF = mat("leaf green", (0.10, 0.42, 0.16), 0.0, 0.7)',
'GRASS = mat("grass", (0.13, 0.38, 0.18), 0.0, 0.85)',
'GROUND = mat("studio floor", (0.07, 0.08, 0.11), 0.4, 0.35)',
'',
'def studio(ground_r=3.4, ground_mat=None):',
'    cyl("ground disc", (0, 0, -0.06), ground_r, 0.12, ground_mat or GROUND, vertices=64)',
'    torus("pink ground ring", (0, 0, 0.012), ground_r * 0.82, 0.022, PINK)',
'    bpy.ops.object.light_add(type="SUN", location=(4, -3, 7))',
'    sun = bpy.context.active_object',
'    sun.data.energy = 3.2',
'    sun.rotation_euler = (math.radians(52), 0, math.radians(38))',
'    bpy.ops.object.light_add(type="POINT", location=(-4.5, 3.5, 4.5))',
'    fill = bpy.context.active_object',
'    fill.data.energy = 260',
'    fill.data.color = (1.0, 0.55, 0.68)',
'    bpy.ops.object.camera_add(location=(5.6, -6.4, 3.4))',
'    cam = bpy.context.active_object',
'    cam.rotation_euler = (math.radians(66), 0, math.radians(41))',
'',
'def build_car():',
'    studio(3.6)',
'    box("lower body", (0, 0, 0.52), (4.5, 1.86, 0.62), PAINT, 0.16)',
'    box("hood slope", (1.55, 0, 0.86), (1.7, 1.78, 0.34), PAINT, 0.14, (0, math.radians(-7), 0))',
'    box("rear deck", (-1.72, 0, 0.92), (1.25, 1.80, 0.36), PAINT, 0.13, (0, math.radians(5), 0))',
'    box("glass cabin", (-0.18, 0, 1.16), (2.05, 1.58, 0.62), GLASS, 0.20)',
'    box("roof", (-0.28, 0, 1.50), (1.55, 1.42, 0.14), PAINT2, 0.06)',
'    box("front bumper", (2.28, 0, 0.42), (0.30, 1.90, 0.42), PAINT2, 0.10)',
'    box("rear bumper", (-2.28, 0, 0.46), (0.30, 1.90, 0.46), PAINT2, 0.10)',
'    box("grille", (2.44, 0, 0.62), (0.06, 1.15, 0.30), DARK, 0.03)',
'    for i in range(5):',
'        box("grille bar", (2.48, -0.44 + i * 0.22, 0.62), (0.03, 0.07, 0.26), CHROME, 0.01)',
'    box("racing stripe", (0.25, 0, 1.02), (3.9, 0.34, 0.05), WHITE, 0.02)',
'    box("side skirt L", (0, 0.96, 0.30), (3.3, 0.10, 0.26), PAINT2, 0.04)',
'    box("side skirt R", (0, -0.96, 0.30), (3.3, 0.10, 0.26), PAINT2, 0.04)',
'    for sy in (1, -1):',
'        box("door line", (0.28, sy * 0.945, 0.78), (0.035, 0.02, 0.62), DARK, 0.005)',
'        box("door handle", (-0.05, sy * 0.96, 0.98), (0.34, 0.04, 0.06), CHROME, 0.02)',
'        box("mirror arm", (0.78, sy * 0.98, 1.22), (0.10, 0.22, 0.06), PAINT2, 0.02)',
'        box("mirror", (0.78, sy * 1.12, 1.26), (0.30, 0.08, 0.20), PAINT, 0.04)',
'        ball("headlight", (2.34, sy * 0.62, 0.78), (0.16, 0.30, 0.16), HEADLAMP)',
'        box("tail light", (-2.44, sy * 0.58, 0.82), (0.06, 0.52, 0.16), PINK, 0.03)',
'        cyl("exhaust", (-2.48, sy * 0.55, 0.30), 0.085, 0.30, CHROME, (0, math.radians(90), 0))',
'    box("spoiler wing", (-2.18, 0, 1.42), (0.55, 2.05, 0.09), PAINT2, 0.035, (0, math.radians(-9), 0))',
'    for sy in (1, -1):',
'        box("spoiler support", (-2.12, sy * 0.72, 1.14), (0.12, 0.10, 0.52), DARK, 0.03)',
'    for wx in (1.48, -1.48):',
'        for sy in (1, -1):',
'            torus("tire", (wx, sy * 0.92, 0.42), 0.34, 0.13, TIRE, (math.radians(90), 0, 0))',
'            cyl("rim", (wx, sy * 0.94, 0.42), 0.30, 0.16, STEEL, (math.radians(90), 0, 0))',
'            for k in range(5):',
'                a = k * math.tau / 5',
'                box("rim spoke", (wx + math.cos(a) * 0.17, sy * 1.03, 0.42 + math.sin(a) * 0.17),',
'                    (0.30, 0.05, 0.09), CHROME, 0.02, (0, -a, 0))',
'            cyl("hub cap", (wx, sy * 1.04, 0.42), 0.09, 0.06, PINK, (math.radians(90), 0, 0))',
'',
'def build_robot():',
'    studio(2.7)',
'    shell = mat("robot shell", (0.82, 0.86, 0.92), 0.65, 0.28)',
'    ball("body", (0, 0, 1.55), (0.78, 0.58, 0.92), shell)',
'    box("chest panel", (0, -0.52, 1.72), (0.78, 0.16, 0.72), PAINT2, 0.07)',
'    ball("chest core", (0, -0.63, 1.78), (0.20, 0.10, 0.20), PINK)',
'    torus("core ring", (0, -0.64, 1.78), 0.27, 0.035, CHROME, (math.radians(90), 0, 0))',
'    for i in range(3):',
'        ball("chest light", (-0.26 + i * 0.26, -0.62, 1.38), (0.055, 0.04, 0.055), HEADLAMP)',
'    ball("head", (0, 0, 2.95), (0.66, 0.56, 0.58), shell)',
'    ball("face visor", (0, -0.34, 2.98), (0.50, 0.30, 0.42), GLASS)',
'    for sx in (1, -1):',
'        ball("eye", (sx * 0.22, -0.60, 3.06), (0.095, 0.05, 0.14), PINK)',
'        cyl("ear disc", (sx * 0.68, 0, 2.95), 0.20, 0.12, PINK, (0, math.radians(90), 0))',
'        ball("shoulder", (sx * 0.82, 0, 2.05), (0.26, 0.26, 0.26), STEEL)',
'        cyl("upper arm", (sx * 1.02, 0, 1.58), 0.16, 0.78, shell, (0, sx * math.radians(14), 0))',
'        ball("elbow", (sx * 1.12, 0, 1.18), (0.17, 0.17, 0.17), STEEL)',
'        cyl("forearm", (sx * 1.16, 0, 0.82), 0.14, 0.62, shell, (0, sx * math.radians(-8), 0))',
'        ball("hand", (sx * 1.12, 0, 0.44), (0.20, 0.20, 0.22), PAINT2)',
'        for f in range(3):',
'            cyl("finger", (sx * 1.12 + (f - 1) * 0.11, -0.05, 0.22), 0.035, 0.24, STEEL)',
'        cyl("leg", (sx * 0.34, 0, 0.55), 0.19, 0.85, shell)',
'        ball("knee", (sx * 0.34, -0.14, 0.58), (0.16, 0.10, 0.16), PINK)',
'        box("foot", (sx * 0.34, -0.10, 0.10), (0.42, 0.72, 0.20), PAINT2, 0.07)',
'    for i in range(5):',
'        a = math.radians(205 + i * 32)',
'        ball("smile light", (math.cos(a) * 0.24, -0.62, 2.86 + math.sin(a) * 0.13), (0.04, 0.03, 0.04), HEADLAMP)',
'    cyl("neck", (0, 0, 2.42), 0.24, 0.28, STEEL)',
'    cyl("antenna", (0, 0, 3.72), 0.035, 0.55, STEEL)',
'    ball("antenna ball", (0, 0, 4.05), (0.13, 0.13, 0.13), PINK)',
'    box("backpack", (0, 0.58, 1.70), (0.72, 0.26, 0.95), STEEL, 0.08)',
'    for sx in (1, -1):',
'        cyl("backpack tank", (sx * 0.22, 0.78, 1.78), 0.13, 0.85, CHROME)',
'',
'def build_house():',
'    studio(4.2, GRASS)',
'    wall = mat("house wall", (0.93, 0.88, 0.78), 0.0, 0.65)',
'    roof_m = mat("roof red", (0.55, 0.10, 0.10), 0.25, 0.5)',
'    box("walls", (0, 0, 1.05), (3.4, 2.8, 2.1), wall, 0.04)',
'    box("foundation", (0, 0, 0.10), (3.7, 3.1, 0.22), STEEL, 0.03)',
'    cone("roof", (0, 0, 2.95), 2.85, 0.02, 1.75, roof_m, (0, 0, math.radians(45)), 4)',
'    box("roof trim", (0, -1.52, 2.14), (3.75, 0.14, 0.16), WHITE, 0.03)',
'    box("chimney", (1.05, 0.55, 3.15), (0.48, 0.48, 1.15), mat("brick", (0.50, 0.22, 0.16), 0.0, 0.75), 0.03)',
'    for i in range(3):',
'        ball("smoke", (1.05 + i * 0.16, 0.55, 3.95 + i * 0.34), (0.20 + i * 0.09,) * 3, WHITE)',
'    box("door", (0, -1.43, 0.85), (0.78, 0.10, 1.65), WOOD, 0.04)',
'    box("door window", (0, -1.50, 1.32), (0.44, 0.05, 0.52), WARM, 0.02)',
'    ball("door knob", (0.28, -1.52, 0.85), (0.06, 0.06, 0.06), CHROME)',
'    for sx in (1, -1):',
'        box("window frame", (sx * 1.12, -1.43, 1.35), (0.82, 0.10, 0.92), WHITE, 0.03)',
'        box("window glass", (sx * 1.12, -1.50, 1.35), (0.66, 0.06, 0.76), WARM, 0.02)',
'        box("window cross v", (sx * 1.12, -1.54, 1.35), (0.06, 0.04, 0.76), WHITE, 0.01)',
'        box("window cross h", (sx * 1.12, -1.54, 1.35), (0.66, 0.04, 0.06), WHITE, 0.01)',
'        box("shutter", (sx * 1.68, -1.44, 1.35), (0.24, 0.08, 0.92), LEAF, 0.02)',
'        box("side window", (sx * 1.73, 0.35, 1.35), (0.08, 0.80, 0.85), WARM, 0.02)',
'    box("porch roof", (0, -1.95, 2.02), (2.1, 1.05, 0.12), roof_m, 0.03, (math.radians(10), 0, 0))',
'    for sx in (1, -1):',
'        cyl("porch post", (sx * 0.92, -2.32, 0.98), 0.07, 1.95, WHITE)',
'    box("porch floor", (0, -1.95, 0.14), (2.2, 1.15, 0.24), WOOD_L, 0.03)',
'    for i in range(3):',
'        box("step", (0, -2.68 - i * 0.30, 0.16 - i * 0.055), (1.15, 0.34, 0.12), STEEL, 0.02)',
'    for i in range(4):',
'        cyl("path stone", (0.12 * ((i % 2) * 2 - 1), -3.75 - i * 0.55, 0.035), 0.34, 0.07, WHITE, vertices=24)',
'    for tx, tz in ((-2.9, -1.4), (3.0, -0.9), (2.75, 1.7)):',
'        cyl("tree trunk", (tx, tz, 0.65), 0.14, 1.3, WOOD)',
'        ball("tree top", (tx, tz, 1.85), (0.78, 0.78, 0.95), LEAF)',
'        ball("tree top small", (tx + 0.42, tz + 0.2, 2.45), (0.48, 0.48, 0.55), LEAF)',
'    for i in range(7):',
'        box("fence picket", (-3.3 + i * 0.55, -3.15, 0.42), (0.13, 0.07, 0.84), WHITE, 0.02)',
'    box("fence rail", (-1.65, -3.15, 0.58), (3.7, 0.06, 0.12), WHITE, 0.02)',
'',
'def build_rocket():',
'    studio(3.0)',
'    body_m = mat("rocket white", (0.94, 0.95, 0.97), 0.35, 0.28)',
'    cyl("body", (0, 0, 2.15), 0.72, 3.1, body_m, vertices=48)',
'    cone("nose", (0, 0, 4.35), 0.72, 0.03, 1.35, PAINT, vertices=48)',
'    ball("nose tip", (0, 0, 5.05), (0.09, 0.09, 0.12), CHROME)',
'    torus("stripe low", (0, 0, 1.05), 0.735, 0.055, PAINT)',
'    torus("stripe high", (0, 0, 3.35), 0.735, 0.055, PINK)',
'    torus("window ring", (0, -0.70, 2.95), 0.34, 0.075, CHROME, (math.radians(90), 0, 0))',
'    ball("window glass", (0, -0.66, 2.95), (0.30, 0.16, 0.30), GLASS)',
'    for i in range(12):',
'        a = i * math.tau / 12',
'        ball("rivet", (math.cos(a) * 0.735, math.sin(a) * 0.735, 1.55), (0.045,) * 3, STEEL)',
'    for i in range(4):',
'        a = i * math.tau / 4 + math.radians(45)',
'        fx, fy = math.cos(a) * 0.95, math.sin(a) * 0.95',
'        box("fin", (fx, fy, 0.95), (0.95, 0.10, 1.55), PAINT, 0.05, (0, math.radians(-16), -a))',
'        ball("fin light", (math.cos(a) * 1.32, math.sin(a) * 1.32, 0.42), (0.09,) * 3, PINK)',
'    cone("engine nozzle", (0, 0, 0.42), 0.30, 0.58, 0.62, STEEL, vertices=40)',
'    cone("flame outer", (0, 0, -0.28), 0.46, 0.02, 1.05, mat("flame", (1.0, 0.42, 0.05), 0.0, 0.4, (1.0, 0.38, 0.04), 3.2), (math.pi, 0, 0), 32)',
'    cone("flame core", (0, 0, -0.12), 0.26, 0.02, 0.78, mat("flame core", (1.0, 0.85, 0.35), 0.0, 0.4, (1.0, 0.80, 0.30), 3.6), (math.pi, 0, 0), 32)',
'    for i in range(26):',
'        a = i * 2.39996',
'        r = 1.9 + (i % 5) * 0.42',
'        ball("star", (math.cos(a) * r, math.sin(a) * r, 0.25 + (i % 7) * 0.62), (0.045,) * 3, HEADLAMP)',
'    box("name plate", (0, -0.735, 2.05), (0.85, 0.05, 0.34), PAINT2, 0.02)',
'',
'def build_chair():',
'    studio(2.6)',
'    fabric = mat("chair fabric", (0.62, 0.05, 0.16), 0.05, 0.72)',
'    fabric2 = mat("chair cushion", (0.78, 0.10, 0.24), 0.05, 0.68)',
'    box("seat base", (0, 0, 0.78), (1.55, 1.45, 0.34), fabric, 0.13)',
'    box("seat cushion", (0, -0.04, 1.02), (1.42, 1.32, 0.26), fabric2, 0.12)',
'    box("backrest", (0, 0.72, 1.85), (1.55, 0.34, 1.85), fabric, 0.15, (math.radians(-9), 0, 0))',
'    box("back cushion", (0, 0.50, 1.92), (1.34, 0.22, 1.55), fabric2, 0.12, (math.radians(-9), 0, 0))',
'    cyl("head roll", (0, 0.78, 2.86), 0.24, 1.30, fabric2, (0, 0, math.radians(90)))',
'    for sx in (1, -1):',
'        box("armrest", (sx * 0.88, 0.02, 1.42), (0.34, 1.45, 0.30), fabric, 0.12)',
'        box("arm support", (sx * 0.88, 0.42, 1.02), (0.30, 0.34, 0.62), fabric, 0.08)',
'        for sy in (1, -1):',
'            cone("leg", (sx * 0.62, sy * 0.55, 0.32), 0.085, 0.055, 0.64, WOOD, vertices=24)',
'            ball("leg foot", (sx * 0.62, sy * 0.55, 0.045), (0.10, 0.10, 0.06), CHROME)',
'    for ix in range(3):',
'        for iz in range(3):',
'            ball("tuft button", (-0.42 + ix * 0.42, 0.36, 1.45 + iz * 0.48), (0.055, 0.04, 0.055), PAINT2)',
'    torus("cushion trim", (0, -0.04, 1.16), 0.72, 0.028, PINK)',
'    box("throw pillow", (-0.34, 0.30, 1.38), (0.58, 0.20, 0.58), WHITE, 0.14, (math.radians(-14), 0, math.radians(18)))',
'',
'def build_table():',
'    studio(2.9)',
'    cyl("table top", (0, 0, 1.52), 1.55, 0.14, WOOD_L, vertices=56)',
'    torus("table edge trim", (0, 0, 1.52), 1.55, 0.045, WOOD)',
'    cyl("table apron", (0, 0, 1.38), 1.28, 0.16, WOOD, vertices=48)',
'    for i in range(4):',
'        a = i * math.tau / 4 + math.radians(45)',
'        cone("table leg", (math.cos(a) * 1.12, math.sin(a) * 1.12, 0.68), 0.075, 0.11, 1.36, WOOD, vertices=24)',
'        ball("leg foot", (math.cos(a) * 1.12, math.sin(a) * 1.12, 0.05), (0.11, 0.11, 0.07), CHROME)',
'    cyl("lower shelf", (0, 0, 0.42), 1.05, 0.08, WOOD, vertices=48)',
'    # things on the table: mug, books, small plant, lamp glow ball',
'    cyl("mug", (0.72, -0.45, 1.76), 0.17, 0.34, PINK, vertices=36)',
'    cyl("coffee", (0.72, -0.45, 1.92), 0.145, 0.03, mat("coffee", (0.16, 0.08, 0.04), 0.1, 0.25), vertices=32)',
'    torus("mug handle", (0.92, -0.45, 1.76), 0.115, 0.032, PINK, (0, math.radians(90), 0))',
'    box("book one", (-0.62, -0.30, 1.66), (0.78, 0.56, 0.13), mat("book blue", (0.08, 0.22, 0.62), 0.1, 0.55), 0.025, (0, 0, math.radians(14)))',
'    box("book pages", (-0.62, -0.30, 1.67), (0.72, 0.50, 0.09), WHITE, 0.02, (0, 0, math.radians(14)))',
'    box("book two", (-0.58, -0.28, 1.79), (0.66, 0.48, 0.11), PAINT, 0.025, (0, 0, math.radians(-8)))',
'    cone("plant pot", (-0.15, 0.72, 1.76), 0.20, 0.14, 0.34, mat("clay pot", (0.62, 0.30, 0.16), 0.0, 0.7), vertices=32)',
'    for i in range(7):',
'        a = i * math.tau / 7',
'        ball("leaf", (-0.15 + math.cos(a) * 0.20, 0.72 + math.sin(a) * 0.20, 2.12 + (i % 3) * 0.10), (0.13, 0.07, 0.22), LEAF)',
'    cyl("lamp stem", (0.85, 0.62, 1.95), 0.035, 0.72, CHROME)',
'    ball("lamp globe", (0.85, 0.62, 2.42), (0.24, 0.24, 0.24), WARM)',
'    cyl("lamp base", (0.85, 0.62, 1.62), 0.20, 0.07, PAINT2, vertices=36)',
'',
'BUILDERS = {"car": build_car, "robot": build_robot, "house": build_house,',
'            "rocket": build_rocket, "chair": build_chair, "table": build_table}',
'if KIND not in BUILDERS:',
'    print("JARVIS_ERROR unknown kind " + KIND)',
'    sys.exit(2)',
'BUILDERS[KIND]()',
'os.makedirs(os.path.dirname(OUT), exist_ok=True)',
'blend_out = os.path.splitext(OUT)[0] + ".blend"',
'bpy.ops.wm.save_as_mainfile(filepath=blend_out)',
'try:',
'    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True,',
'                              export_cameras=False, export_lights=False)',
'except TypeError:',
'    bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_apply=True)',
'print("JARVIS_DONE " + OUT)',
].join('\n');

function scriptFor(kind) {
  return BLENDER_PY;
}

function makeModel(kind, outDir, onProgress) {
  kind = String(kind || '').toLowerCase();
  return new Promise(async resolve => {
    if (TEMPLATES.indexOf(kind) < 0) {
      resolve({ ok: false, message: 'I can build these in Blender: ' + TEMPLATES.join(', ') + '.' });
      return;
    }
    let exe = findBlender();
    if (!exe) exe = await blenderOnPath();
    if (!exe) {
      resolve({ ok: false, notInstalled: true, kind: kind,
        message: 'Blender is not on this PC yet.' });
      return;
    }
    try { fs.mkdirSync(outDir, { recursive: true }); } catch (e) { /* checked below */ }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const outPath = path.join(outDir, 'jarvis-' + kind + '-' + stamp + '.glb');
    const scriptPath = path.join(outDir, '.jarvis-blender-' + kind + '.py');
    try {
      fs.writeFileSync(scriptPath, scriptFor(kind), 'utf8');
    } catch (e) {
      resolve({ ok: false, message: 'Could not write the Blender script: ' + e.message });
      return;
    }
    if (onProgress) onProgress('Blender is building your detailed 3D ' + kind +
      ' in the background — form, color, reflection, little details. This can take a little time on a weak PC…');
    const child = spawn(exe,
      ['-b', '--factory-startup', '--python', scriptPath, '--', kind, outPath],
      { windowsHide: true });
    let out = '', err = '', done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { child.kill(); } catch (e) { /* ignore */ }
      resolve({ ok: false, message: 'Blender took too long (over 3 minutes) and was stopped. Your PC may be busy — try again, or close heavy apps first.' });
    }, 180000);
    child.stdout.on('data', d => {
      out += String(d);
      const line = String(d).split(/\r?\n/).map(s => s.trim()).filter(Boolean).pop();
      if (line && onProgress && /export|glTF|Saved|JARVIS/i.test(line)) {
        onProgress('Blender: ' + line.slice(0, 110));
      }
    });
    child.stderr.on('data', d => { err += String(d); });
    child.on('error', e => {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve({ ok: false, message: 'Blender would not start: ' + e.message });
    });
    child.on('close', code => {
      if (done) return;
      done = true; clearTimeout(timer);
      let size = 0;
      try { size = fs.statSync(outPath).size; } catch (e) { size = 0; }
      if (code === 0 && size > 1024 && out.indexOf('JARVIS_DONE') >= 0) {
        resolve({ ok: true, kind: kind, path: outPath, sizeKb: Math.round(size / 102.4) / 10,
          blendPath: outPath.replace(/\.glb$/i, '.blend'),
          message: 'Done. Blender built a detailed 3D ' + kind + ' with form, color and reflection, saved in Documents → Jarvis3D.' });
      } else {
        const tail = (err || out).split(/\r?\n/).map(s => s.trim()).filter(Boolean).slice(-3).join(' ');
        resolve({ ok: false, message: 'Blender could not finish the 3D ' + kind + '. ' + tail.slice(0, 280) });
      }
    });
  });
}

module.exports = {
  TEMPLATES, findBlender, blenderStatus, openBlender, installBlender, makeModel,
  _scriptForTest: scriptFor
};

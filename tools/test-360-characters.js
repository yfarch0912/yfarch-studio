// Uji regresi karakter GLB halaman 360 View (360.html + assets/360/*.glb).
// Jalankan: node tools/test-360-characters.js
// v2 (16 Des 2026): karakter realistis Microsoft Rocketbox (MIT) — cowok
// Male_Adult_08, cewek Female_Adult_08, berkerudung Female_Adult_06
// (hijab asli model). Klip nama polos idle/walk/run/jump, tinggi alami
// 1,826/1,735/1,736 m. Geometri ruang ternormalisasi y −1..1 dengan skala
// nyata di inverse-bind-matrix, jadi tinggi WAJIB dihitung dari skinning
// (world tulang x IBM x vertex), bukan dari bounds geometri mentah —
// itulah yang dihitung uji ini dari berkas GLB nyata.
// Bug v1 15 Des 2026: Box3 sebelum updateMatrixWorld -> karakter semut
// 0,1 m; urutan kode itu tetap dijaga di sini.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, '360.html'), 'utf8');
let passed = 0;
function ok(name, cond) {
  assert(cond, name);
  passed += 1;
  console.log('PASS', name);
}

function parseGlb(file) {
  const d = fs.readFileSync(path.join(root, file));
  assert(d.toString('ascii', 0, 4) === 'glTF', file + ' magic glTF');
  const len = d.readUInt32LE(12);
  const g = JSON.parse(d.toString('utf8', 20, 20 + len));
  return { g, bin: d.subarray(20 + len + 8), size: d.length };
}

// --- mat4 column-major seperlunya untuk skinning ---
function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
function trs(t, r, s) {
  const [x, y, z, w] = r;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return new Float64Array([
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1]);
}
function apply(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

function accessor(g, bin, i) {
  const a = g.accessors[i];
  const bv = g.bufferViews[a.bufferView];
  const comp = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array }[a.componentType];
  const ncomp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
  const base = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0);
  if (!bv.byteStride || bv.byteStride === ncomp * comp.BYTES_PER_ELEMENT) {
    return { arr: new comp(bin.buffer, base, a.count * ncomp), count: a.count };
  }
  const out = new comp(a.count * ncomp); // bufferView interleaved
  for (let v = 0; v < a.count; v++) {
    out.set(new comp(bin.buffer, base + v * bv.byteStride, ncomp), v * ncomp);
  }
  return { arr: out, count: a.count };
}

// Bounds hasil skinning pose bind (= yang dilihat Box3 setelah
// updateMatrixWorld di halaman).
function skinnedBounds(g, bin) {
  const parent = {};
  g.nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const world = new Array(g.nodes.length);
  const compute = (i) => {
    if (world[i]) return world[i];
    const n = g.nodes[i];
    const local = n.matrix ? new Float64Array(n.matrix)
      : trs(n.translation || [0, 0, 0], n.rotation || [0, 0, 0, 1], n.scale || [1, 1, 1]);
    world[i] = parent[i] !== undefined ? mul(compute(parent[i]), local) : local;
    return world[i];
  };
  g.nodes.forEach((_, i) => compute(i));
  const mn = [Infinity, Infinity, Infinity];
  const mx = [-Infinity, -Infinity, -Infinity];
  g.nodes.forEach((n) => {
    if (n.mesh === undefined) return;
    const skin = g.skins[n.skin];
    const ibm = accessor(g, bin, skin.inverseBindMatrices).arr;
    const boneMats = skin.joints.map((j, k) => mul(world[j], ibm.subarray(k * 16, k * 16 + 16)));
    for (const p of g.meshes[n.mesh].primitives) {
      const pos = accessor(g, bin, p.attributes.POSITION);
      const jnt = accessor(g, bin, p.attributes.JOINTS_0);
      const wgt = accessor(g, bin, p.attributes.WEIGHTS_0);
      for (let v = 0; v < pos.count; v++) {
        const P = [pos.arr[v * 3], pos.arr[v * 3 + 1], pos.arr[v * 3 + 2]];
        const out = [0, 0, 0];
        for (let k = 0; k < 4; k++) {
          const w = wgt.arr[v * 4 + k];
          if (!w) continue;
          const q = apply(boneMats[jnt.arr[v * 4 + k]], P);
          out[0] += q[0] * w; out[1] += q[1] * w; out[2] += q[2] * w;
        }
        for (let i = 0; i < 3; i++) {
          mn[i] = Math.min(mn[i], out[i]);
          mx[i] = Math.max(mx[i], out[i]);
        }
      }
    }
  });
  return { min: mn, max: mx, height: mx[1] - mn[1] };
}

// --- konfigurasi di halaman ---
const chars = {};
for (const m of html.matchAll(/(\w+): \{ url: '(assets\/360\/[^']+)', height: ([\d.]+) \}/g)) {
  chars[m[1]] = { url: m[2], height: parseFloat(m[3]) };
}
ok('tiga karakter GLB v2 terdaftar', ['cowok', 'cewek', 'berkerudung'].every((k) => chars[k]));
ok('berkerudung berkas sendiri (bukan clone cewek)',
  chars.berkerudung.url !== chars.cewek.url && /berkerudung-v2\.glb$/.test(chars.berkerudung.url));
ok('semua berkas v2', Object.values(chars).every((c) => /-v2\.glb$/.test(c.url)));
ok('jalur kerudung tempelan v1 sudah dihapus',
  !/buildHijab|cloneSkinned|loadGlbCharacters/.test(html));
ok('kredit Rocketbox MIT di tutorial',
  html.includes('Model karakter: Microsoft Rocketbox (lisensi MIT)'));
ok('lazy-load per karakter terpilih saja',
  /function loadGlbCharacter\(kind\)/.test(html) &&
  /if \(mode === 'game'\) loadGlbCharacter\(kind\)/.test(html));
ok('fallback prosedural tetap ada', /function buildCharacter\(kind\)/.test(html));

// --- lisensi ---
const license = fs.readFileSync(path.join(root, 'assets/360/LICENSE-ROCKETBOX.md'), 'utf8');
ok('LICENSE-ROCKETBOX.md memuat copyright Microsoft + MIT',
  license.includes('Copyright (c) 2020 Microsoft') && license.includes('MIT License'));

for (const [kind, cfg] of Object.entries(chars)) {
  const { g, bin, size } = parseGlb(cfg.url);
  ok(kind + ' berkas ada (' + size + ' byte)', size > 500000);
  ok(kind + ' asset.copyright Microsoft MIT',
    /Microsoft/.test(g.asset.copyright || '') && /MIT/.test(g.asset.copyright || ''));
  ok(kind + ' ekstensi hanya EXT_texture_webp',
    (g.extensionsUsed || []).every((e) => e === 'EXT_texture_webp'));
  const clips = g.animations.map((a) => a.name);
  for (const clip of ['idle', 'walk', 'run', 'jump']) {
    ok(kind + ' klip polos ' + clip + ' ada di GLB', clips.includes(clip));
  }
  // walk/run tanpa root motion horizontal (karakter digerakkan kode game)
  for (const clipName of ['walk', 'run']) {
    const a = g.animations.find((x) => x.name === clipName);
    let maxRangeXZ = 0;
    for (const c of a.channels.filter((ch) => ch.target.path === 'translation')) {
      const out = accessor(g, bin, a.samplers[c.sampler].output);
      for (const axis of [0, 2]) {
        let lo = Infinity, hi = -Infinity;
        for (let v = 0; v < out.count; v++) {
          lo = Math.min(lo, out.arr[v * 3 + axis]);
          hi = Math.max(hi, out.arr[v * 3 + axis]);
        }
        maxRangeXZ = Math.max(maxRangeXZ, hi - lo);
      }
    }
    ok(kind + ' ' + clipName + ' tanpa root motion XZ (' + maxRangeXZ.toFixed(3) + ' m)',
      maxRangeXZ < 0.01);
  }
  const b = skinnedBounds(g, bin);
  ok(kind + ' tinggi skinned ' + b.height.toFixed(3) + ' m ≈ target ' + cfg.height,
    Math.abs(b.height - cfg.height) < 0.01);
  ok(kind + ' kaki di y≈0 (minY ' + b.min[1].toFixed(4) + ')', Math.abs(b.min[1]) < 0.01);
  const s = cfg.height / b.height;
  ok(kind + ' skala normalisasi ≈1 (' + s.toFixed(4) + ')', s > 0.98 && s < 1.02);
  ok(kind + ' material *_opacity BLEND ada',
    g.materials.some((m) => /_opacity$/i.test(m.name) && m.alphaMode === 'BLEND'));
}

// --- urutan & rumus di kode halaman ---
const setup = html.slice(html.indexOf('function setupGlbChar'));
const iClear = setup.indexOf('o.boundingBox = null');
const iUpdate = setup.indexOf('model.updateMatrixWorld(true)');
const iBox = setup.indexOf('new THREE.Box3().setFromObject(model)');
ok('boundingBox cache dibuang sebelum Box3', iClear > -1 && iClear < iBox);
ok('updateMatrixWorld sebelum Box3', iUpdate > -1 && iUpdate < iBox);
ok('skala tinggi alami + fallback skala 1/offset 0 bila Box3 meleset',
  /const s = sane \? cfg\.height \/ h : 1/.test(setup) &&
  /inner\.position\.y = sane \? -box\.min\.y \* s : 0/.test(setup));
ok('frustumCulled=false dipertahankan', /o\.frustumCulled = false/.test(setup));
ok('alphaTest kecil material opacity (anti-halo tanpa mencukur rambut)',
  /_opacity\$\/i\.test\(m\.name\)\) m\.alphaTest = 0\.04/.test(setup));
ok('kecepatan jalan 1,7 / lari 4,0 m/s', /\(running \? 4\.0 : 1\.7\)/.test(html));
ok('timeScale walk terhadap 1,1 m/s', /clamp\(sp \/ 1\.1, 0\.7, 1\.7\)/.test(html));
ok('timeScale run terhadap 3,1 m/s', /clamp\(sp \/ 3\.1, 0\.8, 1\.5\)/.test(html));
ok('lompat: tunda vy 0,18 dtk + jump timeScale 1,15',
  /game\.jumpDelay = 0\.18/.test(html) && /actions\.jump\.timeScale = 1\.15/.test(html));

console.log('\n' + passed + '/' + passed + ' lulus');

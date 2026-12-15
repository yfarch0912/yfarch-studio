// Uji regresi karakter GLB halaman 360 View (360.html + assets/360/*.glb).
// Jalankan: node tools/test-360-characters.js
// Bug 15 Des 2026: Box3 dihitung sebelum model masuk scene -> bounding box
// skinned mesh ±82 unit (seharusnya ±4,8) -> karakter tampil semut 0,1 m;
// prefix klip cowok salah -> tanpa animasi. Uji ini menangkap keduanya
// dari berkas GLB nyata + urutan kode di halaman.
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
  return JSON.parse(d.toString('utf8', 20, 20 + len));
}

// Tinggi mentah model: geometri lokal z (sumbu tinggi) x skala node mesh.
// Cowok ±4,83 dan cewek ±4,64 unit -> skala normalisasi 1,7/h ±0,35-0,37.
function rawHeight(g) {
  const meshNode = g.nodes.find((n) => n.mesh !== undefined);
  const scale = (meshNode.scale || [1, 1, 1])[2];
  let min = Infinity, max = -Infinity;
  for (const p of g.meshes[meshNode.mesh].primitives) {
    const acc = g.accessors[p.attributes.POSITION];
    min = Math.min(min, acc.min[2]);
    max = Math.max(max, acc.max[2]);
  }
  return (max - min) * scale;
}

const chars = {};
for (const m of html.matchAll(/(\w+): \{ url: '(assets\/360\/[^']+)', prefix: '([^']+)' \}/g)) {
  chars[m[1]] = { url: m[2], prefix: m[3] };
}
ok('tiga karakter GLB terdaftar', ['cowok', 'cewek', 'berkerudung'].every((k) => chars[k]));
ok('berkerudung memakai GLB cewek yang sama', chars.berkerudung.url === chars.cewek.url);
ok('berkerudung di-clone dari basis cewek', /cloneSkinned\(gltf\.scene\)/.test(html));
ok('rambut berkerudung disembunyikan', /\/hair\/i\.test\(c\.name\)\) c\.visible = false/.test(html));

for (const [kind, cfg] of Object.entries(chars)) {
  const g = parseGlb(cfg.url);
  const clips = g.animations.map((a) => a.name);
  for (const clip of ['Idle', 'Walk', 'Run', 'Jump']) {
    ok(kind + ' klip ' + cfg.prefix + clip + ' ada di GLB', clips.includes(cfg.prefix + clip));
  }
  const h = rawHeight(g);
  const s = 1.7 / h;
  ok(kind + ' tinggi mentah wajar (' + h.toFixed(2) + ' unit)', h > 3 && h < 6);
  ok(kind + ' skala normalisasi wajar (' + s.toFixed(3) + ')', s > 0.25 && s < 0.5);
  ok(kind + ' hasil normalisasi 1,7 m', Math.abs(h * s - 1.7) < 1e-9);
}

// Urutan kode: cache boundingBox dibuang + matrixWorld di-update SEBELUM Box3.
const setup = html.slice(html.indexOf('function setupGlbChar'));
const iClear = setup.indexOf('o.boundingBox = null');
const iUpdate = setup.indexOf('model.updateMatrixWorld(true)');
const iBox = setup.indexOf('new THREE.Box3().setFromObject(model)');
ok('boundingBox cache dibuang sebelum Box3', iClear > -1 && iClear < iBox);
ok('updateMatrixWorld sebelum Box3', iUpdate > -1 && iUpdate < iBox);
ok('normalisasi ke 1,7 m di kode', /inner\.scale\.setScalar\(1\.7 \/ h\)/.test(setup));

console.log('\n' + passed + '/' + passed + ' lulus');

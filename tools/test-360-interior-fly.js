// Uji struktural tur interior + Fly + kualitas render + Mode GPU (360.html).
// Jalankan: node tools/test-360-interior-fly.js
// Simulasi geometri model contoh (jalan pintu->dapur->kamar, ghost, lantai
// interior) dijalankan terpisah dengan Three.js nyata saat pengembangan;
// uji ini menjaga kontrak UI/logika agar tidak regresi diam-diam.
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const html = fs.readFileSync(path.join(__dirname, '..', '360.html'), 'utf8');
let passed = 0;
function ok(name, cond) {
  assert(cond, name);
  passed += 1;
  console.log('PASS', name);
}

// Mode + tombol interior
for (const m of ['orbit', 'walk', 'fly', 'game']) {
  ok('mode ' + m + ' ada', html.includes('data-mode="' + m + '"'));
}
for (const [id, label] of [
  ['enter-btn', 'Masuk Interior'], ['ghost-btn', 'Tembus Dinding'],
  ['cut-btn', 'Potong Atap'], ['gpu-btn', 'Mode GPU'],
  ['fly-up-btn', 'Naik'], ['fly-down-btn', 'Turun']
]) {
  ok('tombol ' + label, html.includes('id="' + id + '"') && html.includes(label));
}
ok('slider tinggi potong', html.includes('id="cut-range"'));
ok('info GPU di panel', html.includes('id="gpu-info"'));

// Logika interior
ok('findInteriorPoint ada', /function findInteriorPoint\(\)/.test(html));
ok('enterInterior walk+game', /function enterInterior\(\)/.test(html) && /mode === 'game'/.test(html));
ok('ghost mematikan tabrakan', /function collideAt\([^)]*\) \{\s*\/\/[^\n]*\n\s*if \(ghostOn\) return;/.test(html));
ok('cangkang satu mesh diabaikan', /wholeShell = area > footArea \* 0\.82/.test(html));
ok('lantai interior supportY', /function supportY\(/.test(html) && /supportY\(game\.pos\.x/.test(html));
ok('walk memakai tabrakan', /collideAt\(camera\.position, feetNow, 0\.3\)/.test(html));
ok('potong atap clipping plane', /renderer\.clippingPlanes = cutOn \? \[cutPlane\] : \[\]/.test(html));
ok('cahaya interior mengikuti kamera', /interiorLight\.position\.set\(camera\.position\.x/.test(html));
ok('cahaya interior hanya di dalam bbox', /interiorGlow \+= \(\(inside \? 1 : 0\)/.test(html));

// Model contoh berinterior
for (const label of ['Ruang tamu', 'Kamar:', 'Dapur:', 'pintu depan TERBUKA', 'sofa', 'kulkas', 'ranjang']) {
  ok('model contoh: ' + label, html.includes(label));
}

// Fly
ok('stepFly tanpa tabrakan', /function stepFly\(dt\)/.test(html) && !/function stepFly[\s\S]{0,900}collideAt/.test(html));
ok('fly E/Spasi naik Q turun', /walk\.keys\['e'\] \|\| walk\.keys\[' '\]/.test(html) && /walk\.keys\['q'\]/.test(html));
ok('fly Shift cepat + scroll kecepatan', /fly\.speedMul/.test(html) && /addEventListener\('wheel'/.test(html));
ok('ganti mode cepat 1-4', /\{ 1: 'orbit', 2: 'walk', 3: 'fly', 4: 'game' \}/.test(html));
ok('joystick tampil di fly', /body\.fly \.joystick/.test(html));

// Kualitas render real-time
ok('lingkungan langit prosedural', /EquirectangularReflectionMapping/.test(html) && /scene\.environment = tex/.test(html));
ok('anisotropy + colorSpace tekstur', /maxAniso/.test(html) && /m\[key\]\.colorSpace = THREE\.SRGBColorSpace/.test(html));
ok('kaca reflektif transparan', /isGlass/.test(html) && /m\.roughness = 0\.08/.test(html));
ok('lantai glossy, dinding matte', /lantai agak glossy/.test(html) && /dinding matte/.test(html));
ok('bump halus hanya permukaan polos', /!m\.map && !m\.normalMap && !m\.bumpMap/.test(html));
ok('SSAO hanya Realistik', /ssao: true/.test(html) && (html.match(/ssao: false/g) || []).length === 2);
ok('composer MSAA + OutputPass', /samples: 4/.test(html) && /OutputPass/.test(html));
ok('renderFrame dipakai loop+simpan', (html.match(/renderFrame\(\)/g) || []).length >= 3);

// GPU
ok('powerPreference high-performance', /powerPreference: 'high-performance'/.test(html));
ok('deteksi WebGPU requestAdapter', /navigator\.gpu\.requestAdapter\(\{ powerPreference: 'high-performance' \}\)/.test(html));
ok('nama GPU WEBGL_debug_renderer_info', /WEBGL_debug_renderer_info/.test(html));
ok('Mode GPU menyalakan Realistik', /setQualityUi\('realistik'\)/.test(html));
ok('tutorial GPU dual-GPU Windows/NVIDIA', html.includes('NVIDIA Control Panel') && html.includes('Performa tinggi'));
ok('tutorial jujur bukan render offline', html.includes('bukan render offline'));
ok('tutorial tur interior + fly', html.includes('Tur interior — masuk ke dalam ruangan') && html.includes('Mode Fly — terbang bebas'));

// Perbaikan temuan uji browser live 16 Des 2026
ok('spawn interior dinilai (lapang+terkurung+pemandangan)',
  /function rayBoxDist\(/.test(html) && /enclosed \* 7/.test(html) &&
  /s\.enclosed >= 0\.75 && s\.clearance >= 0\.5/.test(html));
ok('interest perabot termasuk TV noCollide + oklusi dinding',
  /interestBoxes/.test(html) && /tallRel/.test(html) && /occl < d \* u - 0\.35 \* u/.test(html));
ok('spawn tidak berdiri di atas meja', /tablePenalty/.test(html) && /\* 25;/.test(html));
ok('enterInterior menghadap arah pandang terbaik',
  /walk\.yaw = yaw/.test(html) && /game\.camYaw = yaw/.test(html) &&
  /game\.heading = Math\.atan2\(pt\.dx, pt\.dz\)/.test(html));
ok('sofa-TV sumbu x (keduanya masuk frame dari selatan)',
  /sofa menghadap TV \(sumbu sofa-TV sepanjang x/.test(html) &&
  /konsol TV/.test(html) && /0x14181c, -1\.66, 1\.45, -0\.6/.test(html));
ok('drag menoleh tidak terlalu sensitif',
  /dx \* 0\.0022/.test(html) && /dx \* 0\.0026/.test(html) &&
  !/0\.0042/.test(html) && /clamp\(e\.clientX - lookDrag\.x, -60, 60\)/.test(html));
ok('karakter spawn di depan kamera dari interior',
  /DI DEPAN kamera/.test(html) && /\[\[2\.4, 0\], \[1\.6, 0\], \[3\.2, 0\]/.test(html));
ok('jarak kamera game adaptif di interior',
  /Jarak kamera adaptif/.test(html) && /wallDist - 0\.35 \* u/.test(html));
ok('potong atap default membuka atap penuh', /id="cut-range"[^>]*value="40"/.test(html));
ok('nama berkas simpan gambar unik waktu+urutan',
  /saveCounter \+= 1/.test(html) && /stamp \+ '-' \+ saveCounter \+ '\.png'/.test(html));

console.log('\n' + passed + '/' + passed + ' lulus');

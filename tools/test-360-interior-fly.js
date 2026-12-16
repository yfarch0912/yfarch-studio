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
ok('karakter+kamera dicari sebagai pasangan terlihat (placeGameNear)',
  /function placeGameNear\(eye\)/.test(html) && /dist < 2\.35 \* u/.test(html) &&
  /enclosedAt\(camX, camZ, feet, u\) < 0\.5/.test(html));
ok('jarak kamera game adaptif di interior',
  /Jarak kamera adaptif/.test(html) && /wallDist - 0\.35 \* u/.test(html));
ok('potong atap default membuka atap penuh', /id="cut-range"[^>]*value="40"/.test(html));
ok('nama berkas simpan gambar unik waktu+urutan',
  /saveCounter \+= 1/.test(html) && /stamp \+ '-' \+ saveCounter \+ '\.png'/.test(html));

// Perbaikan gagal uji ulang browser 16 Des 2026 (spawn terpotong + karakter hilang)
ok('spawn menilai rentang sudut kotak perabot vs FOV nyata',
  /const halfH = Math\.atan\(Math\.tan\(camera\.fov/.test(html) &&
  /lo >= -usable && hi <= usable/.test(html) && /cropPenalty/.test(html) &&
  /forePenalty/.test(html));
ok('spawn dua tahap kasar+perhalus (tidak membeku)',
  /scoreCandidate/.test(html) && /Perhalus sekitar kandidat terbaik/.test(html));
ok('tanaman bola hijau dikecilkan di sudut',
  /plant\(-1\.52, -2\.52, 0\.62\)/.test(html));
ok('FOV lebar mode jalan, orbit tetap 50',
  /function applyFov\(\)/.test(html) && /mode === 'orbit' \? 50 : \(camera\.aspect < 1 \? 72 : 62\)/.test(html));
ok('kamera game minimum 0,7 (tidak menembus dinding)',
  /wallDist - 0\.35 \* u\), 0\.7 \* u, 5\.4 \* u/.test(html) &&
  !/1\.7 \* u, 5\.4 \* u/.test(html));
ok('masuk Jalan-jalan selalu orang-ketiga + fallback depan bangunan ber-toast',
  /game\.pov = 'third'/.test(html) &&
  /Ruang terlalu sempit untuk kamera orang-ketiga — karakter dipindah ke depan bangunan/.test(html));
ok('enterInterior mode game memakai placeGameNear',
  /placeGameNear\(new THREE\.Vector3\(pt\.x/.test(html));

// Sembunyikan panel (arahan user 16 Des 2026: panel menutupi canvas)
ok('tombol sembunyikan/tampilkan panel ada',
  html.includes('id="ui-toggle"') && html.includes('Sembunyikan panel') &&
  html.includes('Tampilkan panel'));
ok('ui-hidden menyembunyikan panel+joystick+tombol aksi',
  /body\.ui-hidden \.panel, body\.ui-hidden \.joystick, body\.ui-hidden \.fly-btns, body\.ui-hidden \.game-btns/.test(html));
ok('toggle tersisa saat panel hilang', /\.ui-toggle \{ position: absolute; z-index: 8;/.test(html));
ok('keyboard H toggle panel', /e\.key\.toLowerCase\(\) === 'h'\) uiToggle\.click\(\)/.test(html));
ok('pilihan hide diingat localStorage',
  /localStorage\.setItem\('yf360-ui-hidden'/.test(html) &&
  /localStorage\.getItem\('yf360-ui-hidden'\) === '1'/.test(html));
ok('panel kiri lebih ringkas', /width: min\(428px/.test(html) && /max-width: min\(360px/.test(html));

// Tekstur asli SketchUp + pintu otomatis (arahan user 16 Des 2026)
ok('skp dimuat instanced + textures:true (tekstur asli tampil)',
  /toInstancedGLB\(new openskp\.SkpFile\(buf\)\.buildInstancedScene\(\), \{ textures: true \}\)/.test(html));
ok('fallback merged tetap textures:true',
  /toGLB\(new openskp\.SkpFile\(buf\)\.buildScene\(\), \{ textures: true \}\)/.test(html));
ok('deteksi pintu bernama pintu/door, kusen/handle dikecualikan',
  /function detectDoors\(obj\)/.test(html) && /pintu\|door/.test(html) &&
  /kusen\|frame\|handle\|gagang\|engsel\|hinge/.test(html));
ok('pintu berputar di engsel pivot', /pivot\.attach\(node\)/.test(html) && /d\.pivot\.rotation\.y = d\.sign \* d\.angle/.test(html));
ok('pintu membuka saat aktor mendekat, menutup saat menjauh',
  /dist < 1\.7 \* d\.u/.test(html) && /function updateDoors\(dt\)/.test(html) && /updateDoors\(dt\);/.test(html));
ok('klik pintu buka/tutup manual', /door\.manual = !/.test(html) && /Raycaster/.test(html));
ok('daun pintu tidak jadi penahan langkah', /!o\.userData\.doorLeaf/.test(html));
ok('blok ruangan besar tidak mengunci interior', /roomShell/.test(html));
ok('model contoh pintu depan tertutup bernama', /door\.name = 'Pintu depan'/.test(html));

console.log('\n' + passed + '/' + passed + ' lulus');

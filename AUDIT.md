# Audit & Perbaikan Situs — YFArchitect Studio

## Ronde 1 (2026-11-06, sebelum jurnal harian)
Sehat: berkas mandiri 1,64 MB, `lang="id"`, alt gambar lengkap, 1 h1, nomor WA konsisten.
Temuan: tanpa meta description/OG/favicon; form Book a Call palsu; chat "AI" = skrip lokal; sosmed hanya toast; tombol All entries statis; klaim "65%" tanpa sumber di excerpt jurnal.

## Ronde 2 (2026-11-06) — SEMUA DIPERBAIKI & DIUJI
Katalog interaksi dummy yang ditemukan (semua dari pembacaan handler JS):
1. `book-call-form` submit → hanya toast konfirmasi palsu, data hilang.
2. `all-projects-btn` → toast "6 of 24 works" (klaim 24 karya; yang ada 6).
3. `all-entries-btn` → toast statis "All 4…" (angka basi begitu jurnal bertambah).
4. `footer-directions-btn` → toast alamat, tidak membuka peta.
5. `.social-link` (IG/Threads) → toast, tidak membuka profil.

Perbaikan yang diterapkan:
- **Head/SEO:** meta description, canonical `https://yfarchstudio.web.id/`, Open Graph + Twitter Card (gambar = foto jurnal), theme-color, favicon SVG monogram YF (`assets/favicon.svg`), JSON-LD ProfessionalService (nama, telepon, alamat Probolinggo, jam, sameAs IG/Threads).
- **Form Book a Call → WhatsApp asli:** submit menyusun pesan (nama+lokasi, jadwal slot terpilih, nomor, kebutuhan) dan membuka `wa.me/6282142424750` dengan teks terisi. Tidak ada lagi konfirmasi palsu.
- **Semua Edisi fungsional:** tombol membuka modal daftar seluruh edisi dari `notesData`; klik edisi membuka isinya (fungsi `openNote` dipakai bersama baris jurnal & daftar edisi). Judul modal catatan kini berlabel "JURNAL ARSITEKTUR DUNIA · <tanggal>".
- **All Projects jujur:** modal berisi tepat 6 karya yang memang tampil di halaman, tanpa angka karangan; klik karya menggulir ke seksi Work.
- **Directions → Google Maps** (query Probolinggo, Jawa Timur).
- **Sosmed → profil asli:** Instagram `https://www.instagram.com/yfarch`, Threads `https://www.threads.net/@yf_arch` (sesuai handle yang tercantum di situs), target _blank + rel noopener.
- **Label asisten jujur:** "AI Architect Assistant / ONLINE" diganti "YFA Asisten Studio — asisten virtual, jawaban otomatis dari data studio" (mesinnya memang skrip kata kunci lokal).
- **Identitas jurnal dipertegas:** judul seksi "Latest notes" → **"Jurnal Arsitektur Dunia"** + masthead mono: "JURNAL YFARCHITECT STUDIO · TERBIT HARIAN · Telaah pakar … · Sumber terverifikasi, foto asli berkredit"; tombol "All entries" → "Semua edisi"; label nav/footer "Journal" → "Jurnal".
- **Klaim dibersihkan:** angka "65%" tanpa sumber dihapus dari excerpt; asterisk markdown liar (`*clerestory*`, `*cross-ventilation*`) dibersihkan.
- **Jurnal edisi perdana ditulis ulang metode pakar + FOTO ASLI:** thumbnail ilustrasi AI diganti foto asli fasad GEM (Fatima Ayman via Wikimedia Commons, CC0, dikreditkan di alt, isi, dan arsip). Isi kini berstruktur ilmiah: OBJEK & KONTEKS → METODE 1 Geometri Kontekstual → METODE 2 Fasad Cahaya Pasif → METODE 3 Sirkulasi sebagai Narasi → Relevansi Praktik Tropis → Sumber & Foto.

Uji: `node --check` skrip inline lulus; smoke jsdom **9/9 PASS** (modal jurnal+struktur+kredit, daftar 5 edisi & navigasinya, link IG asli, form→wa.me berisi data, modal karya 6 tanpa klaim 24).

Catatan sisa (jujur): berkas tetap 1,65 MB (16 gambar data-URI bawaan desain awal) — pemisahan aset bisa menurunkan bobot, tetapi mengubah karakter berkas tunggal kiriman user; belum dilakukan. Slot jadwal konsultasi masih label hari statis (Kam/Jum/Sen/Sel) bawaan desain; tanggal dinamis belum dipasang.

## Ronde 3 — Artikel/Jurnal + halaman penuh + galeri dokumentasi (2026-11-06, perintah user)
- Nama diganti "Jurnal" → "Artikel/Jurnal" di seluruh situs (nav, judul seksi, masthead, meta/OG/JSON-LD, modal, footer).
- Halaman penuh baru: artikel.html (dibangun tools/build_artikel_page.py dari notesData) — semua artikel tampil utuh + galeri; tombol beranda "Semua artikel" kini menaut ke sana (modal daftar edisi dihapus).
- Fokus visual (aturan user): setiap artikel bergaleri banyak gambar; dokumentasi foto ASLI wajib ada & berkredit; ilustrasi AI boleh dengan label "ILUSTRASI AI". Edisi GEM kini 4 gambar: 3 foto asli Wikimedia Commons (Fatima Ayman CC0; Holger Uwe Schmitt CC BY-SA 4.0; Slyronit CC BY-SA 4.0) + 1 ilustrasi AI aksonometrik berlabel.
- Thumbnail 4 entri arsip lama diekstrak dari data-URI menjadi berkas assets/journal/arsip-1..4.webp (kind "DOKUMENTASI STUDIO"); index.html menyusut ±105KB.
- tools/add_journal_entry.py: mendukung field images[], pemotong objek tahan kurung bersarang, dan membangun ulang artikel.html setiap entri baru.

## Ronde 4 — Routing bersih + artikel per halaman (2026-11-06, perintah user)
- vercel.json cleanUrls: semua URL tanpa .html (/artikel.html → /artikel, /index.html → /).
- Jurnal tidak lagi satu halaman ramai: artikel.html menjadi INDEKS (kartu tautan), setiap artikel berdiri di halaman sendiri artikel/<slug>.html (dibangun tools/build_artikel_page.py dari notesData; bidang slug baru di notesData + entry.json).
- Baris jurnal di beranda kini tautan langsung ke /artikel/<slug> (modal baca openNote dihapus); tombol "Semua artikel" → /artikel.
- Halaman artikel: hero + isi + galeri + navigasi artikel lebih baru/lebih lama; canonical bersih yfarchstudio.web.id/artikel/<slug>.
- Uji: smoke jsdom 11/11; uji ujung-ke-ujung tool di sandbox (entri ke-7: slug wajib, nomor ulang, pemotongan 6 baris, halaman usang terhapus) lulus — termasuk perbaikan validasi bump saat pemotongan.

## Ronde 5 — Kursor invert landing (2026-11-06, perintah user)
- Kursor lama (panah bawaan + titik lime membuntuti + ring putus-putus) diganti kursor invert ala galeri: titik kecil putih mix-blend-mode:difference mengikuti pointer rapat (lerp 0.4); panah bawaan disembunyikan hanya pada pointer halus (html.custom-cursor-on dari JS + media pointer:fine ≥769px; sentuh/HP tetap bawaan).
- Masuk area gambar (data-cursor="lens": showreel, 6 kartu karya, 6 baris artikel): titik memudar dan ring berubah jadi bulatan besar 88px putih difference (invert penuh). Di tautan/tombol: membesar sedang (18px/48px). Di kolom isian: kursor kustom sembunyi, kursor teks bawaan bekerja.
- State kini via delegasi mouseover (tahan konten dinamis/modal/chat). Smoke jsdom 8/8.

## Ronde 6 — Smooth scrolling Lenis + perbaikan modal (2026-11-06, perintah user)
- Mesin gulir lama (hijack roda buatan sendiri) diganti Lenis 1.1.18 (CDN jsdelivr): fisika durasi 1,25 dtk, gulir tetap natif (sticky/parallax/reveal utuh), stop saat modal terbuka, data-lenis-prevent pada kartu modal & panel chat. Cadangan: tanpa CDN / prefers-reduced-motion → gulir bawaan + behavior smooth. Halaman artikel ikut memakai Lenis (snippet di builder).
- PERBAIKAN REGRESI ronde 5: openModal masih memanggil bindCursorTargets() yang sudah dihapus saat kursor diganti delegasi → berpotensi ReferenceError saat modal dibuka. Panggilan basi dibuang; teruji modal karya buka/tutup bersih (smoke 6/6).

## Ronde 7 — Audit menyeluruh + pemulihan routing per halaman (2026-11-10, perintah user)
Temuan audit (live + lokal):
- **KRITIS — routing per halaman putus:** batas 6 baris beranda memotong notesData dan builder MENGHAPUS artikel/<slug>.html milik entri terpotong. 4 artikel arsip studio (mono-pitch, kanopi carport, bata ekspos, denah 4 kamar) live **404**; GEM akan menyusul terhapus pada edisi berikutnya.
- robots.txt & sitemap.xml tidak ada (404); halaman 404 = bawaan Vercel 79 byte polos.
- Halaman artikel tanpa og:image/Twitter Card/JSON-LD; og:image beranda menunjuk domain vercel.app, bukan domain utama.
- Header keamanan minim (hanya HSTS dari Vercel); aset /assets tanpa cache panjang.
- Sehat: semua tautan internal bersih tanpa .html; canonical benar; semua <img> ber-alt; node --check lulus; Lenis & kursor invert utuh. Bobot beranda 1,57 MB (12 gambar data-URI portofolio, karakter berkas tunggal kiriman user — diterima sadar, tidak diubah).

Perbaikan:
- **Routing per halaman dipulihkan permanen:** builder kini menggabungkan notesData + arsip journal/*.json (notesData menang; terurut tanggal desc) → 10 halaman artikel, indeks /artikel memuat semua 10, rantai prev/next melintasi arsip. 4 entri arsip dipulihkan dari riwayat git (commit f580758) ke journal/arsip-<slug>.json; gambar arsip-1..4.webp masih ada. Halaman hanya dihapus bila slug hilang dari gabungan data — edisi harian berikutnya tidak akan memutus URL lama.
- **SEO:** sitemap.xml (12 URL + lastmod) dibangun otomatis oleh builder tiap edisi; robots.txt menunjuk sitemap; og:image + Twitter Card di indeks & semua halaman artikel; JSON-LD schema Article (headline, datePublished, author/publisher) per artikel; og:image beranda → domain yfarchstudio.web.id.
- **404 bermerek:** 404.html seirama halaman artikel (tautan Beranda / Semua artikel / WhatsApp).
- **Header:** vercel.json + X-Content-Type-Options, Referrer-Policy, X-Frame-Options SAMEORIGIN, Permissions-Policy; Cache-Control immutable 1 tahun untuk /assets/* (nama berkas unik bertanggal).
- Uji: builder bersih; node --check lulus; smoke jsdom 10/10 (6 baris beranda, 10 kartu indeks, arsip pulih + canonical + JSON-LD valid + og:image, rantai GEM→arsip, galeri Bosco utuh).

## Ronde 8 — Semua animasi 3D disederhanakan menjadi statis (2026-11-11, perintah user)
Latar: user menilai animasi 3D membuat landing "kurang simple" dan memilih opsi "sederhanakan semua animasi 3D" (bukan hero saja).
- **Hero:** showreel 22 detik (4 mode berganti otomatis, rotasi mengikuti kursor + putaran otomatis, telemetri sudut berubah-ubah) DIHAPUS. Canvas kini satu gambar isometric statis (sudut tetap 0.62/0.36, build 100%, mode Full Isometric + panah struktur). Tab mode (4 tombol), progress bar, tombol "Play with sound" + synth WebAudio, dan baris petunjuk kursor dihapus dari HTML & JS. Canvas digambar ulang hanya saat resize/load/scroll (kotak hero memang melebar saat scroll) agar tetap tajam — gambarnya sendiri tidak bergerak.
- **About dissector:** putaran otomatis + yaw mengikuti kursor dihapus; gambar statis pada explode saat ini. Slider explode & tombol 4 lapis TETAP berfungsi (interaksi sengaja oleh pengunjung, menggambar ulang satu frame per perubahan) — bukan animasi ambient.
- **Services:** Arch statis (sudut tetap); Interior statis (furnitur terakit, explode 0, tanpa hover); Masterplan statis (garis bidik crosshair kursor dihapus); Build statis di tahap akhir 100% (time-lapse otomatis + scrub kursor dihapus; progress bar penuh; readout tahap 5/5).
- **Methodology (hww):** ayunan yaw sinusoidal dihapus; sudut tetap 0.56; tombol 6 fase tetap mengganti tahap gambar secara statis.
- Semua teks "GERAKKAN KURSOR…" diganti keterangan statis yang jujur. Yang TIDAK diubah: kursor invert (ronde 5), Lenis (ronde 6), pelebaran kotak hero saat scroll, reveal scroll & counter statistik — bukan animasi 3D.
- Uji: node --check lulus; smoke jsdom eksekusi penuh (canvas di-stub): 0 error, 7 canvas utuh, 0 tombol mode/sound/progress, 0 teks petunjuk kursor. Berkas menyusut ±7,3 KB.

## Ronde 9 — Canvas isometric diganti video arsitektur (2026-11-11, perintah user)
Klarifikasi user atas ronde 8: maksudnya bukan distatiskan — seluruh isometric 3D diganti **video hasil generate bertema arsitektur**.
- 6 video digenerate (batas alat 6/pesan): hero (orbit rumah tropis mono-pitch, senja), about (kolom beton & kisi kayu), services arch (eksterior modern), int (ruang keluarga hangat), mp (aerial kawasan), build (time-lapse konstruksi). Semua 1280×720 10 dtk; frame tiap video diperiksa visual satu per satu sebelum dipasang. Master mentah (77 MB) disimpan di luar repo (~/yfarch-video-src).
- Web: hero dikompres 2,4 MB (720p CRF30); lima lainnya ±0,5–1,1 MB (540p CRF32); poster WebP per panel. Total video ±6,7 MB; yang di bawah lipatan lazy-load via IntersectionObserver (poster tampil duluan, video diputar saat mendekati viewport, jeda saat jauh; prefers-reduced-motion → poster saja).
- 6 canvas diganti <video> memakai id/class CSS yang sama (layout utuh); mesin JS keenam canvas + slider explode About dihapus; tombol lapis About kini hanya mengganti teks rincian (readout "LAPIS: …"). Semua judul/readout panel ditulis ulang jujur + label "ILUSTRASI VIDEO AI" di keterangan panel (video generik, bukan dokumentasi proyek asli).
- Tersisa 1 canvas: methodology (#hww-bim-canvas) — video ke-7 menyusul pada pesan berikutnya karena batas 6 video per pesan.
- Uji: node --check lulus; smoke jsdom 0 error (termasuk perbaikan guard matchMedia); 6 <video> + 1 canvas utuh.

## Seksi Harga + domain yfarch.my.id (2026-11-22)
- Seksi "Harga" (#harga) ditambahkan atas perintah user dengan data harga resmi dari user (22 Nov 2026): 6 paket desain per m² (Basic Rp35rb, Standard Rp66,5rb [PALING POPULER, kartu gelap], Pro/Interior/Exterior Rp101,5rb, Complete Rp175rb [BEST VALUE]; semua diskon 30% dari harga normal) + layanan terpisah RAB Rp12.750/m² (diskon 15%, output Excel + PDF). Tombol "Hitung Estimasi" membuka kalkulator modal: tarif × luas + opsi tambah RAB, total live, CTA WhatsApp dengan ringkasan terisi. Link "Harga" ditambahkan ke nav. Commit 91c2437; smoke jsdom 22/22 PASS; deploy CLI Ready (yfarch-studio-by31d6xkj); verifikasi live: seksi + harga tampil di kedua domain, 22/22 artikel tetap 200, sitemap 24 URL.
- Domain yfarch.my.id BELUM bisa dipasang: domain itu sudah terdaftar di konteks/akun Vercel LAIN ("already exists under a different context") dan saat ini menyajikan situs lain berjudul "YF ARCH — Jasa Arsitek & Desain Rumah Tropis di Probolinggo" (www 200, apex 308 → www). Akun yfarch0912/ashiap tidak punya akses. Langkah user: lepaskan yfarch.my.id dari akun Vercel yang memegangnya, setelah itu domain dipasang ke proyek ini dari sini.

## Ganti video hero: rumah tropis → rumah modern arsitektural (2026-11-24)
- Atas perintah user (contoh gambar gaya ARCALOCA, minta "lebih arsitektural"): video hero lama (rumah tropis) diganti video AI baru 1280×720 10 dtk — rumah modern atap miring 1 sisi, sirip terracotta, panel arang, plafon kayu, beton ekspos, gerbang baja hitam. Judul HUD + label + telemetry diperbarui ("RUMAH MODERN ...", "SIRIP TERRACOTTA · PANEL ARANG · PLAFON KAYU · BETON EKSPOS"); label "ILUSTRASI VIDEO AI" dipertahankan.
- Catatan: generate pertama (image-to-video dari contoh user) menghasilkan video PORTRAIT + frame awal menyalin logo studio lain — DITOLAK, tidak dipakai. Video final dibuat text-only, landscape, tanpa teks/logo. File lama dibackup di ~/yfarch-video-src/hero-old-tropis.mp4.
- Panel About (workbench video + tombol LAPIS struktur) dilaporkan user tidak nyambung 24 Nov — rekomendasi: hapus workbench; menunggu keputusan user.

## Ronde 10 — Video hero baru + panel About dihapus + Sendai live (2026-11-24)
- Video hero diganti atas permintaan user: dari rumah tropis mono-pitch menjadi rumah modern yang lebih arsitektural mengikuti contoh user (atap miring 1 sisi, sirip terracotta, panel arang, plafon kayu, beton ekspos, gerbang baja hitam; tanpa teks/logo). Generate pertama ditolak (portrait + menyalin logo studio lain dari contoh); hasil pakai: 1280×720, dikompres 1,78 MB + poster baru; HUD/label hero diperbarui, label ILUSTRASI VIDEO AI dipertahankan. Commit 3716dad. Master lama dibackup di ~/yfarch-video-src/hero-old-tropis.mp4.
- Panel About (workbench bedah lapis struktur: video about.mp4 + tombol LAPIS + readout inspeksi) DIHAPUS atas perintah user ("ga nyambung, mending hapus") — HTML + CSS + JS section 5 dibuang, kalimat penunjuk di paragraf statement dipangkas, berkas about.mp4/about-poster.webp dihapus dari repo. Simulator parametrik + stats-grid di seksi yang sama DIPERTAHANKAN (tidak ada di screenshot keluhan). Smoke jsdom 9/9, nol error JS. Commit 75cb13b.
- Artikel #20 Sendai Mediatheque (commit c4a763e, tertahan MCP 403 sejak pagi) ikut terbit dalam deploy yang sama setelah user menyetujui CLI dua kali (widget hero + widget artikel). Deploy CLI Ready yfarch-studio-691zxuixj; verifikasi: Sendai 200 kedua domain + 5 gambar 200, hero.mp4 live 1.784.634 byte, workbench 0 di beranda live, sweep 24/24 artikel 200, sitemap 26 URL.

## Ronde 11 — Hero diganti tur render proyek terbaru user (2026-11-24)
- User mengirim 8 render proyek rumah modern 2 lantai (fasad siang/sudut/malam, ruang keluarga, dapur ×2, kamar utama ×2) dan meminta video hero diganti menjadi tur yang nyambung dari fasad ke interior memakai render tersebut.
- Hasil: video 25 detik 1280×720 (2,93 MB) — urutan fasad depan → fasad sudut → ruang keluarga → dapur → kamar utama → fasad malam, disambung crossfade 1 detik. Klip fasad depan & fasad malam dianimasikan AI dari render (setia, tanpa distorsi); 4 segmen tengah memakai gerakan kamera pelan (zoom/pan) di atas render asli persis karena generator video sempat down (502) di tengah proses — dinyatakan terbuka ke user. Teks hero diganti total: judul "TUR RENDER — RUMAH MODERN 2 LANTAI", telemetri material rumah ini, label pil "Tur Render Fasad → Interior", array judul JS diselaraskan; nol sisa mono-pitch di markup hero. Poster diganti dari frame klip pertama. Video hero sebelumnya dibackup di ~/yfarch-video-src/hero-prev-arsitektural.mp4; master segmen di ~/yfarch-video-src/hero2/.
- Commit 5d08d92; user menyetujui via widget; deploy CLI Ready yfarch-studio-lkgcdwf7m; verifikasi live: hero.mp4 2.932.125 byte di kedua domain, poster 200, artikel Sendai tetap 200, seksi Harga utuh.
- PERBAIKAN CACHE (24 Nov, sore): user melaporkan video hero di landing "belum berubah" padahal berkas live sudah baru. Penyebab: /assets/* dilayani Cache-Control immutable 1 tahun (Ronde 7) dan nama berkas hero.mp4 tidak berubah, jadi browser pengunjung lama menyajikan versi cache. Perbaikan: berkas diganti nama menjadi hero-tour.mp4 + hero-tour-poster.webp (commit fb2472e, deploy CLI Ready yfarch-studio-76ulorxp2, terverifikasi kedua domain mereferensikan URL baru). ATURAN KE DEPAN: setiap mengganti berkas di /assets, WAJIB ganti nama berkas (atau versi), jangan timpa nama yang sama.

## Ronde 12 — Seksi About ditenangkan + kartu Work halaman karya (2026-11-24)
- User menilai seksi About (statement + simulator + statistik) "terlalu rame" dan meminta font dikecilkan & disesuaikan tema. Perubahan (commit 818f090): .about-statement clamp(26px,3vw,44px) lh 1.16 → clamp(20px,2vw,27px) lh 1.45 warna #26261F; .stat-num maks 56px → 40px; hover kartu statistik tanpa flip hitam-lime; ungu simulator (label/nilai/slider) → netral #111; nilai output simulator 17 → 15,5px. Mockup widget ditunjukkan ke user sebelum deploy.
- Kartu Work baru (commit 4961e14): "Rumah Modern Dua Lantai" (07) sebagai baris lebar penuh di grid Work, menaut langsung ke /work/rumah-modern-2-lantai (handler klik modal dilewati via atribut data-direct); halaman karya (commit 803659b, 8 render WebP + spek + CTA WA) kini tayang. Builder sitemap ditambal agar URL karya permanen (sitemap 27 URL).
- Deploy CLI gabungan Ready yfarch-studio-amjc5dsji atas persetujuan user; verifikasi live: halaman karya 200 kedua domain + 8/8 gambar 200, kartu tampil di beranda, CSS About baru melayani, ungu simulator 0.

## Ronde 13 — Penjualan YF Builder: checkout QRIS Sakupay + aktivasi lisensi (2026-12-12, lokal, BELUM deploy)
- User memilih payment gateway Sakupay (sakupay.site) setelah diperingatkan risiko operator baru tanpa izin BI terlihat + dana ditahan di saldo mereka (mitigasi: tarik sesering mungkin). Skema API/webhook sesuai docs resmi SDK npm sakupay — catatan di docs/SAKUPAY-API.md (signature HMAC-SHA256 atas "{timestamp}.{rawBody}", header x-sakupay-*).
- YF Builder naik v2.1.0 dengan aktivasi lisensi terikat Machine ID (HMAC-SHA256); .rbz publik di downloads/ (tak berguna tanpa kode). Generator manual untuk penjualan WA di ~/workspace/yf-builder/generator/ (di luar repo).
- Backend: api/checkout.js + api/webhook-sakupay.js + api/order.js (+ api/_lib.js), order di Vercel Blob (REST, belum terverifikasi live) fallback file lokal. Harga placeholder sandbox Rp10.000 via env PRICE_IDR — harga final BELUM diputuskan user. UI checkout QRIS + polling di plugins.html, WA tetap jalur manual.
- Uji lokal lulus: tools/test-checkout.js 21 pemeriksaan (vektor lisensi cocok implementasi Python, HMAC webhook, alur checkout->paid->lisensi dengan fetch mock, idempotensi). jsdom smoke plugins.html lulus.
- Menunggu: API key Sakupay user (sk_test_ dulu), harga final, login Vercel pulih untuk deploy + registrasi webhook + uji sandbox end-to-end, uji live plugin di SketchUp PC user.

## Ronde 14 — About total + STORE EZTexture + deploy massal (2026-12-11 s.d. 13)
- About dibangun ulang total dari yfarch.my.id lalu disederhanakan ala yusuffahrezzi.my.id atas arahan user: foto principal cut-out bersih lebih besar (principal-polo-v2.webp, hover helm v2; aksesori melayang dihapus atas perintah user), teks kanan, Landscaping ditambahkan (pill + kartu Capabilities), gelar "koordinator BIM" diganti berpengalaman desain arsitektur/interior/estimator, ditambah kemampuan aplikasi full-stack, website & landing page (bio, pill, BIDANG, kartu Capabilities). Simulator + stats grid lama dihapus.
- Menu top bar "Plugins" diganti "STORE" (URL tetap /plugins). Produk store: YF Builder dihapus dulu atas perintah user, diganti YF EZTexture Rp65.000 diskon dari Rp110.000 (keputusan user). Model penjualan dipilih user: unduh dulu terkunci + kode aktivasi terikat Machine ID 1 PC, nama/email pembeli tampil di plugin. Checkout QRIS Sakupay nominal katalog 65000, lisensi derivasi "|yf-eztexture", spesifikasi di docs/LISENSI-EZTEXTURE.md. Sandbox Sakupay terbukti 201 setelah header User-Agent browser (403 lama = Cloudflare bot block 1010). Pengaman segera-hadir otomatis (d16f52b): selama downloads/YF-EZTexture.rbz belum ada, tombol unduh + checkout nonaktif bertuliskan segera hadir, aktif sendiri begitu file terpasang. Uji checkout 26/26.
- LOGIN VERCEL PULIH 13 Des 2026 02:42 WIB (device flow, user memasukkan kode email sendiri di browser). Deploy produksi massal yang ditunggu sejak 25 Nov: commit d16f52b, deployment dpl_4D9ep3kJoXJVZbMQn3Ncmu88ty5a (yfarch-studio-pr3g6bxoa-ashiap.vercel.app), Ready, alias yfarchstudio.web.id. Isi: About baru + menu STORE + store EZTexture segera-hadir + 18 edisi jurnal antre #21–#38.
- Verifikasi live 13 Des 2026 kedua domain (yfarchstudio.web.id + yfarch-studio.vercel.app): / 200 (STORE, principal-polo-v2, estimator, full-stack, lanskap, 0 "koordinator BIM"), /plugins 200 (EZTexture Rp65.000, segera hadir, rbz 404 sesuai pengaman), /artikel 200, sweep 42/42 artikel 200, sitemap 46 URL memuat /plugins + zeitz-mocaa-cape-town, robots 200, aset principal-polo-v2 + gambar jurnal #38 200, halaman work 200.
- Menunggu: file YF EZTexture dari user (masih diubah/diuji) → tanam aktivasi + pasang downloads/YF-EZTexture.rbz → kunci live Sakupay via formulir aman + env + registrasi webhook → tes pembelian nyata. Akun pembeli/login ditunda atas keputusan user (jual simpel dulu).

## Ronde 15 — Jurnal #39 Rolex Learning Center live (13 Des 2026)
- Edisi 13 Des 2026: "Bedah metode Rolex Learning Center EPFL" (SANAA), slug rolex-learning-center-epfl, commit 61bd0dc, 437 kata, 3 metode, galeri 5 FOTO ASLI Wikimedia Commons (Guilhem Vellut CC BY 2.0, Mikado1201 CC BY-SA 3.0, Fridolin freudenfett CC BY-SA 4.0). Cron deploy MCP masih 403 scope ashiap; user menyetujui deploy CLI untuk edisi ini (12:46 WIB).
- Deploy produksi CLI: deployment dpl_Bh1pu3adbtQtwWpR9VyQeXAkn6kQ (yfarch-studio-amfppes0b-ashiap.vercel.app), Ready, alias yfarchstudio.web.id. Resep staging bersih, staging dihapus setelahnya.
- Verifikasi live kedua domain: /artikel/rolex-learning-center-epfl 200 (judul + METODE), /artikel memuat Rolex, beranda menaut slug Rolex + menu STORE, 5 foto + thumb 200, /plugins 200 mode segera-hadir, sitemap 47 URL memuat slug Rolex, 5 artikel lama acak 200 (grand-egyptian-museum, zeitz-mocaa-cape-town, burj-khalifa-dubai, sendai-mediatheque, fallingwater). Total artikel live 43.

## Ronde 16 — Marketplace Store + voucher live (13 Des 2026)
- Halaman store dibangun ulang jadi marketplace (ebbe158 backend + 844da37 halaman): menu "Store" (URL tetap /plugins), pencarian, 7 chip kategori (Semua, Plugins, Landing Page, Aset 3D, Tekstur, Blok CAD (DWG), Template RAB), grid produk, keranjang drawer tersimpan localStorage, checkout QRIS sekali bayar untuk semua item, Machine ID hanya wajib bila ada item lisensi, kode lisensi + tautan unduh per produk setelah lunas. Katalog terpusat api/_lib.js, harga selalu dari server. Satu-satunya produk nyata YF EZTexture Rp65.000 coret Rp110.000 mode segera-hadir (file belum ada); kategori lain "Produk segera hadir", tidak ada produk/harga karangan. Cara menambah produk: docs/STORE-PRODUK.md.
- Voucher/kupon (e4edeba backend + 47410ab UI): kotak "PUNYA VOUCHER / KUPON?" di checkout, validasi server POST /api/voucher + validasi ulang di checkout, potongan persen/nominal, minimal belanja + kedaluwarsa opsional, subtotal/potongan/total tampil terpisah, total Rp0 ditolak checkout QRIS. Belum ada kode voucher aktif (VOUCHERS kosong, contoh nonaktif berkomentar) — menunggu kode + potongan dari user. Uji checkout 58/58, halaman store 27/27.
- Deploy produksi CLI atas persetujuan eksplisit user 13 Des 2026 14:35 WIB: commit 47410ab, deployment dpl_22KNfvNMqghq7DjLs7cHiD67UZVx (yfarch-studio-72evybgsy-ashiap.vercel.app), Ready, alias yfarchstudio.web.id. Resep staging bersih, staging dihapus setelahnya.
- Verifikasi live kedua domain (yfarchstudio.web.id + yfarch-studio.vercel.app): / 200 menu Store, /plugins 200 (chip kategori lengkap, EZTexture + harga 65000 di data halaman, "PUNYA VOUCHER" ada, segera hadir), /artikel/rolex-learning-center-epfl 200, /sitemap.xml 200. Catatan: uji POST /api/voucher kode tak dikenal belum terlaksana (persetujuan aksi tidak terjawab saat verifikasi) — endpoint teruji lokal 58/58, verifikasi live menyusul.
- Menunggu: file + harga produk kategori lain, kode voucher dari user, file EZTexture final → aktivasi lisensi + unduhan aktif + kunci live Sakupay + webhook + tes pembelian.

## Ronde 17 — Menu 360 View (14 Des 2026, lokal, BELUM deploy)
- Halaman baru 360.html (URL /360) + menu "360 View" di top bar beranda & Store; /360 masuk sitemap.xml + generator tools/build_artikel_page.py (bertahan setelah build jurnal).
- Viewer Three.js 0.160.0 (CDN jsdelivr terkunci): unggah drag&drop/tombol .skp (openskp@1.8.0 via esm.sh, lazy dynamic import, parse di browser: new SkpFile(buffer).buildScene() → toGLB) dan .glb/.gltf langsung; file tidak dikirim ke server (dinyatakan di UI), batas 60 MB, error jujur + saran ekspor GLB. Mode Orbit 360 (putar/zoom/pan + tur otomatis), Walkthrough setinggi mata 1,6 m (WASD/panah + drag menoleh; joystick sentuh di HP), preset Realistik/Medium/Ringan (pixelRatio, bayangan PCFSoft 2048/1024/mati, ACES tone mapping) ganti tanpa reload, slider matahari, fullscreen, model contoh prosedural berlabel jujur, info nama file + objek/segitiga.
- UI: panel kontrol melayang di atas kanvas (segmented mode + kualitas), tombol Tutorial mencolok di top bar membuka modal 5 langkah bahasa awam (unggah, orbit vs walkthrough, kontrol desktop/HP, preset, tips material) — tidak auto-tampil, tombol saja.
- Verifikasi: node --check modul lulus; smoke jsdom struktural 12/12; CDN three + openskp terjangkau 200. BELUM terverifikasi di browser sungguhan: Chromium VM menolak headless (kebijakan WebGL) dan unduhan browser uji menunggu persetujuan yang kedaluwarsa; parse .skp sample belum dieksekusi lokal. Mockup screenshot menyusul setelah deploy (browser live) atau persetujuan unduh browser uji. Hasil visual bergantung material/tekstur model — penampil interaktif, bukan render foto.
- DEPLOY 14 Des 2026 19:17 WIB atas pilihan user "Deploy 360 View, lalu uji + mockup dari situs live": CLI staging bersih, deployment dpl_EyncbEYFiC5v97aseqRy9MJajtFm Ready, ter-alias https://yfarchstudio.web.id. Verifikasi live kedua domain (yfarchstudio.web.id + yfarch-studio.vercel.app) semua 200: /360 (judul "360 View — YFArchitect Studio", tombol Tutorial, accept=".skp,.glb,.gltf"), beranda + /plugins memuat menu "360 View", sitemap memuat /360, artikel MASP tetap 200. Uji browser sungguhan + mockup screenshot menyusul dari situs live.

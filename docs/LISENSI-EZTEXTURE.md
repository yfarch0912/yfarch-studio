# Spesifikasi aktivasi lisensi YF EZTexture

Model penjualan (keputusan user 12 Des 2026): **unduh dulu terkunci +
Machine ID**. File plugin gratis diunduh siapa pun dari
`downloads/YF-EZTexture.rbz` di halaman `/plugins`, tetapi semua tool
terkunci sampai pembeli memasukkan kode aktivasi yang terikat ke satu PC.
Kode yang dibagikan ke PC lain tidak akan valid.

## Alur pembeli

1. Unduh `YF-EZTexture.rbz` dari halaman `/plugins` (versi terkunci).
2. Install di SketchUp (Extensions → Extension Manager → Install Extension).
3. Buka plugin — dialog aktivasi HtmlDialog (gelap/lime sebrand YFArch)
   menampilkan **Machine ID** besar + tombol Salin.
4. Klik **Beli Kode Aktivasi — Rp69.000 (promo 20 orang pertama)** di dialog: browser membuka
   `/plugins?machine=YF-XXXX-XXXX&product=yf-eztexture#checkout`, Machine ID
   terisi otomatis, produk masuk keranjang, checkout disorot. Pembeli
   tinggal isi nama/email, bayar QRIS Rp69.000 (promo 20 pembeli pertama,
   coret Rp150.000 hemat 54%; sesudah kuota habis Rp99.000).
5. Kode aktivasi muncul di halaman setelah lunas; pembeli menempelkannya
   di jendela aktivasi plugin — aktif permanen di PC itu.

## Yang wajib dibangun di dalam plugin EZTexture

- **Machine ID**: format `YF-XXXX-XXXX`, diturunkan stabil dari
  hostname + username + platform PC (hash, ambil 8 karakter alfanumerik
  kapital). Harus sama setiap plugin dibuka di PC yang sama, dan berbeda
  antar-PC. Server memvalidasi format `^YF-[A-Z0-9]{4}-[A-Z0-9]{4}$`
  (lihat `validMachineId` di `api/_lib.js`).
- **Dialog aktivasi** HtmlDialog berisi tombol beli yang membuka Store
  dengan Machine ID terbawa di URL (fallback `UI.inputbox` bila HtmlDialog
  gagal), plus:
  - Machine ID PC ini (tampil, bisa disalin pembeli),
  - kolom **Nama**,
  - kolom **Email**,
  - kolom **Kode Aktivasi**,
  - petunjuk singkat: beli kode di yfarchstudio.web.id/plugins.
- **Validasi kode**: kode valid adalah 16 hex pertama (kapital) dari

  ```
  HMAC-SHA256(secret, "<MACHINEID ternormalisasi>|yf-eztexture")
  ```

  diformat `XXXX-XXXX-XXXX-XXXX`. Normalisasi Machine ID = huruf kapital,
  buang semua karakter selain A–Z dan 0–9 (jadi `YF-AB12-CD34` →
  `YFAB12CD34`). Implementasi acuan: fungsi `licenseKey` di
  `api/_lib.js` — plugin WAJIB menghasilkan kode yang sama persis untuk
  Machine ID yang sama.
- **Secret**: nilai yang sama dengan env `LICENSE_SECRET` di server
  (sumbernya `LICENSE-SECRET.txt` di folder yf-builder, di luar repo ini).
  Di dalam plugin secret dipecah/diobfuscate ringan seperti YF Builder
  v2.1.0. Nilai secret TIDAK ditulis di dokumen ini dan tidak boleh
  masuk repo.
- **Setelah aktif**: plugin menyimpan nama + email + kode (mis.
  `Sketchup.write_default`), membuka semua tool, dan menampilkan
  **"Terdaftar untuk: <Nama> (<email>)"** di menu Tentang/dialog plugin —
  penghalang berbagi: file yang disebar membawa nama pemiliknya.
- **Belum aktif**: semua tool menampilkan dialog aktivasi; menu Tentang
  tetap bisa dibuka (menampilkan Machine ID + status belum aktif).

## Catatan jujur

Kode plugin SketchUp bisa dibaca orang yang paham pemrograman, jadi
sistem ini penghalang berbagi kasual (satu beli dipakai rame-rame),
bukan anti-bobol mutlak. Itu standar plugin SketchUp pada umumnya;
harga Rp99.000 membuat beli resmi lebih mudah daripada mencari bajakan.

## Sisa langkah sebelum tayang

1. File `YF-EZTexture.rbz` dari user dipasang ke `downloads/` —
   **halaman `/plugins` tidak boleh deploy sebelum file ini ada**
   (tombol unduh sudah menaut ke sana).
2. Aktivasi di dalam plugin dibangun sesuai spesifikasi di atas, lalu
   diuji live di SketchUp PC user (Machine ID tampil, kode dari
   generator/server diterima, kode PC lain ditolak).
3. Login Vercel pulih → deploy + env (`SAKUPAY_API_KEY` live,
   `SAKUPAY_WEBHOOK_SECRET`, `LICENSE_SECRET`, `BLOB_READ_WRITE_TOKEN`)
   + registrasi webhook Sakupay (lihat `docs/SAKUPAY-API.md`).

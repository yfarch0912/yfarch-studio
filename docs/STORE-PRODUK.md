# Store — Cara Menambah Produk

Marketplace di `plugins.html` (URL `/plugins`, menu "Store"). Kategori:
Plugins, Landing Page, Aset 3D, Tekstur, Blok CAD (DWG), Template RAB.
Kategori tanpa produk tampil "Produk segera hadir" — jangan mengarang
produk/harga; produk hanya masuk setelah user mengirim file + harga.

## Yang user kirim per produk

1. **File produk** (mis. `.rbz`, `.zip`, `.dwg`, `.xlsx`, template landing page).
2. **Nama produk + kategori** (salah satu dari 6 kategori di atas).
3. **Harga jual** dan harga coret bila ada diskon.
4. **Deskripsi singkat** fitur/isi produk.
5. **Tipe pengiriman:**
   - `license` — plugin dengan kode aktivasi terikat Machine ID 1 PC.
     File diunduh gratis dalam keadaan terkunci; pembeli membayar kode
     aktivasi. Spesifikasi aktivasi: `docs/LISENSI-EZTEXTURE.md`
     (derivasi `HMAC(secret, machine_id + "|<id-produk>")`).
   - `download` — file digital (aset 3D, tekstur, blok CAD, template RAB,
     landing page). Tautan unduh muncul setelah pembayaran lunas.

## Langkah memasang (agen)

1. Taruh file di `downloads/<nama-file>` (nama baru bila mengganti file
   lama — `/assets/*` dan unduhan ter-cache; jangan menimpa nama yang sama).
2. Tambahkan entri ke katalog server `PRODUCTS` di `api/_lib.js`:
   `id` (kebab-case unik), `name`, `category`, `type`, `price_idr`,
   `price_was_idr` (opsional), `download_file`.
3. Tambahkan entri cermin yang sama ke `PRODUCTS` di `plugins.html`
   (tampilan katalog; harga final selalu dihitung server).
4. Jalankan `node tools/test-checkout.js` dan `node tools/test-store-page.js`.
5. Commit per berkas + push. Deploy hanya dengan persetujuan user.

## Catatan perilaku

- Harga dari klien selalu diabaikan server; total = jumlah harga katalog.
- Machine ID wajib hanya bila keranjang berisi produk `license`.
- Produk `license` yang file-nya belum ada di `downloads/` otomatis
  tampil "segera hadir" (unduhan + keranjang nonaktif) dan aktif sendiri
  begitu file terpasang.
- Keranjang pembeli tersimpan di localStorage browser mereka.
- Setelah lunas: kode lisensi per produk `license` + tautan unduh per
  produk `download` tampil di halaman checkout.

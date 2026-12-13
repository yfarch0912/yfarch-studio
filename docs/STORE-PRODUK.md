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

## Voucher / kupon

Kotak input voucher ada di bagian checkout halaman Store. Pembeli
memasukkan kode, menekan **Pakai**, dan melihat subtotal, potongan, dan
total akhir terpisah; voucher bisa dibatalkan/diganti sebelum bayar.

**Belum ada kode voucher aktif.** Kode hanya dibuat setelah user
menentukan: kode, tipe potongan (persen atau nominal Rp), nilai,
minimal belanja (opsional), dan tanggal kedaluwarsa (opsional) — user
cukup menyebutkan itu, agen yang memasang.

Cara memasang (agen): tambahkan entri ke `VOUCHERS` di `api/_lib.js`:

```js
'KODEKAMU': {
  code: 'KODEKAMU', type: 'percent', value: 10, // persen 1–100
  min_spend_idr: 0, expires_at: null, active: true,
},
// atau nominal: { type: 'nominal', value: 50000, min_spend_idr: 200000,
//                 expires_at: '2026-12-31', active: true }
```

Lalu jalankan kedua uji, commit, push, deploy dengan persetujuan user.
Menonaktifkan kode: ubah `active: false` (atau hapus entrinya).

Perilaku server:

- `POST /api/voucher` memvalidasi kode terhadap subtotal katalog untuk
  pratinjau potongan; `api/checkout.js` memvalidasi ulang sebelum
  membuat tagihan — potongan kiriman klien tidak pernah dipercaya.
- Kode salah/nonaktif/kedaluwarsa/di bawah minimal belanja ditolak
  dengan pesan jelas; total tidak berubah dan tagihan tidak dibuat.
- Potongan tidak melebihi subtotal (total lantai Rp0). Total akhir
  Rp0 ditolak checkout QRIS dengan pesan (alur lisensi/unduhan
  bergantung pembayaran lunas) — pembeli diarahkan ke WhatsApp.
- Order menyimpan `subtotal`, `voucher_code`, `voucher_discount`, dan
  `amount` (total akhir = nominal tagihan Sakupay sebelum kode unik).

## Catatan perilaku

- Harga dari klien selalu diabaikan server; total = jumlah harga katalog.
- Machine ID wajib hanya bila keranjang berisi produk `license`.
- Produk `license` yang file-nya belum ada di `downloads/` otomatis
  tampil "segera hadir" (unduhan + keranjang nonaktif) dan aktif sendiri
  begitu file terpasang.
- Keranjang pembeli tersimpan di localStorage browser mereka.
- Setelah lunas: kode lisensi per produk `license` + tautan unduh per
  produk `download` tampil di halaman checkout.

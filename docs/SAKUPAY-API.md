# Sakupay API — catatan integrasi (riset 12 Des 2026)

Sumber: README SDK resmi npm `sakupay` v0.3.0 (npm.io/package/sakupay) +
halaman sakupay.site. Skema di bawah sesuai dokumentasi resmi, bukan karangan.

## Buat pembayaran
- `POST https://sakupay.site/api/v1/payments`
- Header: `Authorization: Bearer <SAKUPAY_API_KEY>`, `Idempotency-Key: <unik per order>`,
  `Content-Type: application/json`
- Body: `{ "amount": 10000, "reference": "INV-001", "fee_bearer": "MERCHANT" }`
  (amount integer rupiah; fee_bearer MERCHANT default / BUYER)
- Respons 201: `{ id, amount, payable_amount, unique_code, fee_amount, fee_bearer,
  status: "pending", mode: "LIVE"|"TEST", reference, invoice_code,
  payment_url, qr_string, expires_at, created_at, paid_at }`
  - `payable_amount` = total dibayar pembeli (nominal + kode unik [+ fee bila BUYER])
  - `qr_string` hanya ada selama pending; `payment_url` = hosted checkout
  - 201 = tagihan dibuat, BUKAN lunas. Lunas hanya bila status "paid" / webhook.
- Cek status: `GET /api/v1/payments/{id}` (status huruf kecil: pending|paid|expired|failed)
- API key: `sk_test_...` (sandbox, QR mock tidak bisa discan) / `sk_live_...`.
  Buat di dashboard Sakupay menu API. Hanya di server/env, tidak pernah di browser/repo.
- Uji sandbox: buka payment_url, panel "Mode sandbox" -> tombol "Saya sudah bayar"
  -> status paid + webhook payment.paid mode TEST terkirim.

## Webhook
- Daftar URL: `POST /api/v1/webhook` body `{url}` -> mengembalikan `secret`
  (hanya sekali; GET /api/v1/webhook tidak pernah mengembalikan secret lagi;
  panggil set lagi untuk rotate). Simpan sebagai env SAKUPAY_WEBHOOK_SECRET.
- Event lunas: `event.event === "payment.paid"`, kunci idempotensi `event.paymentId`.
- Header: `x-sakupay-signature`, `x-sakupay-timestamp`, `x-sakupay-idempotency-key`.
- Signature = hex HMAC-SHA256(secret, "{x-sakupay-timestamp}.{rawBody}"),
  dibandingkan timing-safe. Timestamp > 5 menit ditolak (anti-replay).
- WAJIB raw body persis seperti diterima; JSON parse + stringify ulang merusak signature.
- Sakupay mengulang pengiriman sampai endpoint menjawab 200 -> handler WAJIB
  idempoten per paymentId.
- CATATAN RISIKO: README tidak merinci field payload event selain `event` dan
  `paymentId` (reference/amount tidak didokumentasikan eksplisit). Handler kita
  defensif: cari order dari reference bila ada, else cocokkan paymentId, dan
  konfirmasi ulang via GET /api/v1/payments/{id} sebelum menerbitkan lisensi.

## Biaya & pencairan (dari sakupay.site)
- Fee 0,7% per transaksi lunas (min Rp100), tanpa biaya bulanan.
- Saldo ditahan di Sakupay; cutoff 21:00 WIB, cair 07:00 WIB; tarik ke
  DANA/GoPay/OVO/ShopeePay/LinkAja/bank. Tarik sesering mungkin, jangan endapkan.

## Environment variable yang dibutuhkan (Vercel)
- SAKUPAY_API_KEY        (sk_test_... untuk uji, sk_live_... untuk produksi)
- SAKUPAY_WEBHOOK_SECRET (dari POST /api/v1/webhook saat mendaftarkan URL)
- LICENSE_SECRET         (secret lisensi plugin; derivasi kode =
                          HMAC-SHA256(secret, "<MACHINEID ternormalisasi>|yf-eztexture"),
                          16 hex pertama diformat XXXX-XXXX-XXXX-XXXX —
                          aktivasi di dalam plugin EZTexture WAJIB memakai
                          string produk yang sama)
- BLOB_READ_WRITE_TOKEN  (penyimpanan order di Vercel Blob; tanpa ini order
                          disimpan ke file lokal /tmp yang ephemeral - hanya untuk uji)

## Setup sekali jalan setelah deploy
1. Set env di atas di Vercel.
2. Daftarkan webhook: POST https://sakupay.site/api/v1/webhook
   { "url": "https://yfarchstudio.web.id/api/webhook-sakupay" } dengan Bearer API key,
   simpan secret yang kembali ke env SAKUPAY_WEBHOOK_SECRET, redeploy.
3. Uji sandbox end-to-end (sk_test_): checkout -> payment_url -> "Saya sudah bayar"
   -> webhook -> kode lisensi muncul di halaman plugins.
4. Ganti ke sk_live_. Harga final dari katalog di api/_lib.js
   (YF EZTexture promo Rp69.000 khusus 20 pembeli pertama terbayar,
   coret Rp150.000 hemat 54%; sesudah kuota habis otomatis Rp99.000 —
   keputusan user 18 Des 2026, menggantikan harga uji Rp1.000). Pengaman di kode:
   checkout mode live menolak membuat tagihan (503) bila LICENSE_SECRET
   atau BLOB_READ_WRITE_TOKEN belum terpasang.

## Model penjualan EZTexture (12 Des 2026)
Unduh dulu terkunci + Machine ID: pembeli mengunduh
`downloads/YF-EZTexture.rbz` gratis (tool terkunci), plugin menampilkan
Machine ID, pembeli checkout QRIS Rp69.000 (promo 20 pertama; reguler Rp99.000), kode aktivasi muncul setelah
lunas. Spesifikasi aktivasi plugin: `docs/LISENSI-EZTEXTURE.md`.
PERHATIAN: file `downloads/YF-EZTexture.rbz` BELUM ADA (menyusul dari
user) — halaman /plugins tidak boleh deploy sebelum file terpasang.

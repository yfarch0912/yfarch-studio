// GET  /api/order?id=YFE-... — status order untuk polling halaman plugins.
// POST /api/order { action:'cancel', id, email } — batalkan tagihan QRIS
//   yang belum lunas (keputusan user 21 Des 2026). Sakupay tidak punya
//   endpoint batal di docs, jadi pembatalan ditandai di server order:
//   status 'cancelled' tidak dipakai ulang checkout (tagihan baru boleh
//   dibuat), polling berhenti. Sebelum membatalkan, status dicek langsung
//   ke Sakupay — bila ternyata sudah lunas, order diterbitkan seperti
//   biasa dan TIDAK dibatalkan. Bila QR lama telanjur dibayar sesudah
//   batal, webhook/rekonsiliasi tetap menerbitkan lisensinya.
// Model jual: plugin diunduh dulu (terkunci, gratis), bayar untuk kode
// aktivasi terikat Machine ID. Bila lunas: sertakan kode lisensi.
const lib = require('./_lib');

async function reconcile(order) {
  if ((order.status === 'pending' || order.status === 'cancelled')
    && order.payment_id && process.env.SAKUPAY_API_KEY) {
    try {
      const payment = await lib.getPayment(order.payment_id);
      if (payment.status === 'paid') return lib.finalizePaid(order);
      if (order.status === 'pending'
        && (payment.status === 'expired' || payment.status === 'failed')) {
        order.status = payment.status;
        await lib.saveOrder(order);
      }
    } catch (err) {
      console.error('order reconcile error:', err.message);
    }
  }
  return order;
}

function orderOut(order) {
  const out = {
    order_id: order.id,
    status: order.status,
    subtotal: order.subtotal != null ? order.subtotal : order.amount,
    voucher_code: order.voucher_code || null,
    voucher_discount: order.voucher_discount || 0,
    amount: order.amount,
    payable_amount: order.payable_amount,
    payment_url: order.payment_url,
    // qr_string disertakan agar halaman bisa menggambar QR yang SAMA
    // sesudah muat ulang (pemulihan order), tanpa tagihan baru.
    qr_string: order.qr_string || null,
    expires_at: order.expires_at,
  };
  if (order.status === 'paid') {
    // Keranjang: lisensi per produk lisensi + tautan unduh per produk unduhan.
    out.licenses = order.licenses || (order.license_key
      ? [{ product: order.product, product_name: order.product_name, license_key: order.license_key }]
      : []);
    out.downloads = order.downloads || [];
    out.items = lib.orderItems(order);
    // Kompatibilitas halaman/order lama.
    out.license_key = order.license_key;
    out.machine_id = order.machine_id;
    out.product = order.product;
    out.product_name = order.product_name;
    out.delivery_note = 'Tempel kode ini di jendela aktivasi plugin.';
    // Kwitansi otomatis: tautan bertoken + unduhan PDF (tanpa kode aktivasi).
    out.receipt = lib.receiptLinks(order);
  }
  return out;
}

module.exports = async (req, res) => {
  if (res.setHeader) res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'POST') {
    const body = await lib.readJsonBody(req);
    if (!body || body.action !== 'cancel') {
      return res.status(400).json({ error: 'Aksi tidak dikenal' });
    }
    const id = String(body.id || body.order_id || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    if (!id) return res.status(400).json({ error: 'Parameter id wajib' });
    let order = await lib.getOrder(id);
    // Email pembelian wajib cocok: Order ID saja tidak cukup untuk
    // membatalkan tagihan orang lain. Pesan generik untuk semua kegagalan.
    if (!order || !email || String(order.email || '').trim().toLowerCase() !== email) {
      return res.status(403).json({ error: 'Pembayaran tidak bisa dibatalkan. Periksa kembali email pembelianmu.' });
    }
    // Cek langsung ke Sakupay dulu: pembayaran yang baru masuk tidak
    // boleh ikut terbatalkan.
    order = await reconcile(order);
    if (order.status === 'paid') return res.status(200).json(orderOut(order));
    if (order.status === 'pending') {
      order.status = 'cancelled';
      order.cancelled_at = new Date().toISOString();
      await lib.saveOrder(order);
    }
    // cancelled/expired/failed: idempoten, kembalikan status apa adanya.
    return res.status(200).json(orderOut(order));
  }

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method tidak diizinkan' });
  const id = (req.query && req.query.id) || new URL(req.url, 'http://localhost').searchParams.get('id');
  if (!id) return res.status(400).json({ error: 'Parameter id wajib' });

  let order = await lib.getOrder(id);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan' });

  // Rekonsiliasi fallback: webhook bisa telat/gagal, cek langsung ke Sakupay.
  order = await reconcile(order);

  return res.status(200).json(orderOut(order));
};

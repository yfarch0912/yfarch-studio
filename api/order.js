// GET /api/order?id=YFE-... — status order untuk polling halaman plugins.
// Model jual: plugin diunduh dulu (terkunci, gratis), bayar untuk kode
// aktivasi terikat Machine ID. Bila lunas: sertakan kode lisensi.
const lib = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method tidak diizinkan' });
  const id = (req.query && req.query.id) || new URL(req.url, 'http://localhost').searchParams.get('id');
  if (!id) return res.status(400).json({ error: 'Parameter id wajib' });

  if (res.setHeader) res.setHeader('Cache-Control', 'no-store');
  let order = await lib.getOrder(id);
  if (!order) return res.status(404).json({ error: 'Order tidak ditemukan' });

  // Rekonsiliasi fallback: webhook bisa telat/gagal, cek langsung ke Sakupay.
  if (order.status === 'pending' && order.payment_id && process.env.SAKUPAY_API_KEY) {
    try {
      const payment = await lib.getPayment(order.payment_id);
      if (payment.status === 'paid') order = await lib.finalizePaid(order);
      else if (payment.status === 'expired' || payment.status === 'failed') {
        order.status = payment.status;
        await lib.saveOrder(order);
      }
    } catch (err) {
      console.error('order reconcile error:', err.message);
    }
  }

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
  return res.status(200).json(out);
};

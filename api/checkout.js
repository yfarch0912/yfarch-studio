// POST /api/checkout  { name, email, machine_id }
// Buat order + tagihan QRIS Sakupay, kembalikan data untuk ditampilkan.
const lib = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak diizinkan' });
  try {
    const { name, email, machine_id } = await lib.readJsonBody(req);
    const machineId = String(machine_id || '').toUpperCase().trim();
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nama wajib diisi' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''))) {
      return res.status(400).json({ error: 'Email tidak valid' });
    }
    if (!lib.validMachineId(machineId)) {
      return res.status(400).json({
        error: 'Machine ID tidak valid. Formatnya YF-XXXX-XXXX, lihat di jendela aktivasi plugin YF EZTexture.',
      });
    }

    const configError = lib.checkoutConfigError();
    if (configError) {
      console.error('checkout config:', configError);
      return res.status(503).json({ error: 'Pembayaran QRIS belum aktif. Silakan beli via WhatsApp.' });
    }

    const order = {
      id: lib.newOrderId(),
      product: lib.PRODUCT.id,
      product_name: lib.PRODUCT.name,
      name: String(name).trim(),
      email: String(email).trim(),
      machine_id: machineId,
      amount: lib.PRODUCT.price_idr,
      status: 'pending',
      created_at: new Date().toISOString(),
    };

    const payment = await lib.createPayment(order);
    order.payment_id = payment.id;
    order.payment_url = payment.payment_url;
    order.payable_amount = payment.payable_amount;
    order.expires_at = payment.expires_at;
    await lib.saveOrder(order);

    return res.status(201).json({
      order_id: order.id,
      payment_url: payment.payment_url,
      qr_string: payment.qr_string || null,
      payable_amount: payment.payable_amount,
      expires_at: payment.expires_at,
    });
  } catch (err) {
    if (err.code === 'NO_API_KEY') {
      return res.status(503).json({ error: 'Pembayaran QRIS belum aktif. Silakan beli via WhatsApp.' });
    }
    console.error('checkout error:', err.message);
    return res.status(502).json({ error: 'Gagal membuat tagihan QRIS. Coba lagi, atau beli via WhatsApp.' });
  }
};

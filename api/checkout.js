// GET  /api/checkout  -> harga EZTexture yang sedang berlaku (promo
//   Rp69.000 selama kuota 20 pembeli pertama terbayar belum habis,
//   sesudah itu reguler Rp99.000) untuk tampilan Store/detail.
// POST /api/checkout  { name, email, machine_id?, items: [{ id }], voucher_code? }
// Checkout keranjang marketplace Store: harga SELALU dari katalog server
// (api/_lib.js), harga kiriman klien diabaikan. Machine ID wajib hanya
// bila keranjang berisi produk tipe lisensi. Tanpa items = kompatibilitas
// lama: satu YF EZTexture. Voucher divalidasi ulang di server; nominal
// tagihan Sakupay = subtotal katalog − potongan voucher.
const lib = require('./_lib');

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    if (res.setHeader) res.setHeader('Cache-Control', 'no-store');
    try {
      const pricing = await lib.ezTexturePricing();
      return res.status(200).json({
        product: pricing.product,
        price_idr: pricing.price_idr,
        price_was_idr: pricing.price_was_idr,
        promo_active: pricing.promo_active,
        promo_quota: pricing.promo_quota,
      });
    } catch (err) {
      console.error('pricing error:', err.message);
      return res.status(503).json({ error: 'Harga sedang tidak bisa diverifikasi. Coba lagi sebentar.' });
    }
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak diizinkan' });
  try {
    const { name, email, machine_id, items, voucher_code } = await lib.readJsonBody(req);
    const machineId = String(machine_id || '').toUpperCase().trim();
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'Nama wajib diisi' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ''))) {
      return res.status(400).json({ error: 'Email tidak valid' });
    }

    const itemsInput = Array.isArray(items) && items.length ? items : [{ id: lib.PRODUCT.id }];
    // Harga EZTexture yang berlaku ditentukan server dari kuota promo
    // terbayar di Blob. Bila kuota tidak bisa diverifikasi, tolak
    // membuat tagihan (jangan menebak harga promo/reguler).
    let pricing = null;
    let catalog;
    if (itemsInput.some((entry) => String((entry && entry.id) || entry || '').trim() === lib.PRODUCT.id)) {
      try {
        pricing = await lib.ezTexturePricing();
      } catch (err) {
        console.error('pricing error:', err.message);
        return res.status(503).json({
          error: 'Harga promo sedang tidak bisa diverifikasi. Coba lagi sebentar, atau beli via WhatsApp.',
        });
      }
      catalog = lib.catalogWithEzTexturePrice(pricing.price_idr);
    }
    const resolved = lib.resolveItems(itemsInput, catalog);
    if (resolved.error) return res.status(400).json({ error: resolved.error });
    if (resolved.needsMachineId && !lib.validMachineId(machineId)) {
      return res.status(400).json({
        error: 'Machine ID tidak valid. Formatnya YF-XXXX-XXXX, lihat di jendela aktivasi plugin.',
      });
    }
    if (machineId && !lib.validMachineId(machineId)) {
      return res.status(400).json({ error: 'Machine ID tidak valid. Formatnya YF-XXXX-XXXX.' });
    }

    // Voucher: validasi ulang di server terhadap subtotal katalog.
    // Kode salah/kedaluwarsa/di bawah minimal -> tolak, jangan diam-diam
    // menagih harga penuh.
    const voucher = lib.resolveVoucher(voucher_code, resolved.total);
    if (voucher.error) return res.status(400).json({ error: voucher.error });
    if (voucher.total <= 0) {
      // Alur lisensi/unduhan bergantung pembayaran lunas, jadi total Rp0
      // tidak diterbitkan gratis: tolak checkout QRIS nominal Rp0.
      return res.status(400).json({
        error: 'Total setelah voucher Rp0 — checkout QRIS tidak bisa nominal Rp0. '
          + 'Batalkan voucher atau hubungi kami via WhatsApp.',
      });
    }

    const configError = lib.checkoutConfigError();
    if (configError) {
      console.error('checkout config:', configError);
      return res.status(503).json({ error: 'Pembayaran QRIS belum aktif. Silakan beli via WhatsApp.' });
    }

    // Satu tagihan aktif per keranjang/Machine ID — cegah bayar ganda.
    const reusable = await lib.findReusableOrder(
      machineId || null, email, resolved.items.map((i) => i.id), voucher.total,
    ).catch(() => null);
    if (reusable) {
      const o = reusable.order;
      return res.status(200).json({
        order_id: o.id,
        items: lib.orderItems(o),
        subtotal: o.subtotal != null ? o.subtotal : o.amount,
        voucher_code: o.voucher_code || null,
        voucher_discount: o.voucher_discount || 0,
        amount: o.amount,
        promo_active: lib.orderItems(o).some((i) => i.id === lib.PRODUCT.id
          && Number(i.price_idr) === lib.EZTEXTURE_PROMO_PRICE_IDR),
        payment_url: o.payment_url,
        qr_string: o.qr_string || null,
        payable_amount: o.payable_amount,
        expires_at: o.expires_at,
        reused: true,
        already_paid: reusable.kind === 'paid',
        warning: reusable.kind === 'paid'
          ? 'Pembelian ini sudah lunas sebelumnya — kode aktivasi yang sama ditampilkan, jangan bayar lagi.'
          : 'Kamu masih punya tagihan aktif untuk pembelian ini. Pakai tagihan ini saja, jangan bayar dua kali.',
      });
    }

    const order = {
      id: lib.newOrderId(),
      items: resolved.items,
      // Field tunggal dipertahankan untuk kompatibilitas order lama.
      product: resolved.items[0].id,
      product_name: resolved.items[0].name,
      name: String(name).trim(),
      email: String(email).trim(),
      machine_id: machineId || null,
      subtotal: resolved.total,
      promo_active: !!(pricing && pricing.promo_active),
      voucher_code: voucher.voucher ? voucher.voucher.code : null,
      voucher_discount: voucher.discount,
      amount: voucher.total,
      status: 'pending',
      created_at: new Date().toISOString(),
    };

    const payment = await lib.createPayment(order);
    order.payment_id = payment.id;
    order.payment_url = payment.payment_url;
    order.payable_amount = payment.payable_amount;
    order.expires_at = payment.expires_at;
    order.qr_string = payment.qr_string || null;
    await lib.saveOrder(order);

    return res.status(201).json({
      order_id: order.id,
      items: order.items,
      subtotal: order.subtotal,
      voucher_code: order.voucher_code,
      voucher_discount: order.voucher_discount,
      amount: order.amount,
      promo_active: order.promo_active,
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

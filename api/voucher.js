// POST /api/voucher  { code, items: [{ id }] }
// Validasi ringan voucher untuk tampilan keranjang/checkout: subtotal
// dihitung dari katalog server (bukan kiriman klien), potongan dari
// daftar voucher server. Checkout tetap memvalidasi ulang voucher yang
// sama sebelum membuat tagihan — endpoint ini hanya pratinjau.
const lib = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method tidak diizinkan' });
  try {
    const { code, items } = await lib.readJsonBody(req);
    if (!lib.normalizeVoucherCode(code)) {
      return res.status(400).json({ valid: false, error: 'Masukkan kode voucher dulu.' });
    }
    const itemsInput = Array.isArray(items) && items.length ? items : [{ id: lib.PRODUCT.id }];
    let catalog;
    if (itemsInput.some((entry) => String((entry && entry.id) || entry || '').trim() === lib.PRODUCT.id)) {
      // Subtotal pratinjau memakai harga berlaku (promo/reguler) yang sama
      // dengan checkout; kuota tak terverifikasi -> tolak pratinjau.
      try {
        const pricing = await lib.ezTexturePricing();
        catalog = lib.catalogWithEzTexturePrice(pricing.price_idr);
      } catch (err) {
        console.error('voucher pricing error:', err.message);
        return res.status(503).json({ valid: false, error: 'Harga sedang tidak bisa diverifikasi. Coba lagi.' });
      }
    }
    const resolved = lib.resolveItems(itemsInput, catalog);
    if (resolved.error) return res.status(400).json({ valid: false, error: resolved.error });

    const result = lib.resolveVoucher(code, resolved.total);
    if (result.error) return res.status(400).json({ valid: false, error: result.error });

    return res.status(200).json({
      valid: true,
      code: result.voucher.code,
      type: result.voucher.type,
      value: result.voucher.value,
      min_spend_idr: result.voucher.min_spend_idr,
      subtotal: resolved.total,
      discount: result.discount,
      total: result.total,
    });
  } catch (err) {
    console.error('voucher error:', err.message);
    return res.status(500).json({ valid: false, error: 'Gagal memeriksa voucher. Coba lagi.' });
  }
};

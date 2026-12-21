// Uji lokal checkout YF EZTexture (tanpa jaringan, fetch di-mock).
// Jalankan: node tools/test-checkout.js
process.env.LICENSE_SECRET = 'test-secret';
process.env.SAKUPAY_API_KEY = 'sk_test_dummy';
process.env.SAKUPAY_WEBHOOK_SECRET = 'whsec_test';
process.env.ORDERS_FILE = '/tmp/yf-test-orders.json';
delete process.env.BLOB_READ_WRITE_TOKEN;
require('fs').writeFileSync(process.env.ORDERS_FILE, '{}');

const crypto = require('crypto');
const assert = require('assert');
const lib = require('../api/_lib');
const checkout = require('../api/checkout');
const voucherHandler = require('../api/voucher');
const webhook = require('../api/webhook-sakupay');
const orderHandler = require('../api/order');
const recoverHandler = require('../api/recover-license');
const adminHandler = require('../api/admin-orders');
const receiptHandler = require('../api/receipt');

let passed = 0;
function ok(name, cond) {
  assert(cond, name);
  passed += 1;
  console.log('PASS', name);
}

function mockRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    end() { return this; },
  };
}

// --- lisensi: vektor dihitung independen dengan Python hmac ---
// vektor: HMAC-SHA256('test-secret', 'YFABCD1234|yf-eztexture') via Python
ok('license vector cocok Python', lib.licenseKey('YF-ABCD-1234', 'test-secret') === '3982-A423-C4D0-60DA');
ok('license normalisasi format', lib.licenseKey('yf abcd 1234', 'test-secret') === '3982-A423-C4D0-60DA');
ok('license beda machine beda kode', lib.licenseKey('YF-ABCD-1235', 'test-secret') !== '3982-A423-C4D0-60DA');
ok('katalog EZTexture promo Rp69.000/20 pertama (reguler 99rb coret 150rb)',
  lib.PRODUCT.id === 'yf-eztexture' && lib.PRODUCT.price_idr === 69000
  && lib.PRODUCT.regular_price_idr === 99000 && lib.PRODUCT.promo_quota === 20
  && lib.PRODUCT.price_was_idr === 150000);
// kuota promo: order uji lama Rp1.000 tidak terhitung, 20 terbayar promo -> reguler
const promoOrder = (price, status) => ({
  status: status || 'paid',
  items: [{ id: 'yf-eztexture', type: 'license', price_idr: price }],
});
ok('kuota: order uji Rp1.000 + pending promo tidak terhitung',
  lib.countPromoPaidOrders([promoOrder(1000), promoOrder(69000, 'pending')]) === 0);
ok('kuota: 19 terbayar promo masih promo Rp69.000',
  lib.pricingFromOrders(Array.from({ length: 19 }, () => promoOrder(69000))).price_idr === 69000);
const pricingHabis = lib.pricingFromOrders(
  [...Array.from({ length: 20 }, () => promoOrder(69000)), promoOrder(1000)]);
ok('kuota: 20 terbayar promo -> harga reguler Rp99.000 otomatis',
  pricingHabis.price_idr === 99000 && pricingHabis.promo_active === false
  && pricingHabis.promo_paid_count === 20);
ok('validMachineId', lib.validMachineId('YF-ABCD-1234') && !lib.validMachineId('ABCD-1234'));
ok('kategori marketplace 6', lib.CATEGORIES.length === 6
  && lib.CATEGORIES.map((c) => c.name).join('|') === 'Plugins|Landing Page|Aset 3D|Tekstur|Blok CAD (DWG)|Template RAB');
ok('EZTexture kategori plugins tipe license',
  lib.PRODUCT.category === 'plugins' && lib.PRODUCT.type === 'license');
ok('lisensi derivasi per produk beda',
  lib.licenseKey('YF-ABCD-1234', 'test-secret', 'produk-lain') !== '3982-A423-C4D0-60DA');
ok('katalog EZTheme Rp25.000 coret Rp60.000 hemat 58% kategori plugins lisensi',
  lib.PRODUCTS['yf-eztheme'].price_idr === 25000
  && lib.PRODUCTS['yf-eztheme'].price_was_idr === 60000
  && Math.round((1 - 25000 / 60000) * 100) === 58
  && lib.PRODUCTS['yf-eztheme'].category === 'plugins'
  && lib.PRODUCTS['yf-eztheme'].type === 'license'
  && lib.PRODUCTS['yf-eztheme'].download_file === 'downloads/YF-EZTheme.rbz');
ok('kode EZTexture tidak membuka EZTheme dan sebaliknya',
  lib.licenseKey('YF-ABCD-1234', 'test-secret', 'yf-eztheme') !== '3982-A423-C4D0-60DA');
const bothPlugins = lib.resolveItems([{ id: 'yf-eztheme' }, { id: 'yf-eztexture' }]);
ok('keranjang EZTheme+EZTexture total Rp94.000 butuh Machine ID',
  bothPlugins.total === 94000 && bothPlugins.items.length === 2 && bothPlugins.needsMachineId === true);
const themeOnly = lib.resolveItems([{ id: 'yf-eztheme', price_idr: 1 }]);
ok('keranjang EZTheme saja Rp25.000 harga server',
  themeOnly.total === 25000 && themeOnly.items[0].price_idr === 25000);

// --- keranjang: katalog campuran untuk uji multi-item ---
// (katalog nyata saat ini hanya EZTexture; produk unduhan di bawah hanya
// fixture uji, bukan produk jualan)
const fixtureCatalog = {
  'yf-eztexture': lib.PRODUCT,
  'fixture-unduhan': {
    id: 'fixture-unduhan', name: 'Fixture Unduhan', category: 'tekstur',
    type: 'download', price_idr: 25000, download_file: 'downloads/fixture.zip',
  },
};
const mixed = lib.resolveItems(
  [{ id: 'yf-eztexture', price_idr: 1 }, { id: 'fixture-unduhan' }, { id: 'yf-eztexture' }],
  fixtureCatalog,
);
ok('keranjang multi-item total dari katalog server (harga klien diabaikan, duplikat digabung)',
  mixed.total === 94000 && mixed.items.length === 2 && mixed.needsMachineId === true);
const downloadOnly = lib.resolveItems([{ id: 'fixture-unduhan' }], fixtureCatalog);
ok('keranjang unduhan saja tidak butuh Machine ID',
  downloadOnly.total === 25000 && downloadOnly.needsMachineId === false);
ok('item tak dikenal ditolak', !!lib.resolveItems([{ id: 'tidak-ada' }], fixtureCatalog).error);
ok('keranjang kosong ditolak', !!lib.resolveItems([], fixtureCatalog).error);

// --- voucher: fixture uji saja, BUKAN kode aktif publik ---
ok('belum ada kode voucher aktif', Object.keys(lib.VOUCHERS).length === 0);
const fixtureVouchers = {
  'UJI10': { code: 'UJI10', type: 'percent', value: 10, min_spend_idr: 0, expires_at: null, active: true },
  'UJI50RB': { code: 'UJI50RB', type: 'nominal', value: 50000, min_spend_idr: 0, expires_at: null, active: true },
  'UJI1RB': { code: 'UJI1RB', type: 'nominal', value: 500, min_spend_idr: 0, expires_at: null, active: true },
  'UJIMIN': { code: 'UJIMIN', type: 'percent', value: 20, min_spend_idr: 100000, expires_at: null, active: true },
  'UJIKEDALUWARSA': { code: 'UJIKEDALUWARSA', type: 'percent', value: 10, min_spend_idr: 0, expires_at: '2020-01-01', active: true },
  'UJIMATI': { code: 'UJIMATI', type: 'percent', value: 10, min_spend_idr: 0, expires_at: null, active: false },
  'UJIPENUH': { code: 'UJIPENUH', type: 'nominal', value: 999999, min_spend_idr: 0, expires_at: null, active: true },
};
const vPersen = lib.resolveVoucher('uji10', 65000, fixtureVouchers);
ok('voucher persen 10% dari 65000 = potongan 6500, total 58500',
  vPersen.discount === 6500 && vPersen.total === 58500 && vPersen.voucher.code === 'UJI10');
const vNominal = lib.resolveVoucher('UJI50RB', 90000, fixtureVouchers);
ok('voucher nominal 50000 dari 90000 = total 40000',
  vNominal.discount === 50000 && vNominal.total === 40000);
ok('voucher tak dikenal ditolak', !!lib.resolveVoucher('NGARANG', 65000, fixtureVouchers).error);
ok('voucher nonaktif ditolak', !!lib.resolveVoucher('UJIMATI', 65000, fixtureVouchers).error);
ok('voucher kedaluwarsa ditolak', !!lib.resolveVoucher('UJIKEDALUWARSA', 65000, fixtureVouchers).error);
ok('voucher di bawah minimal belanja ditolak',
  !!lib.resolveVoucher('UJIMIN', 65000, fixtureVouchers).error);
ok('voucher memenuhi minimal belanja diterima',
  lib.resolveVoucher('UJIMIN', 100000, fixtureVouchers).total === 80000);
const vPenuh = lib.resolveVoucher('UJIPENUH', 65000, fixtureVouchers);
ok('potongan tidak melebihi subtotal, total lantai Rp0',
  vPenuh.discount === 65000 && vPenuh.total === 0);
const vTanpa = lib.resolveVoucher('', 65000, fixtureVouchers);
ok('tanpa voucher total seperti sebelumnya',
  vTanpa.voucher === null && vTanpa.discount === 0 && vTanpa.total === 65000);

// --- webhook signature sesuai skema docs ---
const rawBody = JSON.stringify({ event: 'payment.paid', paymentId: 'pay_123' });
const ts = String(Math.floor(Date.now() / 1000));
const sig = crypto.createHmac('sha256', 'whsec_test').update(`${ts}.${rawBody}`).digest('hex');
ok('webhook signature valid', lib.verifyWebhook('whsec_test', rawBody, sig, ts));
ok('webhook signature salah ditolak', !lib.verifyWebhook('whsec_test', rawBody, 'deadbeef', ts));
ok('webhook body diubah ditolak', !lib.verifyWebhook('whsec_test', rawBody + ' ', sig, ts));
const oldTs = String(Math.floor(Date.now() / 1000) - 3600);
const oldSig = crypto.createHmac('sha256', 'whsec_test').update(`${oldTs}.${rawBody}`).digest('hex');
ok('webhook replay lama ditolak', !lib.verifyWebhook('whsec_test', rawBody, oldSig, oldTs));

// --- mock Sakupay ---
let paymentStatus = 'pending';
global.fetch = async (url, opts = {}) => {
  if (String(url).endsWith('/api/v1/payments') && opts.method === 'POST') {
    const body = JSON.parse(opts.body);
    assert.strictEqual(opts.headers['idempotency-key'], body.reference);
    return {
      ok: true, status: 201,
      json: async () => ({
        data: {
          id: 'pay_123', status: 'pending', amount: body.amount,
          payable_amount: body.amount + 37, unique_code: 37,
          payment_url: 'https://sakupay.site/pay/pay_123',
          qr_string: '00020101021226MOCK',
          expires_at: new Date(Date.now() + 1800e3).toISOString(),
          reference: body.reference,
        },
      }),
    };
  }
  if (String(url).includes('/api/v1/payments/pay_123')) {
    return {
      ok: true, status: 200,
      json: async () => ({ data: { id: 'pay_123', status: paymentStatus, reference: lastOrderId } }),
    };
  }
  throw new Error('fetch tak terduga: ' + url);
};

let lastOrderId;
(async () => {
  // checkout sukses
  let res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234' } }, res);
  ok('checkout 201', res.statusCode === 201);
  ok('checkout ada qr + payable promo 69000+kode unik', res.body.qr_string
    && res.body.amount === 69000 && res.body.promo_active === true
    && res.body.payable_amount === 69000 + 37);
  lastOrderId = res.body.order_id;
  res = mockRes();
  await checkout({ method: 'GET' }, res);
  ok('GET harga berlaku: promo Rp69.000 aktif, kuota 20',
    res.statusCode === 200 && res.body.price_idr === 69000
    && res.body.price_was_idr === 150000 && res.body.promo_active === true
    && res.body.promo_quota === 20 && !('promo_paid_count' in res.body));

  // checkout validasi
  res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'bukan-email', machine_id: 'YF-ABCD-1234' } }, res);
  ok('checkout email invalid 400', res.statusCode === 400);
  res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'budi@example.com', machine_id: 'SALAH' } }, res);
  ok('checkout machine invalid 400', res.statusCode === 400);

  // checkout keranjang: harga klien diabaikan, total dari katalog
  res = mockRes();
  await checkout({ method: 'POST', body: {
    name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
    items: [{ id: 'yf-eztexture', price_idr: 1 }],
  } }, res);
  ok('checkout keranjang harga klien diabaikan + tagihan aktif dipakai ulang (anti bayar ganda)',
    res.statusCode === 200 && res.body.reused === true && res.body.order_id === lastOrderId
    && res.body.amount === 69000 && res.body.payable_amount === 69000 + 37 && !!res.body.warning);
  // item lisensi tanpa Machine ID -> 400
  res = mockRes();
  await checkout({ method: 'POST', body: {
    name: 'Budi', email: 'budi@example.com', items: [{ id: 'yf-eztexture' }],
  } }, res);
  ok('item lisensi tanpa Machine ID 400', res.statusCode === 400);
  // item tak dikenal -> 400
  res = mockRes();
  await checkout({ method: 'POST', body: {
    name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
    items: [{ id: 'produk-ngarang' }],
  } }, res);
  ok('item tak dikenal 400', res.statusCode === 400);

  // --- voucher di endpoint + checkout (fixture disuntikkan sementara) ---
  Object.assign(lib.VOUCHERS, fixtureVouchers);
  try {
    res = mockRes();
    await voucherHandler({ method: 'POST', body: {
      code: 'uji10', items: [{ id: 'yf-eztexture' }],
    } }, res);
    ok('endpoint voucher valid: subtotal/potongan/total dari server',
      res.statusCode === 200 && res.body.valid === true
      && res.body.subtotal === 69000 && res.body.discount === 6900 && res.body.total === 62100);
    res = mockRes();
    await voucherHandler({ method: 'POST', body: {
      code: 'NGARANG', items: [{ id: 'yf-eztexture' }],
    } }, res);
    ok('endpoint voucher tak dikenal 400', res.statusCode === 400 && res.body.valid === false);
    res = mockRes();
    await voucherHandler({ method: 'POST', body: {
      code: 'UJIKEDALUWARSA', items: [{ id: 'yf-eztexture' }],
    } }, res);
    ok('endpoint voucher kedaluwarsa 400', res.statusCode === 400);

    // checkout bervoucher persen: tagihan = total akhir + kode unik
    res = mockRes();
    await checkout({ method: 'POST', body: {
      name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
      items: [{ id: 'yf-eztexture' }], voucher_code: 'UJI10',
    } }, res);
    ok('checkout voucher persen: amount 62100, payable +kode unik',
      res.statusCode === 201 && res.body.subtotal === 69000
      && res.body.voucher_code === 'UJI10' && res.body.voucher_discount === 6900
      && res.body.amount === 62100 && res.body.payable_amount === 62100 + 37);
    const voucherOrder = await lib.getOrder(res.body.order_id);
    ok('order menyimpan voucher + potongan + total akhir',
      voucherOrder.voucher_code === 'UJI10' && voucherOrder.voucher_discount === 6900
      && voucherOrder.subtotal === 69000 && voucherOrder.amount === 62100);

    // checkout voucher nominal
    res = mockRes();
    await checkout({ method: 'POST', body: {
      name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
      items: [{ id: 'yf-eztexture' }], voucher_code: 'UJI1RB',
    } }, res);
    ok('checkout voucher nominal: amount 68500 (promo 69000 - 500)',
      res.statusCode === 201 && res.body.amount === 68500 && res.body.voucher_discount === 500);

    // voucher salah/kedaluwarsa/minimal -> 400, tagihan tidak dibuat
    for (const bad of ['NGARANG', 'UJIKEDALUWARSA', 'UJIMIN', 'UJIMATI']) {
      res = mockRes();
      await checkout({ method: 'POST', body: {
        name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
        items: [{ id: 'yf-eztexture' }], voucher_code: bad,
      } }, res);
      assert(res.statusCode === 400, 'checkout voucher ' + bad + ' harus 400');
    }
    ok('checkout voucher salah/kedaluwarsa/minimal/nonaktif 400', true);

    // total Rp0 -> ditolak jujur, bukan diterbitkan gratis
    res = mockRes();
    await checkout({ method: 'POST', body: {
      name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
      items: [{ id: 'yf-eztexture' }], voucher_code: 'UJIPENUH',
    } }, res);
    ok('checkout total Rp0 ditolak 400 dengan pesan jelas',
      res.statusCode === 400 && /Rp0/.test(res.body.error));
  } finally {
    for (const code of Object.keys(fixtureVouchers)) delete lib.VOUCHERS[code];
  }
  ok('fixture voucher dibersihkan, tetap tanpa kode aktif',
    Object.keys(lib.VOUCHERS).length === 0);

  // finalizePaid keranjang campuran: lisensi + tautan unduh terbit
  const mixedOrder = {
    id: 'YFE-TEST-MIXED', status: 'pending', machine_id: 'YF-ABCD-1234',
    items: mixed.items, amount: mixed.total,
  };
  await lib.finalizePaid(mixedOrder);
  ok('lunas: lisensi per item lisensi + unduhan per item unduhan',
    mixedOrder.licenses.length === 1
    && mixedOrder.licenses[0].license_key === '3982-A423-C4D0-60DA'
    && mixedOrder.downloads.length === 1
    && mixedOrder.downloads[0].download_url === '/downloads/fixture.zip');
  const again = await lib.finalizePaid(mixedOrder);
  ok('finalizePaid idempoten', again.licenses[0].license_key === '3982-A423-C4D0-60DA');

  // order masih pending -> tanpa lisensi
  res = mockRes();
  await orderHandler({ method: 'GET', query: { id: lastOrderId }, url: '/api/order?id=' + lastOrderId }, res);
  ok('order pending tanpa lisensi', res.body.status === 'pending' && !res.body.license_key);

  // --- batalkan pembayaran QRIS (21 Des 2026) ---
  res = mockRes();
  await checkout({ method: 'POST', body: {
    name: 'Batal', email: 'batal@example.com', machine_id: 'YF-CANC-0001',
    items: [{ id: 'yf-eztheme' }],
  } }, res);
  const cancelOrderId = res.body.order_id;
  ok('batal: tagihan awal dibuat', res.statusCode === 201 && !!cancelOrderId);
  res = mockRes();
  await orderHandler({ method: 'POST', body: { action: 'cancel', id: cancelOrderId, email: 'oranglain@example.com' } }, res);
  ok('batal: email salah ditolak 403', res.statusCode === 403);
  ok('batal: email salah -> order tetap pending',
    (await lib.getOrder(cancelOrderId)).status === 'pending');
  res = mockRes();
  await orderHandler({ method: 'POST', body: { action: 'cancel', id: cancelOrderId, email: 'BATAL@example.com' } }, res);
  ok('batal: email cocok -> status cancelled', res.statusCode === 200 && res.body.status === 'cancelled');
  const cancelledOrder = await lib.getOrder(cancelOrderId);
  ok('batal: tersimpan cancelled + cancelled_at',
    cancelledOrder.status === 'cancelled' && !!cancelledOrder.cancelled_at);
  res = mockRes();
  await orderHandler({ method: 'POST', body: { action: 'cancel', id: cancelOrderId, email: 'batal@example.com' } }, res);
  ok('batal: idempoten', res.statusCode === 200 && res.body.status === 'cancelled');
  res = mockRes();
  await checkout({ method: 'POST', body: {
    name: 'Batal', email: 'batal@example.com', machine_id: 'YF-CANC-0001',
    items: [{ id: 'yf-eztheme' }],
  } }, res);
  ok('batal: checkout ulang membuat tagihan BARU (bukan memakai yang batal)',
    res.statusCode === 201 && res.body.order_id !== cancelOrderId && !res.body.reused);

  // webhook signature salah -> 401
  const whReq = (body, signature, timestamp) => ({
    method: 'POST', rawBody: body,
    headers: { 'x-sakupay-signature': signature, 'x-sakupay-timestamp': timestamp },
    on() {},
  });
  res = mockRes();
  await webhook(whReq(rawBody, 'salah', ts), res);
  ok('webhook signature salah 401', res.statusCode === 401);

  // webhook valid tapi Sakupay bilang belum paid -> belum terbit lisensi
  res = mockRes();
  await webhook(whReq(rawBody, sig, ts), res);
  ok('webhook valid 200', res.statusCode === 200);
  res = mockRes();
  await orderHandler({ method: 'GET', query: { id: lastOrderId }, url: '/api/order' }, res);
  ok('belum paid di Sakupay -> belum ada lisensi', !res.body.license_key);

  // Sakupay paid + webhook ulang -> lisensi terbit
  paymentStatus = 'paid';
  res = mockRes();
  await webhook(whReq(rawBody, sig, ts), res);
  ok('webhook paid 200', res.statusCode === 200);
  res = mockRes();
  await orderHandler({ method: 'GET', query: { id: lastOrderId }, url: '/api/order' }, res);
  ok('order paid + lisensi benar', res.body.status === 'paid' && res.body.license_key === '3982-A423-C4D0-60DA');
  ok('order paid produk EZTexture tanpa link download',
    res.body.product === 'yf-eztexture' && !res.body.download_url && /jendela aktivasi/.test(res.body.delivery_note));
  ok('order paid licenses[] berisi lisensi EZTexture',
    Array.isArray(res.body.licenses) && res.body.licenses.length === 1
    && res.body.licenses[0].license_key === '3982-A423-C4D0-60DA'
    && Array.isArray(res.body.downloads) && res.body.downloads.length === 0);

  // order sudah lunas tidak bisa dibatalkan: tetap paid + lisensi
  res = mockRes();
  await orderHandler({ method: 'POST', body: { action: 'cancel', id: lastOrderId, email: 'budi@example.com' } }, res);
  ok('batal: order lunas tidak terbatalkan, lisensi tetap terbit',
    res.statusCode === 200 && res.body.status === 'paid'
    && res.body.license_key === '3982-A423-C4D0-60DA');

  // webhook duplikat -> tetap 200, lisensi sama (idempoten)
  res = mockRes();
  await webhook(whReq(rawBody, sig, ts), res);
  ok('webhook duplikat idempoten', res.statusCode === 200);

  // --- pemulihan kode aktivasi: tiga field persis + order lunas ---
  const recoverReq = (body, ip) => ({
    method: 'POST', body,
    headers: { 'x-forwarded-for': ip || '203.0.113.10' },
  });
  recoverHandler._resetAttempts();
  res = mockRes();
  await recoverHandler(recoverReq({
    email: 'Budi@Example.com', machine_id: 'yf-abcd-1234', order_id: lastOrderId.toLowerCase(),
  }), res);
  ok('pulihkan: cocok -> kode sama persis dengan penerbitan awal',
    res.statusCode === 200 && res.body.license_key === '3982-A423-C4D0-60DA'
    && res.body.machine_id === 'YF-ABCD-1234' && !('email' in res.body) && !('name' in res.body));

  // salah satu field / order tak ada: pesan generik yang sama persis
  const genericMsgs = [];
  for (const bad of [
    { email: 'lain@example.com', machine_id: 'YF-ABCD-1234', order_id: lastOrderId },
    { email: 'budi@example.com', machine_id: 'YF-WXYZ-9999', order_id: lastOrderId },
    { email: 'budi@example.com', machine_id: 'YF-ABCD-1234', order_id: 'YFE-TIDAKADA-000000' },
    { email: 'bukan-email', machine_id: 'SALAH', order_id: 'SALAH' },
  ]) {
    res = mockRes();
    await recoverHandler(recoverReq(bad), res);
    assert(res.statusCode === 400 && !res.body.license_key, 'pulihkan salah harus 400 tanpa kode');
    genericMsgs.push(res.body.error);
  }
  ok('pulihkan: salah email/Machine ID/Order ID/format -> pesan generik sama, tanpa bocoran field',
    genericMsgs.every((m) => m === genericMsgs[0])
    && !/email.*salah|machine.*salah|order.*tidak ditemukan/i.test(genericMsgs[0]));

  // order belum lunas -> ditolak generik walau tiga field cocok
  await lib.saveOrder({
    id: 'YFE-TEST-PENDING1', status: 'pending', email: 'siti@example.com',
    machine_id: 'YF-ABCD-1234', items: [{ id: 'yf-eztexture', type: 'license' }],
    amount: 69000,
  });
  res = mockRes();
  await recoverHandler(recoverReq({
    email: 'siti@example.com', machine_id: 'YF-ABCD-1234', order_id: 'YFE-TEST-PENDING1',
  }), res);
  ok('pulihkan: order belum lunas ditolak generik',
    res.statusCode === 400 && res.body.error === genericMsgs[0] && !res.body.license_key);

  // pemulihan EZTheme + order dua plugin: kode per produk berbeda
  await lib.saveOrder({
    id: 'YFE-TEST-THEME01', status: 'paid', email: 'tema@example.com',
    machine_id: 'YF-ABCD-1234',
    items: [
      { id: 'yf-eztheme', name: 'YF EZTheme', type: 'license', price_idr: 25000 },
      { id: 'yf-eztexture', name: 'YF EZTexture', type: 'license', price_idr: 69000 },
    ],
    amount: 94000,
  });
  recoverHandler._resetAttempts();
  res = mockRes();
  await recoverHandler(recoverReq({
    email: 'tema@example.com', machine_id: 'YF-ABCD-1234',
    order_id: 'YFE-TEST-THEME01', product: 'yf-eztheme',
  }), res);
  ok('pulihkan EZTheme: kode produk EZTheme, bukan EZTexture',
    res.statusCode === 200 && res.body.product === 'yf-eztheme'
    && res.body.license_key === lib.licenseKey('YF-ABCD-1234', 'test-secret', 'yf-eztheme')
    && res.body.license_key !== '3982-A423-C4D0-60DA');
  res = mockRes();
  await recoverHandler(recoverReq({
    email: 'tema@example.com', machine_id: 'YF-ABCD-1234', order_id: 'YFE-TEST-THEME01',
  }), res);
  ok('pulihkan tanpa produk: dua kode lisensi berbeda',
    res.statusCode === 200 && res.body.licenses.length === 2
    && res.body.licenses[0].license_key !== res.body.licenses[1].license_key);

  // rate-limit: 5 percobaan per IP+Order ID, ke-6 ditolak 429
  recoverHandler._resetAttempts();
  for (let i = 0; i < recoverHandler._limits.MAX_PER_ORDER; i += 1) {
    res = mockRes();
    await recoverHandler(recoverReq({
      email: 'tebak@example.com', machine_id: 'YF-ABCD-1234', order_id: lastOrderId,
    }, '203.0.113.99'), res);
    assert(res.statusCode === 400, 'percobaan dalam batas harus 400');
  }
  res = mockRes();
  await recoverHandler(recoverReq({
    email: 'budi@example.com', machine_id: 'YF-ABCD-1234', order_id: lastOrderId,
  }, '203.0.113.99'), res);
  ok('pulihkan: rate-limit percobaan ke-6 -> 429 tanpa kode',
    res.statusCode === 429 && !res.body.license_key);
  recoverHandler._resetAttempts();
  res = mockRes();
  await recoverHandler({ method: 'GET', headers: {} }, res);
  ok('pulihkan: GET ditolak 405', res.statusCode === 405);


  // --- alat cari order khusus owner ---
  const adminReq = (body, cookie, ip) => ({
    method: 'POST', body,
    headers: { 'x-forwarded-for': ip || '203.0.113.50', ...(cookie ? { cookie } : {}) },
  });
  // env kosong -> nonaktif total, tidak ada kata sandi bawaan
  delete process.env.STORE_ADMIN_KEY;
  adminHandler._resetAttempts();
  res = mockRes();
  await adminHandler(adminReq({ action: 'login', key: 'apa-pun' }), res);
  ok('admin: env kosong -> 503 nonaktif', res.statusCode === 503 && res.body.inactive === true);
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: 'budi' }), res);
  ok('admin: env kosong pencarian juga 503', res.statusCode === 503 && !res.body.orders);

  process.env.STORE_ADMIN_KEY = 'kunci-uji-owner';
  // tanpa login ditolak
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: 'budi' }), res);
  ok('admin: tanpa login pencarian 401 tanpa data', res.statusCode === 401 && !res.body.orders);
  res = mockRes();
  await adminHandler(adminReq({ action: 'status' }), res);
  ok('admin: status belum login', res.statusCode === 200 && res.body.authenticated === false);

  // kunci salah ditolak generik + rate-limit login gagal
  adminHandler._resetAttempts();
  for (let i = 0; i < adminHandler._limits.MAX_LOGIN_FAILS; i += 1) {
    res = mockRes();
    await adminHandler(adminReq({ action: 'login', key: 'salah' }, null, '203.0.113.60'), res);
    assert(res.statusCode === 401 && !res.headers['set-cookie'], 'login salah harus 401 tanpa cookie');
  }
  res = mockRes();
  await adminHandler(adminReq({ action: 'login', key: 'kunci-uji-owner' }, null, '203.0.113.60'), res);
  ok('admin: login gagal 5x -> percobaan berikutnya 429 walau kunci benar', res.statusCode === 429);
  adminHandler._resetAttempts();

  // login benar -> cookie HttpOnly sesi bertanda tangan
  res = mockRes();
  await adminHandler(adminReq({ action: 'login', key: 'kunci-uji-owner' }), res);
  const setCookie = String(res.headers['set-cookie'] || '');
  ok('admin: login benar + cookie HttpOnly/Secure/SameSite=Strict',
    res.statusCode === 200 && res.body.authenticated === true
    && /yf_admin=\d+\.[a-f0-9]{64}/.test(setCookie)
    && setCookie.includes('HttpOnly') && setCookie.includes('Secure')
    && setCookie.includes('SameSite=Strict'));
  const cookie = setCookie.split(';')[0];

  // cookie palsu/kedaluwarsa ditolak
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: 'budi' }, 'yf_admin=9999999999999.' + 'a'.repeat(64)), res);
  ok('admin: cookie tanda tangan palsu 401', res.statusCode === 401 && !res.body.orders);

  // pencarian sebagian teks: email -> order lunas + kode
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: 'BUDI@' }, cookie), res);
  const paidOrder = (res.body.orders || []).find((o) => o.order_id === lastOrderId);
  ok('admin: cari sebagian email ketemu order lunas + kode aktivasi',
    res.statusCode === 200 && !!paidOrder && paidOrder.status === 'paid'
    && paidOrder.email === 'budi@example.com' && paidOrder.machine_id === 'YF-ABCD-1234'
    && paidOrder.licenses.length === 1
    && paidOrder.licenses[0].license_key === '3982-A423-C4D0-60DA');
  // cari Machine ID sebagian -> order pending ikut ketemu TANPA kode
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: 'abcd-12' }, cookie), res);
  const pendingOrder = (res.body.orders || []).find((o) => o.order_id === 'YFE-TEST-PENDING1');
  ok('admin: order belum lunas tampil tanpa kode',
    !!pendingOrder && pendingOrder.status === 'pending' && pendingOrder.licenses.length === 0);
  // cari Order ID sebagian + tidak cocok
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: lastOrderId.slice(0, 8).toLowerCase() }, cookie), res);
  ok('admin: cari sebagian Order ID ketemu', (res.body.orders || []).some((o) => o.order_id === lastOrderId));
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: 'tidak-ada-sama-sekali' }, cookie), res);
  ok('admin: pencarian tak cocok -> daftar kosong', res.statusCode === 200 && res.body.total === 0);
  // logout menghapus cookie
  res = mockRes();
  await adminHandler(adminReq({ action: 'logout' }, cookie), res);
  ok('admin: logout menghapus cookie sesi',
    res.statusCode === 200 && String(res.headers['set-cookie'] || '').includes('Max-Age=0'));
  delete process.env.STORE_ADMIN_KEY;


  // --- kwitansi otomatis + pemulihan via kwitansi asli ---
  const kwPaidOrder = await lib.getOrder(lastOrderId);
  const links = lib.receiptLinks(kwPaidOrder);
  ok('kwitansi: nomor + tautan bertoken untuk order lunas',
    /^KW\/YF\/\d{8}\//.test(links.number) && links.url.startsWith('/kwitansi?order=')
    && links.download_url.includes('format=pdf'));
  const receipt = lib.buildReceipt(kwPaidOrder);
  ok('kwitansi: isi lengkap LUNAS tanpa kode aktivasi',
    receipt.status === 'LUNAS' && receipt.buyer_email === 'budi@example.com'
    && receipt.machine_id === 'YF-ABCD-1234' && receipt.order_id === lastOrderId
    && receipt.items[0].name === 'YF EZTexture' && receipt.method.includes('QRIS')
    && !JSON.stringify(receipt).includes('3982-A423'));
  const kwToken = new URLSearchParams(links.url.split('?')[1]).get('token');
  res = mockRes();
  await receiptHandler({ method: 'GET', query: { order: lastOrderId, token: kwToken }, url: '/api/receipt' }, res);
  ok('kwitansi: tautan asli membuka kwitansi', res.statusCode === 200 && res.body.receipt.number === links.number);
  res = mockRes();
  await receiptHandler({ method: 'GET', query: { order: lastOrderId, token: 'f'.repeat(40) }, url: '/api/receipt' }, res);
  ok('kwitansi: token palsu ditolak', res.statusCode === 404 && !res.body.receipt);
  res = mockRes();
  await receiptHandler({ method: 'POST', body: { order_id: lastOrderId, email: 'budi@example.com' }, headers: {} }, res);
  ok('kwitansi: buka lagi Order ID + email', res.statusCode === 200 && !!res.body.download_url);
  res = mockRes();
  await receiptHandler({ method: 'POST', body: { order_id: lastOrderId, email: 'lain@example.com' }, headers: {} }, res);
  ok('kwitansi: email salah ditolak generik', res.statusCode === 404);
  // order belum lunas tidak menghasilkan kwitansi LUNAS
  await lib.saveOrder({ id: 'YFE-TEST-BELUM1', status: 'pending', name: 'Belum', email: 'belum@example.com',
    machine_id: 'YF-ABCD-1234', items: [{ id: 'yf-eztexture', name: 'YF EZTexture', type: 'license', price_idr: 69000 }],
    subtotal: 69000, amount: 69000, payable_amount: 69037, created_at: new Date().toISOString() });
  const kwPendingOrder = await lib.getOrder('YFE-TEST-BELUM1');
  ok('kwitansi: order pending tanpa kwitansi/tautan', lib.buildReceipt(kwPendingOrder) === null && lib.receiptLinks(kwPendingOrder) === null);
  res = mockRes();
  await receiptHandler({ method: 'GET', query: { order: 'YFE-TEST-BELUM1', token: lib.receiptToken(kwPendingOrder) }, url: '/api/receipt' }, res);
  ok('kwitansi: pending ditolak walau token benar', res.statusCode === 404 && /belum lunas/.test(res.body.error));
  // PDF + tanda tersembunyi tertanam, lalu unggahan PDF memulihkan kode
  const pdf = lib.receiptPdf(kwPaidOrder);
  const pdfText = pdf.toString('latin1');
  ok('kwitansi PDF: valid + muatan verifikasi tertanam tersembunyi',
    pdfText.startsWith('%PDF-') && pdfText.includes(lib.receiptPayload(kwPaidOrder))
    && pdfText.includes('/Keywords') && !pdfText.includes('3982-A423-C4D0-60DA'));
  res = mockRes(); let pdfOut = null; res.end = (b) => { pdfOut = b; return res; };
  await receiptHandler({ method: 'GET', query: { order: lastOrderId, token: kwToken, format: 'pdf' }, url: '/api/receipt' }, res);
  ok('kwitansi: unduh PDF dari tautan asli', res.statusCode === 200 && pdfOut && pdfOut.toString('latin1').startsWith('%PDF-'));
  recoverHandler._resetAttempts();
  res = mockRes();
  await recoverHandler(recoverReq({ email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
    receipt_payload: lib.parseReceiptPayload(pdfText) && lib.receiptPayload(kwPaidOrder) }), res);
  ok('pulihkan via unggahan kwitansi asli: kode tampil tanpa Order ID',
    res.statusCode === 200 && res.body.license_key === '3982-A423-C4D0-60DA');
  res = mockRes();
  await recoverHandler(recoverReq({ email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
    receipt_url: 'https://yfarchstudio.web.id' + links.url }), res);
  ok('pulihkan via tautan kwitansi asli', res.statusCode === 200 && res.body.license_key === '3982-A423-C4D0-60DA');
  res = mockRes();
  await recoverHandler(recoverReq({ email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
    receipt_payload: 'YFRCPT1.' + lastOrderId + '.' + 'a'.repeat(40) }), res);
  ok('pulihkan: kwitansi palsu/diubah ditolak', res.statusCode === 400 && !res.body.license_key);
  res = mockRes();
  await recoverHandler(recoverReq({ email: 'budi@example.com', machine_id: 'YF-ABCD-1234',
    order_id: lastOrderId, receipt_no: links.number }), res);
  ok('pulihkan: nomor kwitansi saja tanpa token ditolak', res.statusCode === 400);
  // layar sukses order paid membawa tautan kwitansi
  res = mockRes();
  await orderHandler({ method: 'GET', query: { id: lastOrderId }, url: '/api/order' }, res);
  ok('order paid membawa kwitansi otomatis', !!(res.body.receipt && res.body.receipt.download_url));
  // alat owner menampilkan tautan kwitansi order lunas
  process.env.STORE_ADMIN_KEY = 'kunci-owner-uji';
  adminHandler._resetAttempts();
  res = mockRes();
  await adminHandler(adminReq({ action: 'login', key: 'kunci-owner-uji' }), res);
  const cookie2 = String(res.headers['set-cookie'] || '').split(';')[0];
  res = mockRes();
  await adminHandler(adminReq({ action: 'search', q: lastOrderId }, cookie2), res);
  ok('admin: tautan kwitansi tampil per order lunas',
    (res.body.orders || []).some((o) => o.order_id === lastOrderId && o.receipt && o.receipt.url));
  delete process.env.STORE_ADMIN_KEY;

  // kuota promo habis (20 order promo terbayar di store) -> checkout
  // berikutnya menagih harga reguler Rp99.000, bukan promo lagi.
  for (let i = 0; i < 20; i += 1) {
    await lib.saveOrder({
      id: 'YFE-TEST-PROMO-' + i, status: 'paid', email: 'promo' + i + '@example.com',
      machine_id: 'YF-PROM-' + String(i).padStart(4, '0'),
      items: [{ id: 'yf-eztexture', type: 'license', price_idr: 69000 }],
      subtotal: 69000, amount: 69000,
    });
  }
  res = mockRes();
  await checkout({ method: 'GET' }, res);
  ok('kuota habis: GET harga reguler Rp99.000, promo nonaktif',
    res.statusCode === 200 && res.body.price_idr === 99000 && res.body.promo_active === false);
  res = mockRes();
  await checkout({ method: 'POST', body: {
    name: 'Sari', email: 'sari@example.com', machine_id: 'YF-WXYZ-9998',
    items: [{ id: 'yf-eztexture' }],
  } }, res);
  ok('kuota habis: checkout menagih Rp99.000',
    res.statusCode === 201 && res.body.amount === 99000 && res.body.promo_active === false
    && res.body.payable_amount === 99000 + 37);

  // pengaman live: kunci live tanpa secret/blob -> 503, tagihan tidak dibuat.
  // Harga final dari katalog, jadi PRICE_IDR tidak lagi disyaratkan.
  process.env.SAKUPAY_API_KEY = 'sk_live_dummy';
  res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234' } }, res);
  ok('live tanpa Blob 503', res.statusCode === 503);
  ok('live lengkap tanpa PRICE_IDR lolos pengaman', lib.checkoutConfigError({
    SAKUPAY_API_KEY: 'sk_live_x',
    LICENSE_SECRET: 's', BLOB_READ_WRITE_TOKEN: 't',
  }) === null);
  ok('live tanpa LICENSE_SECRET ditolak', lib.checkoutConfigError({
    SAKUPAY_API_KEY: 'sk_live_x', BLOB_READ_WRITE_TOKEN: 't',
  }) !== null);
  ok('sandbox lolos pengaman', lib.checkoutConfigError({ SAKUPAY_API_KEY: 'sk_test_x' }) === null);

  // tanpa API key -> checkout 503 rapi
  delete process.env.SAKUPAY_API_KEY;
  res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'budi@example.com', machine_id: 'YF-WXYZ-9999' } }, res);
  ok('tanpa API key 503', res.statusCode === 503);

  console.log(`\nSEMUA LULUS (${passed} pemeriksaan)`);
})().catch((err) => {
  console.error('GAGAL:', err.message);
  process.exit(1);
});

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
const webhook = require('../api/webhook-sakupay');
const orderHandler = require('../api/order');

let passed = 0;
function ok(name, cond) {
  assert(cond, name);
  passed += 1;
  console.log('PASS', name);
}

function mockRes() {
  return {
    statusCode: null, body: null,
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
ok('katalog EZTexture Rp65.000 dari Rp110.000',
  lib.PRODUCT.id === 'yf-eztexture' && lib.PRODUCT.price_idr === 65000 && lib.PRODUCT.price_was_idr === 110000);
ok('validMachineId', lib.validMachineId('YF-ABCD-1234') && !lib.validMachineId('ABCD-1234'));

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
  ok('checkout ada qr + payable 65000+kode unik', res.body.qr_string && res.body.payable_amount === 65000 + 37);
  lastOrderId = res.body.order_id;

  // checkout validasi
  res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'bukan-email', machine_id: 'YF-ABCD-1234' } }, res);
  ok('checkout email invalid 400', res.statusCode === 400);
  res = mockRes();
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'budi@example.com', machine_id: 'SALAH' } }, res);
  ok('checkout machine invalid 400', res.statusCode === 400);

  // order masih pending -> tanpa lisensi
  res = mockRes();
  await orderHandler({ method: 'GET', query: { id: lastOrderId }, url: '/api/order?id=' + lastOrderId }, res);
  ok('order pending tanpa lisensi', res.body.status === 'pending' && !res.body.license_key);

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

  // webhook duplikat -> tetap 200, lisensi sama (idempoten)
  res = mockRes();
  await webhook(whReq(rawBody, sig, ts), res);
  ok('webhook duplikat idempoten', res.statusCode === 200);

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
  await checkout({ method: 'POST', body: { name: 'Budi', email: 'budi@example.com', machine_id: 'YF-ABCD-1234' } }, res);
  ok('tanpa API key 503', res.statusCode === 503);

  console.log(`\nSEMUA LULUS (${passed} pemeriksaan)`);
})().catch((err) => {
  console.error('GAGAL:', err.message);
  process.exit(1);
});

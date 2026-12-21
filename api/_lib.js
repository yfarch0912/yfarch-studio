// YFArch Studio — shared helpers for plugin store checkout (Sakupay QRIS).
// Underscore-prefixed file: Vercel does not expose it as a route.
//
// Env yang dibutuhkan (lihat docs/SAKUPAY-API.md):
//   SAKUPAY_API_KEY, SAKUPAY_WEBHOOK_SECRET, LICENSE_SECRET,
//   BLOB_READ_WRITE_TOKEN
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SAKUPAY_BASE = process.env.SAKUPAY_BASE_URL || 'https://sakupay.site';

// Kategori marketplace Store (keputusan user 13 Des 2026).
const CATEGORIES = [
  { id: 'plugins', name: 'Plugins' },
  { id: 'landing-page', name: 'Landing Page' },
  { id: 'aset-3d', name: 'Aset 3D' },
  { id: 'tekstur', name: 'Tekstur' },
  { id: 'blok-cad', name: 'Blok CAD (DWG)' },
  { id: 'template-rab', name: 'Template RAB' },
];

// Katalog produk store — SATU-SATUNYA sumber harga (klien tidak pernah
// dipercaya soal harga). Cara menambah produk: docs/STORE-PRODUK.md.
// type 'license'  = kode aktivasi terikat Machine ID (plugin).
// type 'download' = tautan unduh file setelah lunas.
// Harga YF EZTexture (keputusan user 18 Des 2026): PROMO Rp69.000 khusus
// 20 pembeli pertama yang TERBAYAR (coret Rp150.000, hemat 54%),
// menggantikan harga uji Rp1.000. Sesudah 20 order promo terbayar di
// Blob, harga server otomatis kembali ke harga reguler Rp99.000
// (coret Rp150.000, hemat 34%) — lihat ezTexturePricing() di bawah.
// Order uji lama Rp1.000 TIDAK ikut terhitung kuota (harga itemnya bukan
// harga promo). Kategori lain belum ada produk dari user —
// jangan mengarang produk/harga.
const EZTEXTURE_PROMO_PRICE_IDR = 69000;
const EZTEXTURE_REGULAR_PRICE_IDR = 99000;
const EZTEXTURE_PROMO_QUOTA = 20;
const PRODUCTS = {
  'yf-eztexture': {
    id: 'yf-eztexture',
    name: 'YF EZTexture',
    category: 'plugins',
    type: 'license',
    price_idr: EZTEXTURE_PROMO_PRICE_IDR, // promo 20 pembeli pertama terbayar
    regular_price_idr: EZTEXTURE_REGULAR_PRICE_IDR, // sesudah kuota promo habis
    promo_quota: EZTEXTURE_PROMO_QUOTA,
    price_was_idr: 150000,
    download_file: 'downloads/YF-EZTexture.rbz',
  },
  // YF EZTheme v1.0.5 (keputusan user 18 Des 2026): Rp25.000 coret
  // Rp60.000 hemat 58%. Lisensi per produk: kode EZTexture tidak membuka
  // EZTheme dan sebaliknya (derivasi licenseKey memakai product id).
  'yf-eztheme': {
    id: 'yf-eztheme',
    name: 'YF EZTheme',
    category: 'plugins',
    type: 'license',
    price_idr: 25000,
    price_was_idr: 60000,
    download_file: 'downloads/YF-EZTheme.rbz',
  },
};
const PRODUCT = PRODUCTS['yf-eztexture'];

// Voucher/kupon Store — SATU-SATUNYA sumber potongan (klien tidak pernah
// dipercaya soal potongan; checkout memvalidasi ulang di server).
// BELUM ada kode aktif dari user — jangan membuat kode yang bisa dipakai
// publik sebelum user menentukan kode + besar potongannya.
// Cara menambah: docs/STORE-PRODUK.md. Contoh struktur (NONAKTIF):
// const VOUCHERS = {
//   'CONTOH10': {
//     code: 'CONTOH10', type: 'percent', value: 10, // persen 1-100
//     min_spend_idr: 0, expires_at: null, active: false,
//   },
//   'CONTOH50RB': {
//     code: 'CONTOH50RB', type: 'nominal', value: 50000, // potongan Rp
//     min_spend_idr: 200000, expires_at: '2026-12-31', active: false,
//   },
// };
const VOUCHERS = {};

function normalizeVoucherCode(code) {
  return String(code || '').trim().toUpperCase();
}

// Validasi voucher terhadap subtotal katalog server.
// Tanpa kode -> tanpa potongan. Kode salah/nonaktif/kedaluwarsa/di bawah
// minimal belanja -> { error } (checkout menolak, total tidak berubah).
// Potongan tidak pernah melebihi subtotal; total lantai Rp0.
function resolveVoucher(codeInput, subtotal, vouchers = VOUCHERS, now = new Date()) {
  const code = normalizeVoucherCode(codeInput);
  if (!code) return { voucher: null, discount: 0, total: subtotal };
  const entry = vouchers[code];
  if (!entry || entry.active !== true) {
    return { error: 'Kode voucher tidak dikenal atau tidak aktif.' };
  }
  if (entry.expires_at) {
    const expiry = new Date(entry.expires_at);
    // Tanggal saja (YYYY-MM-DD) berlaku sampai akhir hari itu (UTC).
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(entry.expires_at))) expiry.setUTCHours(23, 59, 59, 999);
    if (Number.isNaN(expiry.getTime()) || now > expiry) {
      return { error: 'Kode voucher sudah kedaluwarsa.' };
    }
  }
  const minSpend = Number(entry.min_spend_idr) || 0;
  if (subtotal < minSpend) {
    return {
      error: `Kode voucher berlaku untuk belanja minimal Rp${minSpend.toLocaleString('id-ID')}.`,
    };
  }
  let discount;
  if (entry.type === 'percent') {
    const pct = Math.min(100, Math.max(0, Number(entry.value) || 0));
    discount = Math.floor((subtotal * pct) / 100);
  } else if (entry.type === 'nominal') {
    discount = Math.max(0, Math.floor(Number(entry.value) || 0));
  } else {
    return { error: 'Kode voucher tidak dikenal atau tidak aktif.' };
  }
  discount = Math.min(discount, subtotal);
  return {
    voucher: {
      code, type: entry.type, value: entry.value, min_spend_idr: minSpend,
    },
    discount,
    total: Math.max(0, subtotal - discount),
  };
}

// Validasi isi keranjang dari klien: items = [{ id }] atau ['id', ...].
// Harga selalu dari katalog server; harga kiriman klien diabaikan.
// Produk digital: satu lisensi/unduhan per produk, duplikat digabung.
function resolveItems(itemsInput, catalog = PRODUCTS) {
  if (!Array.isArray(itemsInput) || itemsInput.length === 0) {
    return { error: 'Keranjang kosong' };
  }
  const seen = new Set();
  const items = [];
  for (const entry of itemsInput) {
    const id = String((entry && entry.id) || entry || '').trim();
    const product = catalog[id];
    if (!product) return { error: `Produk tidak dikenal: ${id || '(kosong)'}` };
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({
      id: product.id,
      name: product.name,
      category: product.category,
      type: product.type,
      price_idr: product.price_idr,
      download_file: product.download_file || null,
    });
  }
  return {
    items,
    total: items.reduce((sum, item) => sum + item.price_idr, 0),
    needsMachineId: items.some((item) => item.type === 'license'),
  };
}

// Item order lama (sebelum keranjang) hanya punya product/product_name.
function orderItems(order) {
  if (Array.isArray(order.items) && order.items.length) return order.items;
  const product = PRODUCTS[order.product] || PRODUCT;
  return [{
    id: product.id, name: order.product_name || product.name,
    category: product.category, type: product.type,
    price_idr: order.amount || product.price_idr,
    download_file: product.download_file || null,
  }];
}

// Pengaman go-live: kunci live TIDAK boleh membuat tagihan sebelum secret
// lisensi + penyimpanan order permanen terpasang, supaya pembayaran tidak
// bisa masuk tanpa lisensi/order yang bisa diterbitkan. Harga kini final
// dari katalog di atas, jadi tidak ada lagi syarat env harga.
function checkoutConfigError(env = process.env) {
  const apiKey = String(env.SAKUPAY_API_KEY || '');
  if (!apiKey.startsWith('sk_live_')) return null;
  if (!env.LICENSE_SECRET) return 'LICENSE_SECRET belum diset untuk mode live';
  if (!env.BLOB_READ_WRITE_TOKEN) return 'BLOB_READ_WRITE_TOKEN belum diset untuk mode live';
  return null;
}

// ---------- license (derivasi per produk; plugin EZTexture wajib sama) ----------
function normalize(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function licenseKey(machineId, secret, productId = PRODUCT.id) {
  if (!secret) throw new Error('LICENSE_SECRET belum diset');
  const mac = crypto
    .createHmac('sha256', secret)
    .update(`${normalize(machineId)}|${productId}`)
    .digest('hex')
    .toUpperCase();
  return [mac.slice(0, 4), mac.slice(4, 8), mac.slice(8, 12), mac.slice(12, 16)].join('-');
}

function validMachineId(machineId) {
  return /^YF-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(machineId || '').toUpperCase().trim());
}

// ---------- webhook signature (docs/SAKUPAY-API.md) ----------
function verifyWebhook(secret, rawBody, signature, timestamp, toleranceSec = 300, nowMs = Date.now()) {
  if (!secret || !rawBody || !signature || !timestamp) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts)) return false;
  // Timestamp may arrive in seconds or milliseconds; normalize to seconds.
  const tsSec = ts > 1e12 ? Math.floor(ts / 1000) : ts;
  if (Math.abs(Math.floor(nowMs / 1000) - tsSec) > toleranceSec) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const a = Buffer.from(String(signature).toLowerCase());
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- order store ----------
// Production: Vercel Blob via REST (BLOB_READ_WRITE_TOKEN).
// Local/test fallback: JSON file (ORDERS_FILE env or ./orders-local.json).
// NOTE: Blob REST paths below follow the documented Vercel Blob REST API
// but are unverified until first deploy (login Vercel sedang terblokir).
const BLOB_API = 'https://blob.vercel-storage.com';

function localOrdersFile() {
  return process.env.ORDERS_FILE || path.join(process.cwd(), 'orders-local.json');
}

function readLocalOrders() {
  try {
    return JSON.parse(fs.readFileSync(localOrdersFile(), 'utf8'));
  } catch {
    return {};
  }
}

async function saveOrder(order) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) {
    const res = await fetch(`${BLOB_API}/orders/${order.id}.json`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${token}`,
        'x-content-type': 'application/json',
        'x-api-version': '7',
        'x-add-random-suffix': '0',
        // Order berubah status (pending->paid): jangan biarkan CDN Blob
        // menyajikan salinan lama — itu membuat kode terasa terlambat.
        'x-cache-control-max-age': '0',
      },
      body: JSON.stringify(order),
    });
    if (!res.ok) throw new Error(`Blob save gagal: HTTP ${res.status}`);
    return order;
  }
  const all = readLocalOrders();
  all[order.id] = order;
  fs.writeFileSync(localOrdersFile(), JSON.stringify(all, null, 2));
  return order;
}

async function getOrder(id) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) {
    const list = await fetch(`${BLOB_API}?prefix=${encodeURIComponent(`orders/${id}.json`)}`, {
      headers: { authorization: `Bearer ${token}`, 'x-api-version': '7' },
    });
    if (!list.ok) return null;
    const data = await list.json();
    const blob = (data.blobs || []).find((b) => b.pathname === `orders/${id}.json`);
    if (!blob) return null;
    const res = await fetch(`${blob.url}?v=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return res.json();
  }
  return readLocalOrders()[id] || null;
}

async function listOrdersInternal(strict) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) {
    const blobs = [];
    let cursor = null;
    do {
      const qs = `prefix=${encodeURIComponent('orders/')}`
        + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
      const list = await fetch(`${BLOB_API}?${qs}`, {
        headers: { authorization: `Bearer ${token}`, 'x-api-version': '7' },
      });
      if (!list.ok) {
        if (strict) throw new Error(`Blob list gagal: HTTP ${list.status}`);
        return [];
      }
      const data = await list.json();
      blobs.push(...(data.blobs || []));
      cursor = data.hasMore ? data.cursor : null;
    } while (cursor);
    const orders = [];
    for (const blob of blobs) {
      const res = await fetch(`${blob.url}?v=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) {
        if (strict) throw new Error(`Blob order gagal dibaca: HTTP ${res.status}`);
        continue;
      }
      const order = await res.json().catch(() => null);
      if (!order && strict) throw new Error('Blob order tidak bisa diurai');
      if (order) orders.push(order);
    }
    return orders;
  }
  return Object.values(readLocalOrders());
}

async function listOrders() {
  return listOrdersInternal(false);
}

// ---------- harga promo EZTexture (kuota 20 pembeli pertama) ----------
// Kuota dihitung dari order TERBAYAR yang item EZTexture-nya berharga
// promo Rp69.000. Order uji lama Rp1.000 tidak terhitung; order promo
// bervoucher tetap terhitung (harga item sebelum voucher Rp69.000).
// Pembacaan Blob bersifat strict: bila daftar order tidak bisa dibaca
// utuh, fungsi ini melempar error dan checkout menolak membuat tagihan
// daripada menjual promo melewati kuota tanpa bisa memverifikasi.
function countPromoPaidOrders(orders) {
  return (orders || []).filter((order) => order
    && order.status === 'paid'
    && orderItems(order).some((item) => item.id === PRODUCT.id
      && Number(item.price_idr) === EZTEXTURE_PROMO_PRICE_IDR)).length;
}

function pricingFromOrders(orders) {
  const promoPaid = countPromoPaidOrders(orders);
  const promoActive = promoPaid < EZTEXTURE_PROMO_QUOTA;
  return {
    product: PRODUCT.id,
    price_idr: promoActive ? EZTEXTURE_PROMO_PRICE_IDR : EZTEXTURE_REGULAR_PRICE_IDR,
    price_was_idr: PRODUCT.price_was_idr,
    promo_active: promoActive,
    promo_quota: EZTEXTURE_PROMO_QUOTA,
    promo_paid_count: promoPaid,
  };
}

async function ezTexturePricing() {
  return pricingFromOrders(await listOrdersInternal(true));
}

// Katalog dengan harga EZTexture yang sedang berlaku (promo/reguler).
function catalogWithEzTexturePrice(priceIdr) {
  return {
    ...PRODUCTS,
    [PRODUCT.id]: { ...PRODUCT, price_idr: priceIdr },
  };
}

async function findOrderByPaymentId(paymentId) {
  return (await listOrders()).find((o) => o.payment_id === paymentId) || null;
}

// Cegah pembayaran ganda: keranjang+Machine ID yang sama memakai ulang
// tagihan pending yang belum kedaluwarsa; bila sudah lunas, order lunas
// itu yang dikembalikan (kode sama, tidak ada tagihan kedua).
async function findReusableOrder(machineId, email, itemIds, amount, now = Date.now()) {
  const key = [...itemIds].sort().join(',');
  const orders = await listOrders();
  const same = orders.filter((o) => {
    const ids = orderItems(o).map((i) => i.id).sort().join(',');
    if (ids !== key) return false;
    if (machineId) return o.machine_id === machineId;
    return String(o.email || '').toLowerCase() === String(email || '').toLowerCase();
  });
  const paid = same.find((o) => o.status === 'paid');
  if (paid) return { order: paid, kind: 'paid' };
  const pending = same.find((o) => o.status === 'pending' && o.payment_url
    && o.amount === amount
    && (!o.expires_at || new Date(o.expires_at).getTime() > now));
  if (pending) return { order: pending, kind: 'pending' };
  return null;
}

// ---------- Sakupay API ----------
async function sakupay(pathname, options = {}) {
  const apiKey = process.env.SAKUPAY_API_KEY;
  if (!apiKey) {
    const err = new Error('SAKUPAY_API_KEY belum diset di server');
    err.code = 'NO_API_KEY';
    throw err;
  }
  const res = await fetch(`${SAKUPAY_BASE}${pathname}`, {
    ...options,
    headers: {
      authorization: `Bearer ${apiKey}`,
      'content-type': 'application/json',
      // Sakupay di belakang Cloudflare: UA non-browser kena blokir 403
      // (error 1010, terbukti 12 Des 2026). Samarkan sebagai browser.
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Sakupay HTTP ${res.status}`);
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  // API membungkus payload di { data: ... } pada contoh docs; SDK mengembalikan
  // objek payment langsung. Terima dua-duanya.
  return data.data || data;
}

function createPayment(order) {
  return sakupay('/api/v1/payments', {
    method: 'POST',
    headers: { 'idempotency-key': order.id },
    body: JSON.stringify({
      amount: order.amount,
      reference: order.id,
      fee_bearer: 'MERCHANT',
    }),
  });
}

function getPayment(paymentId) {
  return sakupay(`/api/v1/payments/${encodeURIComponent(paymentId)}`, { method: 'GET' });
}

// Tandai order lunas + terbitkan lisensi per item lisensi dan tautan
// unduh per item unduhan. Idempoten.
async function finalizePaid(order) {
  if (order.status === 'paid' && (order.licenses || order.license_key)) return order;
  order.status = 'paid';
  order.paid_at = order.paid_at || new Date().toISOString();
  const items = orderItems(order);
  order.licenses = items
    .filter((item) => item.type === 'license')
    .map((item) => ({
      product: item.id,
      product_name: item.name,
      license_key: licenseKey(order.machine_id, process.env.LICENSE_SECRET, item.id),
    }));
  order.downloads = items
    .filter((item) => item.type === 'download' && item.download_file)
    .map((item) => ({
      product: item.id,
      product_name: item.name,
      download_url: `/${item.download_file}`,
    }));
  // Kompatibilitas order/halaman lama: lisensi pertama di field tunggal.
  if (order.licenses.length) order.license_key = order.licenses[0].license_key;
  await saveOrder(order);
  return order;
}

function newOrderId() {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `YFE-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const raw = await readRawBody(req);
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

function readRawBody(req) {
  if (typeof req.rawBody === 'string') return Promise.resolve(req.rawBody);
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody.toString('utf8'));
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', () => resolve(data));
  });
}

module.exports = {
  CATEGORIES,
  PRODUCTS,
  PRODUCT,
  EZTEXTURE_PROMO_PRICE_IDR,
  EZTEXTURE_REGULAR_PRICE_IDR,
  EZTEXTURE_PROMO_QUOTA,
  countPromoPaidOrders,
  pricingFromOrders,
  ezTexturePricing,
  catalogWithEzTexturePrice,
  VOUCHERS,
  normalizeVoucherCode,
  resolveVoucher,
  resolveItems,
  orderItems,
  checkoutConfigError,
  normalize,
  licenseKey,
  validMachineId,
  verifyWebhook,
  saveOrder,
  getOrder,
  findOrderByPaymentId,
  listOrders,
  findReusableOrder,
  createPayment,
  getPayment,
  finalizePaid,
  newOrderId,
  readJsonBody,
  readRawBody,
};

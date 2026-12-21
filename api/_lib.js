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

// ---------- kwitansi otomatis (21 Des 2026) ----------
// Sesudah lunas pembeli otomatis mendapat kwitansi. Nomor deterministik
// dari order; tautan kwitansi bertoken HMAC (LICENSE_SECRET) yang tidak
// bisa ditebak dari Order ID saja. Kwitansi TIDAK memuat kode aktivasi —
// tetapi kwitansi asli (tautan bertoken / nomor + token) diterima halaman
// pemulihan kode sebagai bukti pembelian, bersama email + Machine ID.
function receiptNumber(order) {
  if (order.receipt_no) return order.receipt_no;
  const when = new Date(order.paid_at || order.created_at || Date.now());
  const ymd = Number.isNaN(when.getTime()) ? '00000000'
    : when.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.createHash('sha256').update(String(order.id || ''))
    .digest('hex').slice(0, 6).toUpperCase();
  return `KW/YF/${ymd}/${suffix}`;
}

function receiptToken(order, secret = process.env.LICENSE_SECRET) {
  if (!secret) return null;
  return crypto.createHmac('sha256', secret)
    .update(`receipt|${String(order.id || '').toUpperCase()}|${String(order.email || '').trim().toLowerCase()}`)
    .digest('hex').slice(0, 40);
}

function validReceiptToken(order, token) {
  const expected = receiptToken(order);
  if (!expected || !token) return false;
  const a = Buffer.from(String(token).trim().toLowerCase());
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function receiptLinks(order) {
  const token = receiptToken(order);
  if (!token || order.status !== 'paid') return null;
  const q = `order=${encodeURIComponent(order.id)}&token=${token}`;
  return {
    number: receiptNumber(order),
    url: `/kwitansi?${q}`,
    download_url: `/api/receipt?${q}&format=pdf`,
  };
}

// Isi kwitansi aman ditampilkan ke pemegang tautan: tanpa kode aktivasi,
// tanpa payment_url/qr_string.
function buildReceipt(order) {
  if (!order || order.status !== 'paid') return null;
  const items = orderItems(order).map((item) => ({
    product: item.id, name: item.name, qty: 1, price_idr: Number(item.price_idr) || 0,
  }));
  const subtotal = order.subtotal != null ? Number(order.subtotal)
    : items.reduce((sum, i) => sum + i.price_idr, 0);
  const amount = Number(order.amount) || 0;
  const payable = order.payable_amount != null ? Number(order.payable_amount) : amount;
  return {
    number: receiptNumber(order),
    issued_at: order.receipt_issued_at || order.paid_at || order.created_at || null,
    paid_at: order.paid_at || null,
    status: 'LUNAS',
    buyer_name: order.name || '',
    buyer_email: order.email || '',
    machine_id: order.machine_id || null,
    order_id: order.id,
    items,
    subtotal,
    voucher_code: order.voucher_code || null,
    voucher_discount: Number(order.voucher_discount) || 0,
    amount,
    payable_amount: payable,
    unique_code: payable > amount ? payable - amount : 0,
    method: 'QRIS (Sakupay)',
    seller: {
      name: 'YFArch Studio',
      location: 'Probolinggo, Jawa Timur',
      whatsapp: '0821-4242-4750',
      website: 'yfarchstudio.web.id',
    },
  };
}

// Muatan verifikasi tertanam di kwitansi digital: order + token HMAC.
// Ditanam tersembunyi di PDF (metadata + teks tak kasatmata) dan sebagai
// QR di halaman kwitansi. Web memeriksa muatan ini ke server — kwitansi
// palsu/diubah tokennya ditolak karena HMAC tidak bisa dibuat tanpa secret.
function receiptPayload(order) {
  const token = receiptToken(order);
  if (!token) return null;
  return `YFRCPT1.${String(order.id || '').toUpperCase()}.${token}`;
}

function parseReceiptPayload(text) {
  const match = String(text || '').match(/YFRCPT1\.(YFE-[A-Z0-9]+-[A-Z0-9]+)\.([a-f0-9]{40})/i);
  if (!match) return null;
  return { order_id: match[1].toUpperCase(), token: match[2].toLowerCase() };
}

function rupiahText(n) {
  return `Rp${(Number(n) || 0).toLocaleString('id-ID')}`;
}

function pdfEscape(text) {
  return String(text == null ? '' : text)
    .replace(/[^\x20-\x7E]/g, '-')
    .replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

// PDF kwitansi satu halaman premium, dibuat server tanpa dependensi:
// kartu krem, kepala hitam + logo YF lime, nominal besar, cap LUNAS miring,
// tabel rincian, pita total hitam, barcode nomor kwitansi.
function receiptPdf(order) {
  const r = buildReceipt(order);
  if (!r) return null;
  const dateText = r.paid_at
    ? new Date(r.paid_at).toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta', dateStyle: 'long', timeStyle: 'short',
    }) + ' WIB'
    : '-';
  const ops = [];
  const rect = (x, y, w, h, rgb) => ops.push(`${rgb} rg ${x} ${y} ${w} ${h} re f`);
  const line = (x1, y1, x2, y2, rgb, wdt = 0.7) =>
    ops.push(`${rgb} RG ${wdt} w ${x1} ${y1} m ${x2} ${y2} l S`);
  const text = (t, x, y, size, bold, rgb = '0.07 0.07 0.07', align = 'l') => {
    const str = pdfEscape(t);
    const w = str.length * size * (bold ? 0.58 : 0.52);
    const tx = align === 'r' ? x - w : align === 'c' ? x - w / 2 : x;
    ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${rgb} rg ${tx.toFixed(1)} ${y} Td (${str}) Tj ET`);
  };
  const CREAM = '0.965 0.961 0.941', DARK = '0.043 0.043 0.047',
    LIME = '0.761 1 0.039', GRAY = '0.45 0.45 0.42', LGRAY = '0.73 0.73 0.69',
    GREEN = '0.25 0.38 0.07';
  // latar + kartu
  rect(0, 0, 595, 842, CREAM);
  rect(42, 52, 511, 738, '1 1 1');
  rect(42, 788, 511, 3, LIME);
  // kepala hitam
  rect(42, 688, 511, 100, DARK);
  rect(68, 716, 48, 48, LIME);
  text('YF', 92, 733, 22, true, DARK, 'c');
  text('YFArch Studio', 132, 744, 21, true, '0.965 0.961 0.941');
  text('Probolinggo, Jawa Timur', 132, 726, 10, false, LGRAY);
  text('WhatsApp 0821-4242-4750 - yfarchstudio.web.id', 132, 712, 9, false, LGRAY);
  text('KWITANSI PEMBAYARAN', 527, 756, 9, true, LIME, 'r');
  text(r.number, 527, 738, 13, true, '1 1 1', 'r');
  text(dateText, 527, 722, 9.5, false, LGRAY, 'r');
  // nominal hero + cap LUNAS miring
  text('NOMINAL DIBAYAR', 68, 652, 9, true, GRAY);
  text(rupiahText(r.payable_amount), 68, 614, 34, true, DARK);
  text(`${r.method}  -  Status LUNAS`, 68, 594, 10.5, false, GRAY);
  const ang = -8 * Math.PI / 180, cos = Math.cos(ang).toFixed(4), sin = Math.sin(ang).toFixed(4);
  ops.push(`q ${cos} ${sin} ${(-sin).toFixed(4)} ${cos} 452 628 cm`);
  ops.push(`${GREEN} RG 2.2 w -58 -16 116 34 re S`);
  ops.push(`BT /F2 17 Tf ${GREEN} rg -42 -6 Td (L U N A S) Tj ET`);
  ops.push('Q');
  line(68, 574, 527, 574, '0.85 0.85 0.82');
  // meta dua kolom
  const meta = [
    ['PEMBELI', r.buyer_name || '-'], ['ORDER ID', r.order_id],
    ['EMAIL', r.buyer_email || '-'], ['MACHINE ID', r.machine_id || '-'],
    ['TANGGAL LUNAS', dateText], ['METODE', r.method],
  ];
  meta.forEach(([lab, val], i) => {
    const x = i % 2 === 0 ? 68 : 312;
    const y = 548 - Math.floor(i / 2) * 40;
    text(lab, x, y, 8, true, GRAY);
    text(String(val).slice(0, 42), x, y - 15, 11, true, DARK);
  });
  // rincian
  let y = 408;
  text('RINCIAN', 68, y + 14, 9, true, GRAY);
  const rows = [
    ...r.items.map((i) => [`${i.name} x${i.qty}`, rupiahText(i.price_idr), false]),
    ['Subtotal', rupiahText(r.subtotal), false],
    ...(r.voucher_discount > 0
      ? [[`Potongan voucher ${r.voucher_code || ''}`, `-${rupiahText(r.voucher_discount)}`, false]] : []),
    ['Total tagihan', rupiahText(r.amount), true],
    ...(r.unique_code > 0 ? [['Kode unik QRIS', rupiahText(r.unique_code), false]] : []),
  ];
  for (const [lab, val, bold] of rows) {
    text(lab, 68, y, 11, bold, DARK);
    text(val, 527, y, 11, bold, DARK, 'r');
    line(68, y - 8, 527, y - 8, '0.9 0.9 0.87', 0.6);
    y -= 26;
  }
  // pita total
  y -= 6;
  rect(68, y - 12, 459, 40, DARK);
  text(`Nominal dibayar (${r.method})`, 84, y + 2, 11.5, true, '0.965 0.961 0.941');
  text(rupiahText(r.payable_amount), 511, y, 15, true, LIME, 'r');
  y -= 52;
  // catatan verifikasi
  const notes = [
    'Status: LUNAS. Kwitansi ini bukti pembayaran resmi YFArch Studio.',
    'Kode verifikasi tertanam tersembunyi di berkas ini. Unggah kwitansi asli',
    'di yfarchstudio.web.id/plugins/pulihkan-kode untuk memulihkan kode',
    'aktivasi yang lupa (kode aktivasi tidak dicantumkan di kwitansi).',
  ];
  for (const n of notes) { text(n, 68, y, 9.5, false, GRAY); y -= 15; }
  // barcode dekoratif dari nomor kwitansi + nomor di bawahnya
  const seed = crypto.createHash('sha256').update(r.number).digest();
  let bx = 68;
  for (let i = 0; bx < 520; i += 1) {
    const wdt = 1 + (seed[i % seed.length] % 4);
    if (i % 2 === 0) rect(bx, 96, wdt, 34, DARK);
    bx += wdt + 2;
  }
  text(r.number, 297, 80, 9, false, GRAY, 'c');
  // Tanda tersembunyi: muatan verifikasi sebagai teks putih 1pt di pojok
  // (tidak terlihat mata, terbaca saat berkas diunggah untuk diperiksa).
  const payload = receiptPayload(order);
  if (payload) ops.push(`BT /F1 1 Tf 1 1 1 rg 4 4 Td (${pdfEscape(payload)}) Tj ET`);
  const stream = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] '
      + '/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    // Metadata dokumen ikut membawa muatan verifikasi yang sama.
    `<< /Title (Kwitansi ${pdfEscape(r.number)} - YFArch Studio) `
      + `/Author (YFArch Studio) /Creator (YFArch Store) `
      + `/Keywords (${pdfEscape(payload || '')}) `
      + `/Subject (Kwitansi pembayaran ${pdfEscape(r.order_id)} LUNAS) >>`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return Buffer.from(pdf, 'utf8');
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
  // Kwitansi otomatis terbit bersamaan dengan pelunasan.
  order.receipt_no = receiptNumber(order);
  order.receipt_issued_at = order.receipt_issued_at || order.paid_at;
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
  receiptNumber,
  receiptToken,
  validReceiptToken,
  receiptLinks,
  buildReceipt,
  receiptPayload,
  parseReceiptPayload,
  receiptPdf,
  finalizePaid,
  newOrderId,
  readJsonBody,
  readRawBody,
};

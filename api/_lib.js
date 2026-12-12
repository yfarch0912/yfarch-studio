// YFArch Studio — shared helpers for YF Builder checkout (Sakupay QRIS).
// Underscore-prefixed file: Vercel does not expose it as a route.
//
// Env yang dibutuhkan (lihat docs/SAKUPAY-API.md):
//   SAKUPAY_API_KEY, SAKUPAY_WEBHOOK_SECRET, LICENSE_SECRET,
//   PRICE_IDR, BLOB_READ_WRITE_TOKEN
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const SAKUPAY_BASE = process.env.SAKUPAY_BASE_URL || 'https://sakupay.site';

// PLACEHOLDER SANDBOX — BUKAN harga final. User belum memutuskan harga
// YF Builder; set env PRICE_IDR ke harga final sebelum go-live.
const PRICE_IDR = Number(process.env.PRICE_IDR || 10000);

const DOWNLOAD_PATH = '/downloads/YF-Builder-v2.1.0.rbz';

// Pengaman go-live: kunci live TIDAK boleh membuat tagihan sebelum harga
// final + secret lisensi + penyimpanan order permanen terpasang. Tanpa ini,
// deploy yang lupa set PRICE_IDR akan menjual di nominal placeholder sandbox,
// dan pembayaran bisa masuk tanpa lisensi/order yang bisa diterbitkan.
function checkoutConfigError(env = process.env) {
  const apiKey = String(env.SAKUPAY_API_KEY || '');
  if (!apiKey.startsWith('sk_live_')) return null;
  const price = Number(env.PRICE_IDR);
  if (!env.PRICE_IDR || !Number.isInteger(price) || price <= 0) {
    return 'PRICE_IDR harga final belum diset untuk mode live';
  }
  if (!env.LICENSE_SECRET) return 'LICENSE_SECRET belum diset untuk mode live';
  if (!env.BLOB_READ_WRITE_TOKEN) return 'BLOB_READ_WRITE_TOKEN belum diset untuk mode live';
  return null;
}

// ---------- license (must match plugin license.rb + generator) ----------
function normalize(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function licenseKey(machineId, secret) {
  if (!secret) throw new Error('LICENSE_SECRET belum diset');
  const mac = crypto
    .createHmac('sha256', secret)
    .update(`${normalize(machineId)}|yf-builder`)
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
    const res = await fetch(blob.url);
    if (!res.ok) return null;
    return res.json();
  }
  return readLocalOrders()[id] || null;
}

async function findOrderByPaymentId(paymentId) {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (token) {
    const list = await fetch(`${BLOB_API}?prefix=${encodeURIComponent('orders/')}`, {
      headers: { authorization: `Bearer ${token}`, 'x-api-version': '7' },
    });
    if (!list.ok) return null;
    const data = await list.json();
    for (const blob of data.blobs || []) {
      const res = await fetch(blob.url);
      if (!res.ok) continue;
      const order = await res.json().catch(() => null);
      if (order && order.payment_id === paymentId) return order;
    }
    return null;
  }
  return Object.values(readLocalOrders()).find((o) => o.payment_id === paymentId) || null;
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

// Tandai order lunas + terbitkan lisensi. Idempoten.
async function finalizePaid(order) {
  if (order.status === 'paid' && order.license_key) return order;
  order.status = 'paid';
  order.paid_at = order.paid_at || new Date().toISOString();
  order.license_key = licenseKey(order.machine_id, process.env.LICENSE_SECRET);
  await saveOrder(order);
  return order;
}

function newOrderId() {
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `YFB-${Date.now().toString(36).toUpperCase()}-${rand}`;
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
  PRICE_IDR,
  DOWNLOAD_PATH,
  checkoutConfigError,
  normalize,
  licenseKey,
  validMachineId,
  verifyWebhook,
  saveOrder,
  getOrder,
  findOrderByPaymentId,
  createPayment,
  getPayment,
  finalizePaid,
  newOrderId,
  readJsonBody,
  readRawBody,
};

// POST /api/webhook-sakupay — notifikasi payment.paid dari Sakupay.
// Skema signature: docs/SAKUPAY-API.md. Handler idempoten per paymentId.
const lib = require('./_lib');

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const raw = await lib.readRawBody(req);
  const ok = lib.verifyWebhook(
    process.env.SAKUPAY_WEBHOOK_SECRET,
    raw,
    req.headers['x-sakupay-signature'],
    req.headers['x-sakupay-timestamp'],
  );
  if (!ok) return res.status(401).end();

  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return res.status(400).end();
  }
  if (event.event !== 'payment.paid') return res.status(200).end();

  try {
    const paymentId = event.paymentId || event.payment_id || (event.data && event.data.id);
    const reference = event.reference || (event.data && event.data.reference);
    // Ambil order + konfirmasi ulang ke Sakupay PARALEL agar kode terbit
    // secepat mungkin (payload event tidak dirinci penuh di docs; jangan
    // percaya event saja).
    const [orderByRef, payment] = await Promise.all([
      reference ? lib.getOrder(reference) : Promise.resolve(null),
      paymentId && process.env.SAKUPAY_API_KEY
        ? lib.getPayment(paymentId) : Promise.resolve(null),
    ]);
    if (payment && payment.status !== 'paid') return res.status(200).end();
    let order = orderByRef;
    if (!order && payment && payment.reference) order = await lib.getOrder(payment.reference);
    if (!order && paymentId) order = await lib.findOrderByPaymentId(paymentId);
    if (!order) {
      console.error('webhook: order tidak ditemukan untuk payment', paymentId);
      return res.status(200).end(); // 200 agar Sakupay berhenti retry; cek manual di dashboard
    }
    await lib.finalizePaid(order);
    return res.status(200).end();
  } catch (err) {
    console.error('webhook error:', err.message);
    return res.status(500).end(); // Sakupay akan retry
  }
}

// Minta raw body (signature dihitung atas byte persis yang diterima).
handler.config = { api: { bodyParser: false } };
module.exports = handler;

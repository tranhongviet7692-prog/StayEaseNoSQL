const express = require('express');
const router = express.Router();
const { getDb } = require('../db/mongo');

router.post('/webhook', async (req, res) => {
  const db = getDb();
  const { paymentCode } = req.body;
  if (!paymentCode) return res.status(400).json({ ok: false, message: 'Thiếu paymentCode' });

  const payment = await db.collection('Payments').findOne({ PaymentCode: paymentCode });
  if (!payment) return res.status(404).json({ ok: false, message: 'Không tìm thấy giao dịch' });

  const now = new Date();
  await db.collection('Payments').updateOne({ PaymentCode: paymentCode }, { $set: { Status: 'Paid', PaidAt: now } });
  await db.collection('Bookings').updateOne(
    { BookingCode: payment.BookingCode },
    {
      $set: { Status: 'Confirmed', PaymentStatus: 'Paid', UpdatedAt: now },
      $push: {
        StatusHistory: {
          Status: 'Confirmed',
          Note: `Thanh toán thành công qua ${payment.Method} (${paymentCode}).`,
          ChangedBy: 'Webhook',
          ChangedAt: now
        }
      }
    }
  );

  res.json({ ok: true, message: 'Thanh toán thành công', paymentCode });
});

router.get('/status/:code', async (req, res) => {
  const db = getDb();
  const payment = await db.collection('Payments').findOne({ PaymentCode: req.params.code });
  if (!payment) return res.status(404).json({ ok: false });
  res.json({ ok: true, status: payment.Status });
});

module.exports = router;

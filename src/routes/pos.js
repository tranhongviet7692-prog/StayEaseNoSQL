const express = require('express');
const { Decimal128 } = require('mongodb');
const router = express.Router();
const { getDb, toNum } = require('../db/mongo');
const { requireAdmin, setFlash } = require('../middleware/auth');

router.use(requireAdmin);

router.get('/', async (req, res) => {
  const db = getDb();
  const [rooms, invoices, listings] = await Promise.all([
    db.collection('RoomUnits').find({}).toArray(),
    db.collection('WalkInInvoices').find({}).sort({ CreatedAt: -1 }).limit(20).toArray(),
    db.collection('Listings').find({ Type: 'Homestay' }).toArray()
  ]);
  res.render('pos/index', { title: 'POS Tại Quầy', rooms, invoices, listings, toNum });
});

router.post('/CreateWalkIn', async (req, res) => {
  const db = getDb();
  const { RoomCode, CustomerName, CustomerPhone, IdCardNumber, Nights, RoomCharge, PaymentMethod } = req.body;
  const nights = Math.max(1, Number(Nights) || 1);
  const charge = Number(RoomCharge) || 1000000;
  const total = nights * charge;
  const invoiceCode = 'POS-' + Date.now().toString().slice(-6);
  const room = await db.collection('RoomUnits').findOne({ RoomCode });

  await db.collection('WalkInInvoices').insertOne({
    InvoiceCode: invoiceCode,
    CustomerName,
    CustomerPhone,
    IdCardNumber: IdCardNumber || '',
    ListingId: room?.ListingId || '',
    ListingTitle: room?.ListingTitle || '',
    RoomCode,
    CheckInAt: new Date(),
    CheckOutAt: new Date(Date.now() + nights * 86400000),
    Nights: nights,
    RoomCharge: Decimal128.fromString(String(charge)),
    ExtraCharges: [],
    ExtraTotal: Decimal128.fromString('0'),
    DiscountAmount: Decimal128.fromString('0'),
    TotalAmount: Decimal128.fromString(String(total)),
    PaymentMethod: PaymentMethod || 'Cash',
    Status: 'Paid',
    StaffUsername: req.session.user.FullName,
    CreatedAt: new Date(),
    PaidAt: new Date()
  });

  setFlash(req, 'success', `Đã lập hóa đơn tại quầy ${invoiceCode}.`);
  res.redirect('/Pos');
});

module.exports = router;

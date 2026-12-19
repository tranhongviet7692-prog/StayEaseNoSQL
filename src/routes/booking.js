const express = require('express');
const { ObjectId, Decimal128 } = require('mongodb');
const router = express.Router();
const { getDb, toNum } = require('../db/mongo');
const { requireAuth, setFlash } = require('../middleware/auth');

function calculateDiscount(voucher, subTotal) {
  if (!voucher || !voucher.IsActive) return { isValid: false, discountAmount: 0, message: 'Mã ưu đãi không hợp lệ hoặc đã hết hạn.' };
  const minOrder = toNum(voucher.MinOrderAmount);
  if (subTotal < minOrder) {
    return { isValid: false, discountAmount: 0, message: `Đơn tối thiểu ${minOrder.toLocaleString('vi-VN')}đ để dùng mã này.` };
  }
  const val = toNum(voucher.DiscountValue);
  let discount = voucher.DiscountType === 'Percent'
    ? Math.round((subTotal * val) / 100)
    : val;
  const maxDisc = toNum(voucher.MaxDiscountAmount);
  if (maxDisc > 0) discount = Math.min(discount, maxDisc);
  return { isValid: true, discountAmount: discount, message: `Áp dụng thành công: giảm ${discount.toLocaleString('vi-VN')}đ.` };
}

router.get('/Booking/Cart', async (req, res) => {
  const db = getDb();
  const activeVouchers = await db.collection('Vouchers').find({ IsActive: true }).toArray();
  res.render('booking/cart', { title: 'Giỏ hàng của bạn', activeVouchers });
});

router.get('/Booking/ValidateVoucher', async (req, res) => {
  const db = getDb();
  const code = (req.query.code || '').trim().toUpperCase();
  const subTotal = Number(req.query.subTotal) || 0;
  const voucher = await db.collection('Vouchers').findOne({ Code: code });
  res.json(calculateDiscount(voucher, subTotal));
});

router.get('/Booking/AvailableVouchers', async (req, res) => {
  const db = getDb();
  const subTotal = Number(req.query.subTotal) || 0;
  const vouchers = await db.collection('Vouchers').find({ IsActive: true }).toArray();
  const list = vouchers.map(v => {
    const chk = calculateDiscount(v, subTotal);
    const minOrder = toNum(v.MinOrderAmount);
    const val = toNum(v.DiscountValue);
    const discountLabel = v.DiscountType === 'Percent'
      ? `Giảm ${val}%`
      : `Giảm ${val.toLocaleString('vi-VN')}đ`;
    return {
      code: v.Code,
      title: v.Title || discountLabel,
      discountLabel,
      minOrderAmount: minOrder,
      isEligible: chk.isValid,
      discountAmount: chk.discountAmount,
      message: chk.message
    };
  });
  res.json({ vouchers: list });
});

router.get('/Booking/Checkout', requireAuth, (req, res) => {
  res.render('booking/checkout', { title: 'Xác nhận đặt dịch vụ', formError: null });
});

router.post('/Booking/Checkout', requireAuth, async (req, res) => {
  const db = getDb();
  let cartItems = [];
  try {
    cartItems = JSON.parse(req.body.CartItemsJson || '[]');
  } catch {
    cartItems = [];
  }
  if (!cartItems.length) {
    return res.render('booking/checkout', { title: 'Xác nhận đặt dịch vụ', formError: 'Giỏ hàng đang trống.' });
  }

  for (const it of cartItems) {
    if ((it.listingType || 'Homestay') === 'Homestay') {
      const s = new Date(it.checkInDate);
      const e = new Date(it.checkOutDate);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e <= s) {
        return res.render('booking/checkout', { title: 'Xác nhận đặt dịch vụ', formError: 'Ngày trả phòng phải sau ngày nhận phòng.' });
      }
    }
  }

  const items = cartItems.map(it => {
    const start = new Date(it.checkInDate);
    const end = new Date(it.checkOutDate || it.checkInDate);
    const nightsOrDays = it.listingType === 'Tour'
      ? (Number(it.guestsCount) || 1)
      : Math.max(1, Math.round((end - start) / 86400000));
    const unitPrice = Number(it.unitPrice) || 0;
    const subTotal = unitPrice * nightsOrDays;
    return {
      ListingId: it.listingId,
      ListingTitle: it.listingTitle,
      ListingType: it.listingType || 'Homestay',
      ImageUrl: it.imageUrl || '',
      RoomCode: it.roomCode || null,
      CheckInDate: start,
      CheckOutDate: end,
      NightsOrDays: nightsOrDays,
      GuestsCount: Number(it.guestsCount) || 1,
      UnitPrice: Decimal128.fromString(String(unitPrice)),
      SubTotal: Decimal128.fromString(String(subTotal))
    };
  });

  const subTotalAmount = items.reduce((s, x) => s + toNum(x.SubTotal), 0);
  const paymentMethod = req.body.PaymentMethod || 'VietQR';
  const isCod = paymentMethod === 'COD';
  const voucherCode = isCod ? '' : (req.body.VoucherCode || '').trim().toUpperCase();
  let discountAmount = 0;
  if (!isCod && voucherCode) {
    const v = await db.collection('Vouchers').findOne({ Code: voucherCode });
    const chk = calculateDiscount(v, subTotalAmount);
    if (chk.isValid) discountAmount = chk.discountAmount;
  }
  const totalAmount = Math.max(0, subTotalAmount - discountAmount);
  const bookingCode = 'VJ-' + Date.now().toString().slice(-6);
  const paymentCode = 'PAY-' + Date.now().toString().slice(-6);
  const depositAmount = isCod ? Math.round(totalAmount * 0.3) : totalAmount;
  const now = new Date();

  const bookingDoc = {
    BookingCode: bookingCode,
    AccountId: req.session.user._id,
    CustomerName: req.body.CustomerName || req.session.user.FullName,
    CustomerEmail: req.body.CustomerEmail || req.session.user.Email,
    CustomerPhone: req.body.CustomerPhone || req.session.user.Phone,
    Items: items,
    StatusHistory: [{
      Status: 'Pending',
      Note: isCod
        ? 'Đơn hàng COD được khởi tạo (cần đặt cọc 30%).'
        : 'Đơn hàng được khởi tạo từ hệ thống đặt phòng.',
      ChangedBy: req.session.user.FullName,
      ChangedAt: now
    }],
    VoucherCode: voucherCode || null,
    SubTotalAmount: Decimal128.fromString(String(subTotalAmount)),
    DiscountAmount: Decimal128.fromString(String(discountAmount)),
    TotalAmount: Decimal128.fromString(String(totalAmount)),
    DepositAmount: Decimal128.fromString(String(depositAmount)),
    Status: 'Pending',
    PaymentMethod: paymentMethod,
    PaymentStatus: 'Pending',
    SpecialRequests: req.body.SpecialRequests || '',
    CreatedAt: now,
    UpdatedAt: now
  };

  const bRes = await db.collection('Bookings').insertOne(bookingDoc);
  let qrUrl = '';
  if (paymentMethod === 'VietQR' || paymentMethod === 'COD') {
    qrUrl = `https://img.vietqr.io/image/MB-0393585097-compact2.png?amount=${depositAmount}&addInfo=${paymentCode}&accountName=TRAN%20HONG%20VIET`;
  } else if (paymentMethod === 'MoMo') {
    const momoData = encodeURIComponent(`2|99|0393585097|TRAN HONG VIET||0|0|${depositAmount}|${paymentCode}|transfer_myqr`);
    qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&ecc=H&margin=4&color=1f2937&data=${momoData}`;
  } else if (paymentMethod === 'VNPay') {
    const vnpayData = encodeURIComponent(`VNPAYQR|0393585097|TRAN HONG VIET|${depositAmount}|${paymentCode}`);
    qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&ecc=H&margin=4&color=005baa&data=${vnpayData}`;
  }

  const pRes = await db.collection('Payments').insertOne({
    PaymentCode: paymentCode,
    BookingId: bRes.insertedId.toString(),
    BookingCode: bookingCode,
    Method: paymentMethod,
    Amount: Decimal128.fromString(String(depositAmount)),
    Status: 'Pending',
    QrImageUrl: qrUrl,
    CreatedAt: now
  });

  await db.collection('Bookings').updateOne({ _id: bRes.insertedId }, { $set: { PaymentId: pRes.insertedId.toString() } });
  res.redirect('/Booking/Detail/' + bRes.insertedId.toString() + '?clearCart=1');
});

router.get('/Booking/Detail/:id', requireAuth, async (req, res) => {
  const db = getDb();
  let booking;
  try {
    booking = await db.collection('Bookings').findOne({ _id: new ObjectId(req.params.id) });
  } catch {
    booking = null;
  }
  if (!booking) return res.status(404).send('Không tìm thấy đơn đặt.');
  const payment = await db.collection('Payments').findOne({ BookingCode: booking.BookingCode });
  res.render('booking/success', {
    title: `Đơn đặt ${booking.BookingCode}`,
    b: booking,
    p: payment,
    clearCart: req.query.clearCart === '1',
    toNum
  });
});

router.get('/Booking/MyBookings', requireAuth, async (req, res) => {
  const db = getDb();
  const bookings = await db.collection('Bookings').find({
    $or: [{ AccountId: req.session.user._id }, { CustomerEmail: req.session.user.Email }]
  }).sort({ CreatedAt: -1 }).toArray();
  res.render('booking/myBookings', { title: 'Đơn đặt của tôi', bookings, toNum });
});

router.post('/Booking/Cancel', requireAuth, async (req, res) => {
  const db = getDb();
  const id = req.body.id;
  await db.collection('Bookings').updateOne(
    { _id: new ObjectId(id) },
    {
      $set: { Status: 'Cancelled', PaymentStatus: 'Cancelled', UpdatedAt: new Date() },
      $push: {
        StatusHistory: { Status: 'Cancelled', Note: 'Khách hàng hủy đơn.', ChangedBy: req.session.user.FullName, ChangedAt: new Date() }
      }
    }
  );
  setFlash(req, 'success', 'Đã hủy đơn đặt phòng.');
  res.redirect('/Booking/MyBookings');
});

module.exports = router;

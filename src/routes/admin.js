const express = require('express');
const { ObjectId, Decimal128 } = require('mongodb');
const router = express.Router();
const { getDb, toNum } = require('../db/mongo');
const { requireAdmin, setFlash } = require('../middleware/auth');

router.use(requireAdmin);

router.get('/', async (req, res) => {
  const db = getDb();
  const [bookings, invoices, listingsCount, activeRoomsCount, openSupportCount] = await Promise.all([
    db.collection('Bookings').find({}).sort({ CreatedAt: -1 }).toArray(),
    db.collection('WalkInInvoices').find({}).toArray(),
    db.collection('Listings').countDocuments({ IsActive: { $ne: false } }),
    db.collection('RoomUnits').countDocuments({ Status: 'Active' }),
    db.collection('SupportConversations').countDocuments({ Status: { $ne: 'Closed' } })
  ]);

  const paidBookings = bookings.filter(b => b.PaymentStatus === 'Paid' || b.Status === 'Confirmed' || b.Status === 'Completed');
  const totalOnlineRevenue = paidBookings.reduce((s, b) => s + toNum(b.TotalAmount), 0);
  const totalPosRevenue = invoices.reduce((s, i) => s + toNum(i.TotalAmount), 0);
  const totalCombinedRevenue = totalOnlineRevenue + totalPosRevenue;

  const dailyMap = new Map();
  paidBookings.forEach(b => {
    const d = new Date(b.CreatedAt).toISOString().slice(0, 10);
    if (!dailyMap.has(d)) dailyMap.set(d, { date: d, online: 0, pos: 0 });
    dailyMap.get(d).online += toNum(b.TotalAmount);
  });
  invoices.forEach(i => {
    const d = new Date(i.CreatedAt).toISOString().slice(0, 10);
    if (!dailyMap.has(d)) dailyMap.set(d, { date: d, online: 0, pos: 0 });
    dailyMap.get(d).pos += toNum(i.TotalAmount);
  });
  const dailyRevenueStats = [...dailyMap.values()].sort((a, b) => a.date.localeCompare(b.date));

  const topMap = new Map();
  bookings.forEach(b => {
    (b.Items || []).forEach(it => {
      topMap.set(it.ListingTitle, (topMap.get(it.ListingTitle) || 0) + 1);
    });
  });
  const topListings = [...topMap.entries()].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count).slice(0, 5);

  res.render('admin/index', {
    title: 'Dashboard Thống Kê (MongoDB Aggregation Pipeline)',
    totalCombinedRevenue,
    totalOnlineRevenue,
    totalPosRevenue,
    totalBookingsCount: bookings.length,
    totalPosInvoicesCount: invoices.length,
    totalListingsCount: listingsCount,
    activeRoomsCount,
    openSupportCount,
    recentBookings: bookings.slice(0, 6),
    dailyRevenueStats,
    topListings,
    toNum
  });
});

router.get('/Listings', async (req, res) => {
  const db = getDb();
  const listings = await db.collection('Listings').find({}).sort({ CreatedAt: -1 }).toArray();
  res.render('admin/listings', { title: 'Homestay & Tour', listings, toNum });
});

router.post('/Listings/Create', async (req, res) => {
  const db = getDb();
  const { Type, Title, Location, Address, PricePerUnit, ShortDescription, ImageUrl } = req.body;
  await db.collection('Listings').insertOne({
    Type: Type || 'Homestay',
    Title,
    Slug: (Title || '').toLowerCase().replace(/\s+/g, '-'),
    Location,
    Address: Address || Location,
    ShortDescription: ShortDescription || '',
    Description: ShortDescription || '',
    PricePerUnit: Decimal128.fromString(String(Number(PricePerUnit) || 500000)),
    ImageUrl: ImageUrl || 'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?w=900',
    GalleryUrls: [],
    Rating: 5.0,
    ReviewCount: 0,
    IsFeatured: true,
    IsActive: true,
    CreatedAt: new Date()
  });
  setFlash(req, 'success', 'Đã thêm dịch vụ mới.');
  res.redirect('/Admin/Listings');
});

router.post('/Listings/Delete/:id', async (req, res) => {
  const db = getDb();
  await db.collection('Listings').deleteOne({ _id: new ObjectId(req.params.id) });
  setFlash(req, 'success', 'Đã xóa dịch vụ.');
  res.redirect('/Admin/Listings');
});

router.get('/Rooms', async (req, res) => {
  const db = getDb();
  const [rooms, listings] = await Promise.all([
    db.collection('RoomUnits').find({}).toArray(),
    db.collection('Listings').find({ Type: 'Homestay' }).toArray()
  ]);
  res.render('admin/rooms', { title: 'Phòng & Lịch trống', rooms, listings });
});

router.post('/Rooms/Create', async (req, res) => {
  const db = getDb();
  const { ListingId, RoomCode, Floor } = req.body;
  const listing = await db.collection('Listings').findOne({ _id: new ObjectId(ListingId) });
  await db.collection('RoomUnits').insertOne({
    ListingId,
    ListingTitle: listing?.Title || '',
    RoomCode: (RoomCode || '').trim().toUpperCase(),
    Floor: Floor || 'Tầng 1',
    Status: 'Active',
    CreatedAt: new Date()
  });
  setFlash(req, 'success', 'Đã thêm phòng mới.');
  res.redirect('/Admin/Rooms');
});

router.get('/Bookings', async (req, res) => {
  const db = getDb();
  const bookings = await db.collection('Bookings').find({}).sort({ CreatedAt: -1 }).toArray();
  res.render('admin/bookings', { title: 'Đơn Online', bookings, toNum });
});

router.post('/Bookings/Confirm/:code', async (req, res) => {
  const db = getDb();
  await db.collection('Bookings').updateOne(
    { BookingCode: req.params.code },
    { $set: { Status: 'Confirmed', PaymentStatus: 'Paid', UpdatedAt: new Date() } }
  );
  await db.collection('Payments').updateOne({ BookingCode: req.params.code }, { $set: { Status: 'Paid' } });
  setFlash(req, 'success', `Đã xác nhận đơn ${req.params.code}.`);
  res.redirect('/Admin/Bookings');
});

router.get('/Payments', async (req, res) => {
  const db = getDb();
  const payments = await db.collection('Payments').find({}).sort({ CreatedAt: -1 }).toArray();
  res.render('admin/payments', { title: 'Thanh toán', payments, toNum });
});

router.get('/Vouchers', async (req, res) => {
  const db = getDb();
  const vouchers = await db.collection('Vouchers').find({}).toArray();
  res.render('admin/vouchers', { title: 'Voucher', vouchers, toNum });
});

router.post('/Vouchers/Create', async (req, res) => {
  const db = getDb();
  const { Code, Title, DiscountType, DiscountValue, MinOrderAmount } = req.body;
  await db.collection('Vouchers').insertOne({
    Code: (Code || '').trim().toUpperCase(),
    Title: Title || 'Ưu đãi mới',
    DiscountType: DiscountType || 'Percent',
    DiscountValue: Decimal128.fromString(String(Number(DiscountValue) || 10)),
    MinOrderAmount: Decimal128.fromString(String(Number(MinOrderAmount) || 0)),
    IsActive: true,
    ValidFrom: new Date(),
    ValidTo: new Date(Date.now() + 90 * 86400000)
  });
  setFlash(req, 'success', 'Đã tạo mã ưu đãi.');
  res.redirect('/Admin/Vouchers');
});

router.get('/Content', async (req, res) => {
  const db = getDb();
  const [banners, news] = await Promise.all([
    db.collection('Banners').find({}).sort({ DisplayOrder: 1 }).toArray(),
    db.collection('News').find({}).sort({ PublishedAt: -1 }).toArray()
  ]);
  res.render('admin/content', { title: 'Tin tức & Banner', banners, news });
});

router.get('/Support', async (req, res) => {
  const db = getDb();
  const conversations = await db.collection('SupportConversations').find({}).sort({ UpdatedAt: -1 }).toArray();
  res.render('admin/support', { title: 'Hộp thư hỗ trợ', conversations });
});

router.post('/Support/Reply', async (req, res) => {
  const db = getDb();
  const { conversationId, content } = req.body;
  await db.collection('SupportConversations').updateOne(
    { _id: new ObjectId(conversationId) },
    {
      $push: {
        Messages: { SenderName: req.session.user.FullName, SenderRole: 'Admin', Content: content, SentAt: new Date() }
      },
      $set: { Status: 'Replied', UpdatedAt: new Date() }
    }
  );
  res.redirect('/Admin/Support');
});

router.get('/Accounts', async (req, res) => {
  const db = getDb();
  const accounts = await db.collection('Accounts').find({}).sort({ CreatedAt: -1 }).toArray();
  res.render('admin/accounts', { title: 'Tài khoản', accounts });
});

module.exports = router;

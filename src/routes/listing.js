const express = require('express');
const { ObjectId } = require('mongodb');
const router = express.Router();
const { getDb, toNum } = require('../db/mongo');
const { requireAuth, setFlash } = require('../middleware/auth');

function getDateRange(checkInStr, checkOutStr) {
  const dates = [];
  const start = new Date(checkInStr);
  const end = new Date(checkOutStr);
  for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
    dates.push(d.toISOString().slice(0, 10));
  }
  if (dates.length === 0) dates.push(start.toISOString().slice(0, 10));
  return dates;
}

router.get('/Listing', async (req, res) => {
  const db = getDb();
  const keyword = (req.query.keyword || req.query.q || '').trim();
  const location = (req.query.location || '').trim();
  const type = (req.query.type || '').trim();
  const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
  const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
  const sortBy = req.query.sortBy || 'featured';
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = 9;

  const allActive = await db.collection('Listings').find({ IsActive: { $ne: false } }).toArray();
  const availableLocations = [...new Set(allActive.map(x => x.Location).filter(Boolean))];

  let filtered = allActive.filter(x => {
    if (keyword) {
      const kw = keyword.toLowerCase();
      const hit = (x.Title || '').toLowerCase().includes(kw) ||
                  (x.Location || '').toLowerCase().includes(kw) ||
                  (x.ShortDescription || '').toLowerCase().includes(kw) ||
                  (x.Description || '').toLowerCase().includes(kw);
      if (!hit) return false;
    }
    if (location && x.Location !== location) return false;
    if (type && x.Type !== type) return false;
    const price = toNum(x.PricePerUnit);
    if (minPrice !== null && !Number.isNaN(minPrice) && price < minPrice) return false;
    if (maxPrice !== null && !Number.isNaN(maxPrice) && price > maxPrice) return false;
    return true;
  });

  if (sortBy === 'price_asc') filtered.sort((a, b) => toNum(a.PricePerUnit) - toNum(b.PricePerUnit));
  else if (sortBy === 'price_desc') filtered.sort((a, b) => toNum(b.PricePerUnit) - toNum(a.PricePerUnit));
  else if (sortBy === 'rating') filtered.sort((a, b) => (b.Rating || 0) - (a.Rating || 0));
  else filtered.sort((a, b) => Number(!!b.IsFeatured) - Number(!!a.IsFeatured));

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const listings = filtered.slice((page - 1) * pageSize, page * pageSize);

  res.render('listing/index', {
    title: 'Homestay & Tour trải nghiệm',
    listings,
    availableLocations,
    keyword,
    location,
    type,
    minPrice: req.query.minPrice || '',
    maxPrice: req.query.maxPrice || '',
    sortBy,
    page,
    pageSize,
    totalCount,
    totalPages,
    toNum
  });
});

async function getRoomAvailabilities(db, listingId, checkIn, checkOut) {
  const units = await db.collection('RoomUnits').find({
    $or: [{ ListingId: listingId }, { ListingId: new ObjectId(listingId) }]
  }).toArray();
  const dates = getDateRange(checkIn, checkOut);
  const availDocs = await db.collection('RoomAvailability').find({
    RoomCode: { $in: units.map(u => u.RoomCode) },
    Date: { $in: dates },
    Status: { $in: ['Locked', 'Booked'] }
  }).toArray();
  const busySet = new Set(availDocs.map(a => a.RoomCode));

  return units.map(u => {
    const isMaint = u.Status !== 'Active';
    const isBusy = busySet.has(u.RoomCode);
    const isAvailable = !isMaint && !isBusy;
    return {
      roomCode: u.RoomCode,
      floor: u.Floor || 'Tầng 1',
      isAvailable,
      statusLabel: isMaint ? 'Bảo trì' : isBusy ? 'Đã đặt' : 'Còn trống'
    };
  });
}

router.get('/Listing/CheckAvailability', async (req, res) => {
  const db = getDb();
  const { listingId, checkIn, checkOut } = req.query;
  const rooms = await getRoomAvailabilities(db, listingId, checkIn, checkOut);
  res.json({ rooms });
});

router.get('/Listing/Detail/:id', async (req, res) => {
  const db = getDb();
  let listing;
  try {
    listing = await db.collection('Listings').findOne({ _id: new ObjectId(req.params.id) });
  } catch {
    listing = null;
  }
  if (!listing) return res.status(404).send('Không tìm thấy chỗ nghỉ.');

  const today = new Date();
  const tomorrow = new Date(today.getTime() + 86400000);
  const checkInStr = today.toISOString().slice(0, 10);
  const checkOutStr = tomorrow.toISOString().slice(0, 10);

  const [reviews, roomAvailabilities] = await Promise.all([
    db.collection('Reviews').find({ ListingId: req.params.id }).sort({ CreatedAt: -1 }).toArray(),
    listing.Type === 'Homestay' ? getRoomAvailabilities(db, req.params.id, checkInStr, checkOutStr) : Promise.resolve([])
  ]);

  res.render('listing/detail', {
    title: listing.Title,
    item: listing,
    reviews,
    roomAvailabilities,
    checkInStr,
    checkOutStr,
    toNum
  });
});

router.post('/Listing/AddReview', requireAuth, async (req, res) => {
  const db = getDb();
  const { listingId, rating, comment } = req.body;
  await db.collection('Reviews').insertOne({
    ListingId: listingId,
    AccountId: req.session.user._id,
    CustomerName: req.session.user.FullName,
    Rating: Number(rating) || 5,
    Comment: comment || '',
    CreatedAt: new Date()
  });
  setFlash(req, 'success', 'Cảm ơn bạn đã gửi đánh giá!');
  res.redirect('/Listing/Detail/' + listingId);
});

module.exports = router;

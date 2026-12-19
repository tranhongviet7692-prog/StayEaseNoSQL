const express = require('express');
const { ObjectId } = require('mongodb');
const router = express.Router();
const { getDb, toNum } = require('../db/mongo');
const { setFlash } = require('../middleware/auth');

router.get('/', async (req, res) => {
  const db = getDb();
  const [banners, allListings, activeVouchers, latestNews] = await Promise.all([
    db.collection('Banners').find({ IsActive: { $ne: false } }).sort({ DisplayOrder: 1 }).toArray(),
    db.collection('Listings').find({ IsActive: { $ne: false } }).toArray(),
    db.collection('Vouchers').find({ IsActive: true }).toArray(),
    db.collection('News').find({ IsPublished: { $ne: false } }).sort({ PublishedAt: -1 }).limit(2).toArray()
  ]);

  const locations = [...new Set(allListings.map(x => x.Location).filter(Boolean))];
  const featuredHomestays = allListings.filter(x => x.Type === 'Homestay').slice(0, 4);
  const featuredTours = allListings.filter(x => x.Type === 'Tour').slice(0, 4);

  res.render('home/index', {
    title: 'Trang chủ',
    banners,
    locations,
    activeVouchers,
    featuredHomestays,
    featuredTours,
    latestNews,
    toNum
  });
});

router.get('/Home/News', async (req, res) => {
  const db = getDb();
  const news = await db.collection('News').find({ IsPublished: { $ne: false } }).sort({ PublishedAt: -1 }).toArray();
  let selectedArticle = null;
  if (req.query.id) {
    try {
      selectedArticle = await db.collection('News').findOne({ _id: new ObjectId(req.query.id) });
    } catch {}
  }
  res.render('home/news', { title: 'Cẩm nang du lịch', news, selectedArticle });
});

router.get('/Home/Support', async (req, res) => {
  const db = getDb();
  const conversations = req.session?.user
    ? await db.collection('SupportConversations').find({ CustomerEmail: req.session.user.Email }).sort({ UpdatedAt: -1 }).toArray()
    : [];
  res.render('home/support', { title: 'Hỗ trợ khách hàng', conversations });
});

router.post('/Home/CreateSupport', async (req, res) => {
  const db = getDb();
  const { customerName, customerEmail, subject, message } = req.body;
  const now = new Date();
  await db.collection('SupportConversations').insertOne({
    AccountId: req.session?.user?._id || null,
    CustomerName: customerName,
    CustomerEmail: (customerEmail || '').trim().toLowerCase(),
    Subject: subject,
    Status: 'Open',
    Messages: [{
      SenderName: customerName,
      SenderRole: 'User',
      Content: message,
      SentAt: now
    }],
    CreatedAt: now,
    UpdatedAt: now
  });
  setFlash(req, 'success', 'Đã gửi yêu cầu hỗ trợ đến đội ngũ VJhill!');
  res.redirect('/Home/Support');
});

router.post('/Home/ReplySupport', async (req, res) => {
  const db = getDb();
  const { conversationId, content } = req.body;
  await db.collection('SupportConversations').updateOne(
    { _id: new ObjectId(conversationId) },
    {
      $push: {
        Messages: {
          SenderName: req.session?.user?.FullName || 'Khách hàng',
          SenderRole: 'User',
          Content: content,
          SentAt: new Date()
        }
      },
      $set: { UpdatedAt: new Date(), Status: 'Open' }
    }
  );
  res.redirect('/Home/Support');
});

module.exports = router;

const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const { getDb, verifyPassword } = require('../db/mongo');
const { setFlash } = require('../middleware/auth');

router.get('/Account/Login', (req, res) => {
  if (req.session?.user) return res.redirect('/');
  res.render('account/login', { title: 'Đăng nhập', formError: null, returnUrl: req.query.returnUrl || '' });
});

router.post('/Account/Login', async (req, res) => {
  const { Email, Password, ReturnUrl } = req.body;
  const db = getDb();
  const emailNorm = (Email || '').trim().toLowerCase();
  const user = await db.collection('Accounts').findOne({ Email: emailNorm });
  if (!user || !verifyPassword(Password || '', user.PasswordHash)) {
    return res.render('account/login', { title: 'Đăng nhập', formError: 'Email hoặc mật khẩu không chính xác.', returnUrl: ReturnUrl || '' });
  }
  if (user.IsLocked) {
    return res.render('account/login', { title: 'Đăng nhập', formError: 'Tài khoản này đang bị khóa.', returnUrl: ReturnUrl || '' });
  }
  await db.collection('Accounts').updateOne({ _id: user._id }, { $set: { LastLoginAt: new Date() } });
  req.session.user = {
    _id: user._id.toString(),
    Email: user.Email,
    FullName: user.FullName,
    Phone: user.Phone || '',
    Role: user.Role
  };
  if (ReturnUrl && ReturnUrl.startsWith('/')) return res.redirect(ReturnUrl);
  if (user.Role === 'Admin') return res.redirect('/Admin');
  res.redirect('/');
});

router.get('/Account/Register', (req, res) => {
  if (req.session?.user) return res.redirect('/');
  res.render('account/register', { title: 'Đăng ký tài khoản', formError: null });
});

router.post('/Account/Register', async (req, res) => {
  const { FullName, Email, Phone, Password, ConfirmPassword } = req.body;
  if (Password !== ConfirmPassword) {
    return res.render('account/register', { title: 'Đăng ký tài khoản', formError: 'Mật khẩu xác nhận không khớp.' });
  }
  const db = getDb();
  const normalizedEmail = (Email || '').trim().toLowerCase();
  const exists = await db.collection('Accounts').findOne({ Email: normalizedEmail });
  if (exists) {
    return res.render('account/register', { title: 'Đăng ký tài khoản', formError: 'Email này đã được đăng ký.' });
  }
  const PasswordHash = await bcrypt.hash(Password || '123456', 10);
  const result = await db.collection('Accounts').insertOne({
    FullName,
    Email: normalizedEmail,
    Phone,
    PasswordHash,
    Role: 'User',
    IsLocked: false,
    FailedLoginCount: 0,
    CreatedAt: new Date()
  });
  req.session.user = {
    _id: result.insertedId.toString(),
    Email: normalizedEmail,
    FullName,
    Phone,
    Role: 'User'
  };
  setFlash(req, 'success', 'Đăng ký tài khoản VJhill thành công!');
  res.redirect('/');
});

router.post('/Account/Logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

router.get('/Account/Logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

module.exports = router;

function attachLocals(req, res, next) {
  res.locals.user = req.session?.user || null;
  res.locals.currentPath = req.path || '/';
  res.locals.success = req.session?.flash?.success || null;
  res.locals.error = req.session?.flash?.error || null;
  if (req.session?.flash) delete req.session.flash;
  next();
}

function setFlash(req, type, msg) {
  req.session.flash = req.session.flash || {};
  req.session.flash[type] = msg;
}

function requireAuth(req, res, next) {
  if (!req.session?.user) {
    return res.redirect('/Account/Login?returnUrl=' + encodeURIComponent(req.originalUrl));
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session?.user) {
    return res.redirect('/Account/Login?returnUrl=' + encodeURIComponent(req.originalUrl));
  }
  if (req.session.user.Role !== 'Admin') {
    return res.status(403).render('account/accessDenied', { title: 'Không có quyền truy cập' });
  }
  next();
}

module.exports = { attachLocals, setFlash, requireAuth, requireAdmin };

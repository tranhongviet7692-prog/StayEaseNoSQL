require('dotenv').config();
const path = require('path');
const { exec } = require('child_process');
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const { connectMongo } = require('./src/db/mongo');
const { attachLocals } = require('./src/middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(session({
  secret: process.env.SESSION_SECRET || 'stayease-nosql-secret-key',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));
app.use(express.static(path.join(__dirname, 'public')));
app.use(attachLocals);

app.use('/', require('./src/routes/home'));
app.use('/', require('./src/routes/account'));
app.use('/', require('./src/routes/listing'));
app.use('/', require('./src/routes/booking'));
app.use('/Admin', require('./src/routes/admin'));
app.use('/Pos', require('./src/routes/pos'));
app.use('/api/payments', require('./src/routes/paymentsApi'));

connectMongo()
  .then(() => {
    const url = `http://localhost:${PORT}`;
    const server = app.listen(PORT, () => {
      console.log(`StayEaseNoSQL (Node.js) dang chay tai ${url}`);
      if (process.platform === 'win32' && !process.env.NO_OPEN) {
        exec(`start "" "${url}"`);
      }
    });
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`Port ${PORT} dang chay san, mo trinh duyet tai ${url}`);
        if (process.platform === 'win32' && !process.env.NO_OPEN) {
          exec(`start "" "${url}"`);
        }
      } else {
        throw err;
      }
    });
  })
  .catch((err) => {
    console.error('Loi ket noi MongoDB:', err);
    process.exit(1);
  });

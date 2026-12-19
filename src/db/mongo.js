const { MongoClient } = require('mongodb');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017';
const DB_NAME = process.env.DB_NAME || 'VJhill';

let client;
let db;

function toNum(val, fallback = 0) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  if (typeof val === 'object' && typeof val.toString === 'function') {
    const n = Number(val.toString());
    return Number.isFinite(n) ? n : fallback;
  }
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !password) return false;
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compareSync(password, storedHash);
  }
  // Support ASP.NET Core Identity PasswordHasher v3 format
  try {
    const buf = Buffer.from(storedHash, 'base64');
    if (buf[0] !== 0x01 || buf.length < 13) return false;
    const prf = buf.readUInt32BE(1);
    const iterCount = buf.readUInt32BE(5);
    const saltLength = buf.readUInt32BE(9);
    const salt = buf.subarray(13, 13 + saltLength);
    const expectedSubkey = buf.subarray(13 + saltLength);
    const algo = prf === 0 ? 'sha1' : prf === 1 ? 'sha256' : 'sha512';
    const derived = crypto.pbkdf2Sync(password, salt, iterCount, expectedSubkey.length, algo);
    return crypto.timingSafeEqual(derived, expectedSubkey);
  } catch {
    return false;
  }
}

async function connectMongo() {
  if (db) return db;
  client = new MongoClient(MONGO_URI);
  await client.connect();
  db = client.db(DB_NAME);
  await ensureIndexes(db);
  return db;
}

function getDb() {
  if (!db) throw new Error('MongoDB chưa được kết nối.');
  return db;
}

async function safeCreateIndex(col, keys, options = {}) {
  try {
    await col.createIndex(keys, options);
  } catch (err) {
    if (err.code !== 85 && err.code !== 86) throw err;
  }
}

async function ensureIndexes(database) {
  await safeCreateIndex(database.collection('Listings'), { Title: 'text', Location: 'text', Description: 'text' });
  await safeCreateIndex(database.collection('RoomUnits'), { RoomCode: 1 }, { unique: true });
  await safeCreateIndex(database.collection('RoomAvailability'), { RoomCode: 1, Date: 1 }, { unique: true });
  await safeCreateIndex(database.collection('Accounts'), { Email: 1 }, { unique: true });
  await safeCreateIndex(database.collection('Vouchers'), { Code: 1 }, { unique: true });
  await safeCreateIndex(database.collection('Bookings'), { BookingCode: 1 }, { unique: true });
  await safeCreateIndex(database.collection('Payments'), { PaymentCode: 1 }, { unique: true });
}

module.exports = { connectMongo, getDb, toNum, verifyPassword };

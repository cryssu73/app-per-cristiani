// App per Cristiani — hosted version (Node + Express + SQLite)
// Shared persistent storage: every visitor sees the same published content.
// First registered user becomes admin. Members never see who the admin is.
// Romanian interface. No external AI key needed for fishing (local verse list).
'use strict';
const fs = require('fs');
const path = require('path');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DATA_DIR = path.join(__dirname, 'data');
// Uploads live INSIDE the data dir, so a single Railway volume mounted on
// /app/data persists both the database and the MP3s. Railway allows only
// one volume per service, so uploads cannot have their own /app/uploads volume.
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
// Move any MP3s uploaded before this change from the old uploads/ folder.
try {
  const oldDir = path.join(__dirname, 'uploads');
  if (fs.existsSync(oldDir)) {
    for (const f of fs.readdirSync(oldDir)) {
      const src = path.join(oldDir, f), dst = path.join(UPLOAD_DIR, f);
      if (fs.statSync(src).isFile() && !fs.existsSync(dst)) fs.renameSync(src, dst);
    }
  }
} catch {}

const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec(`PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member', active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS verses (
  id INTEGER PRIMARY KEY AUTOINCREMENT, reference TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prayers (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prayer_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, author TEXT NOT NULL,
  text TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
  prayed_count INTEGER NOT NULL DEFAULT 0,
  anonymous INTEGER NOT NULL DEFAULT 0,
  approved INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, author TEXT NOT NULL,
  text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, date TEXT NOT NULL,
  description TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS music (
  id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, filename TEXT NOT NULL,
  uploaded_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS reading_progress (
  user_id INTEGER NOT NULL, book TEXT NOT NULL, chapter INTEGER NOT NULL,
  done INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, book, chapter));
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY, value TEXT NOT NULL);`);

// ---- Seed data (Cornilescu verses, guided prayers) ----
const VERSES = [
  ['Ioan 3:16', 'Fiindcă atât de mult a iubit Dumnezeu lumea, că a dat pe singurul Lui Fiu, pentru ca oricine crede în El să nu piară, ci să aibă viaţa veşnică.'],
  ['Psalmul 23:1', 'Domnul este Păstorul meu: nu voi duce lipsă de nimic.'],
  ['Psalmul 46:2', 'Dumnezeu este adăpostul şi sprijinul nostru, un ajutor care nu lipseşte niciodată în nevoi.'],
  ['Matei 5:9', 'Ferice de cei împăciuitori, căci ei vor fi chemaţi fii ai lui Dumnezeu!'],
  ['Luca 5:5', 'Simon I-a răspuns: „Învăţătorule, toată noaptea ne-am trudit şi n-am prins nimic; dar, la cuvântul Tău, voi arunca mreaja!”'],
  ['Filipeni 4:13', 'Pot totul în Hristos care mă întăreşte.'],
  ['Romani 8:28', 'De altă parte, ştim că toate lucrurile lucrează împreună spre binele celor ce iubesc pe Dumnezeu.'],
  ['Proverbe 3:5', 'Încrede-te în Domnul din toată inima ta şi nu te bizui pe înţelepciunea ta!'],
  ['Isaia 41:10', 'Nu te teme, căci Eu sunt cu tine; nu te uita cu îngrijorare, căci Eu sunt Dumnezeul tău.'],
  ['Psalmul 27:1', 'Domnul este lumina şi mântuirea mea: de cine să mă tem?'],
  ['Matei 11:28', 'Veniţi la Mine, toţi cei trudiţi şi împovăraţi, şi Eu vă voi da odihnă.'],
  ['Ioan 14:27', 'Vă las pacea, vă dau pacea Mea. Nu v-o dau cum o dă lumea.'],
  ['Psalmul 119:105', 'Cuvântul Tău este o candelă pentru picioarele mele şi o lumină pe cărarea mea.'],
  ['Iacov 1:5', 'Dacă vreunuia dintre voi îi lipseşte înţelepciunea, s-o ceară de la Dumnezeu, care dă tuturor cu mână largă.'],
  ['1 Corinteni 13:4', 'Dragostea este îndelung răbdătoare, este plină de bunătate; dragostea nu pizmuieşte.'],
  ['Psalmul 37:4', 'Domnul să-ţi fie desfătarea, şi El îţi va da tot ce-ţi doreşte inima.'],
  ['Efeseni 2:8', 'Căci prin har aţi fost mântuiţi, prin credinţă. Şi aceasta nu vine de la voi, ci este darul lui Dumnezeu.'],
  ['Galateni 5:22', 'Roada Duhului, dimpotrivă, este: dragostea, bucuria, pacea, îndelunga răbdare, bunătatea.'],
  ['Ieremia 29:11', 'Căci Eu ştiu gândurile pe care le am cu privire la voi, zice Domnul, gânduri de pace şi nu de nenorocire.'],
  ['Psalmul 34:18', 'Domnul este aproape de cei cu inima zdrobită şi mântuieşte pe cei cu duhul zdrobit.'],
  ['Matei 6:33', 'Căutaţi mai întâi Împărăţia lui Dumnezeu şi neprihănirea Lui, şi toate aceste lucruri vi se vor da pe deasupra.'],
  ['2 Timotei 1:7', 'Căci Dumnezeu nu ne-a dat un duh de frică, ci de putere, de dragoste şi de chibzuinţă.'],
  ['Psalmul 91:1', 'Cel ce stă sub ocrotirea Celui Prea Înalt şi se odihneşte la umbra Celui Atotputernic.'],
  ['Romani 15:13', 'Dumnezeul nădejdii să vă umple de toată bucuria şi pacea pe care o dă credinţa.'],
];
if (db.prepare('SELECT COUNT(*) c FROM verses').get().c === 0) {
  const ins = db.prepare('INSERT INTO verses (reference, text) VALUES (?, ?)');
  for (const v of VERSES) ins.run(v[0], v[1]);
}
const PRAYERS = [
  ['Rugăciune de dimineață', 'Doamne, îți mulțumesc pentru această nouă zi. Luminează-mi pașii, dă-mi pace în inimă și ajută-mă să-i iubesc pe cei din jurul meu, așa cum Tu m-ai iubit. Amin.'],
  ['Rugăciune pentru familie', 'Tată ceresc, binecuvântează familia mea. Păzește-i pe cei dragi, dă-le sănătate, credință și bucurie, și adu-ne împreună în dragostea Ta. Amin.'],
  ['Rugăciune în încercare', 'Doamne, în mijlocul încercării mă încred în Tine. Tu ești adăpostul meu. Dă-mi putere să merg mai departe și credință că lucrezi spre binele meu. Amin.'],
  ['Rugăciune de seară', 'Doamne, îți mulțumesc pentru ziua de azi. Iartă-mi greșelile, odihnește-mi sufletul și păzește-mă în noaptea aceasta. Amin.'],
];
if (db.prepare('SELECT COUNT(*) c FROM prayers').get().c === 0) {
  const ins = db.prepare('INSERT INTO prayers (title, text) VALUES (?, ?)');
  for (const p of PRAYERS) ins.run(p[0], p[1]);
}
function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value);
}
// Migration for existing databases created before the anonymous/reason columns.
// CLARIFICARE (2026-12-10, Cristian): cererile NU mai au nevoie de aprobare —
// apar imediat în lista comună. De aceea și cererile vechi, neaprobate, devin vizibile.
try { db.exec('ALTER TABLE prayer_requests ADD COLUMN anonymous INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec("ALTER TABLE prayer_requests ADD COLUMN reason TEXT NOT NULL DEFAULT ''"); } catch {}
try { db.exec('UPDATE prayer_requests SET approved=1 WHERE approved=0'); } catch {}
if (!db.prepare('SELECT value FROM settings WHERE key=?').get('paypal_url')) {
  setSetting('paypal_url', process.env.PAYPAL_URL || 'https://www.paypal.com/donate');
}
for (const [k, v] of [['section1_title', ''], ['section1_content', ''], ['section2_title', ''], ['section2_content', ''], ['button1_label', ''], ['button1_url', ''], ['button2_label', ''], ['button2_url', '']]) {
  if (!db.prepare('SELECT value FROM settings WHERE key=?').get(k)) setSetting(k, v);
}
if (db.prepare('SELECT COUNT(*) c FROM events').get().c === 0) {
  db.prepare("INSERT INTO events (title, date, description) VALUES ('Întâlnire de rugăciune', date('now', '+7 days'), 'Ne rugăm împreună pentru familii și pentru comunitate.')").run();
}

// ---- App / auth ----
const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOAD_DIR));

function signToken(user) {
  return jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '30d' });
}
function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Autentificare necesară.' });
  try { req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { return res.status(401).json({ error: 'Sesiune expirată. Autentificați-vă din nou.' }); }
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Doar administratorul poate face asta.' });
  next();
}
// Optional auth: identify the user when a valid token is sent, otherwise
// continue anonymously (used by /api/fish and public prayer-request reads).
function optionalAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return next();
  try { req.user = jwt.verify(token, JWT_SECRET); } catch {}
  next();
}
function publicUser(u) { return { id: u.id, name: u.name, email: u.email, role: u.role }; }

// Register — first registered user becomes admin (Cristian must register first)
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password || password.length < 6)
    return res.status(400).json({ error: 'Completați numele, un email valid și o parolă de cel puțin 6 caractere.' });
  const exists = db.prepare('SELECT id FROM users WHERE email=?').get(email.toLowerCase());
  if (exists) return res.status(400).json({ error: 'Există deja un cont cu acest email.' });
  const count = db.prepare('SELECT COUNT(*) c FROM users').get().c;
  const role = count === 0 ? 'admin' : 'member';
  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(name.trim(), email.toLowerCase(), hash, role);
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(info.lastInsertRowid);
  res.json({ token: signToken(user), user: publicUser(user) });
});
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE email=?').get((email || '').toLowerCase());
  if (!user || !user.active) return res.status(401).json({ error: 'Email sau parolă greșită.' });
  if (!bcrypt.compareSync(password || '', user.password_hash))
    return res.status(401).json({ error: 'Email sau parolă greșită.' });
  res.json({ token: signToken(user), user: publicUser(user) });
});
app.get('/api/auth/me', auth, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'Utilizator inexistent.' });
  res.json({ user: publicUser(user) });
});

// ---- Public (member) content ----
// Daily verse: deterministic by date, same for everyone — UNLESS the admin
// has set today's verse. REGULĂ: versetul zilei îl pune DOAR administratorul
// (Cristian), în fiecare zi. Vizitatorii/membrii DOAR îl citesc: nu îl pot
// schimba sau adăuga (nu există endpoint public de scriere, doar admin).
app.get('/api/verse-of-the-day', (req, res) => {
  const verses = db.prepare('SELECT * FROM verses ORDER BY id').all();
  const today = new Date().toISOString().slice(0, 10);
  try {
    const override = JSON.parse(getSetting('daily_verse_override', 'null') || 'null');
    if (override && override.date === today && override.verse) {
      return res.json({ verse: override.verse, source: 'admin' });
    }
  } catch {}
  const day = Math.floor(Date.now() / 86400000);
  res.json({ verse: verses[day % verses.length], source: 'auto' });
});
app.get('/api/verses', (req, res) => res.json({ verses: db.prepare('SELECT * FROM verses ORDER BY id').all() }));
// ---- Biblia Cornilescu (1921, domeniu public) ----
// Text integral: 66 de cărți, 1189 de capitole, 31102 versete.
// Sursa datelor: thiagobodruk/bible — json/ro_vdc.json ("Versiunea Dumitru
// Cornilescu"); prima ediție 1921, domeniu public (scanul ediției 1921 este
// marcat domeniu public și pe Wikimedia Commons). Fișierul local
// bible/cornilescu.json este o copie curățată (diacritice moderne ș/ț și
// spații corectate înainte de punctuație), cu numele cărților în română.
// Fișierul stă în bible/, NU în data/ — volumul Railway montat pe /app/data
// ar ascunde fișierele din imagine aflate sub data/.
// API public (ca /api/verses): textul este domeniu public; tab-ul Biblie din
// interfață rămâne vizibil doar după autentificare, ca până acum.
let bibleData = null;
function loadBible() {
  if (bibleData) return bibleData;
  bibleData = JSON.parse(fs.readFileSync(path.join(__dirname, 'bible', 'cornilescu.json'), 'utf8'));
  return bibleData;
}
app.get('/api/bible/books', (req, res) => {
  try {
    const b = loadBible();
    res.json({ translation: b.translation, books: b.books.map((bk, i) => ({ id: i + 1, name: bk.name, chapters: bk.chapters.length })) });
  } catch (e) { res.status(500).json({ error: 'Biblia nu a putut fi încărcată.' }); }
});
app.get('/api/bible/:book/:chapter', (req, res) => {
  try {
    const b = loadBible();
    const bookId = Number(req.params.book);
    if (!Number.isInteger(bookId) || bookId < 1 || bookId > b.books.length)
      return res.status(404).json({ error: 'Cartea nu există. Alegeți o carte între 1 și 66.' });
    const book = b.books[bookId - 1];
    const chapter = Number(req.params.chapter);
    if (!Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters.length)
      return res.status(404).json({ error: `Capitol inexistent. ${book.name} are ${book.chapters.length} ${book.chapters.length === 1 ? 'capitol' : 'capitole'}.` });
    res.json({ book_id: bookId, book: book.name, chapter, chapters: book.chapters.length,
      verses: book.chapters[chapter - 1].map((text, i) => ({ n: i + 1, text })) });
  } catch (e) { res.status(500).json({ error: 'Biblia nu a putut fi încărcată.' }); }
});
// Fishing: "Aruncă-ți mreaja" — a DIFFERENT verse every cast.
// Bug fix (user report, 2026-12-10): the old code picked a fully random verse
// with no memory, so it could return the same verse (e.g. Luca 5:5) again and
// again. Now the server tracks the last 5 verses returned globally and per
// user, and the browser also sends its own last 5 (query ?exclude=1,2,3) — a
// cast never returns one of those. Encouragements are theme-matched and
// rotated (at least 3 per theme, 18 in total) and never repeat twice in a row.
const ENCOURAGEMENTS = {
  pace: [
    'Pacea Domnului să-ți umple inima chiar acum, în mijlocul zilei tale.',
    'Acest verset este un adăpost pentru tine — odihnește-te în el.',
    'Nu ești singur în furtună: Domnul este aproape și îți dă pace.',
  ],
  curaj: [
    'Mergi înainte cu curaj — Cel care te întărește merge cu tine.',
    'Nu te teme de ziua de azi: puterea nu vine de la tine, ci de la El.',
    'Ridică-te și aruncă mreaja din nou; Domnul lucrează prin credința ta.',
  ],
  nadejde: [
    'Ține strâns nădejdea aceasta: Dumnezeu are gânduri de pace pentru tine.',
    'Chiar dacă nu vezi încă rodul, Dumnezeu lucrează spre binele tău.',
    'Acest cuvânt este o sămânță de nădejde — ud-o cu rugăciune azi.',
  ],
  dragoste: [
    'Lasă dragostea aceasta să-ți încălzească inima și casa azi.',
    'Ești iubit cu o dragoste care nu se sfârșește niciodată.',
    'Dă mai departe azi puțin din dragostea pe care ai primit-o.',
  ],
  calauzire: [
    'Lasă acest cuvânt să-ți lumineze pașii, ca o candelă pe cărare.',
    'Când nu știi încotro, încrede-te în Domnul — El îți arată drumul.',
    'Cere-i lui Dumnezeu înțelepciune azi, și El îți va da cu mână largă.',
  ],
  odihna: [
    'Vino și odihnește-te puțin la Domnul — El îți dă odihnă sufletului.',
    'Pune azi povara jos: Domnul poartă cu tine ce e prea greu pentru tine.',
    'Odihna ta este în Domnul; lasă-L să-ți împrospăteze sufletul.',
  ],
  general: [
    'Domnul ți-a pregătit acest verset chiar pentru azi.',
    'Prinde acest cuvânt în inimă și mergi cu el toată ziua.',
    'Mreaja ta nu s-a întors goală — ia aminte la acest verset.',
  ],
};
function verseTheme(v) {
  const r = v.reference || '';
  if (/Matei 11:28/.test(r)) return 'odihna';
  if (/Psalmul (23|46|91):|Ioan 14:27|Romani 15:13/.test(r)) return 'pace';
  if (/Filipeni 4:13|Isaia 41:10|2 Timotei 1:7|Psalmul 27:1/.test(r)) return 'curaj';
  if (/Ioan 3:16|Ieremia 29:11|Romani 8:28|Psalmul 34:18|Matei 6:33/.test(r)) return 'nadejde';
  if (/1 Corinteni 13:4|Galateni 5:22|Psalmul 37:4|Efeseni 2:8/.test(r)) return 'dragoste';
  if (/Proverbe 3:5|Psalmul 119:105|Iacov 1:5|Matei 5:9/.test(r)) return 'calauzire';
  return 'general';
}
const fishRecentGlobal = [];          // last 5 verse ids, all visitors
const fishRecentByUser = new Map();   // key -> last 5 verse ids
const encRecentGlobal = [];           // last 2 encouragements
function pushRecent(arr, val, max) { arr.push(val); while (arr.length > max) arr.shift(); }
app.get('/api/fish', optionalAuth, (req, res) => {
  const verses = db.prepare('SELECT * FROM verses ORDER BY id').all();
  const clientExclude = String(req.query.exclude || '').split(',').map(Number).filter(Boolean);
  const userKey = req.user ? 'u' + req.user.id : 'ip:' + (req.ip || 'anon');
  const userRecent = fishRecentByUser.get(userKey) || [];
  const excluded = new Set([...fishRecentGlobal, ...userRecent, ...clientExclude]);
  let candidates = verses.filter((v) => !excluded.has(v.id));
  // Safety net: with 24 verses and at most 5+5+5 excluded there are always
  // candidates left, but if the lists ever covered everything, fall back to
  // excluding only the very last verse instead of repeating it.
  if (candidates.length === 0) {
    const last = fishRecentGlobal[fishRecentGlobal.length - 1];
    candidates = verses.filter((v) => v.id !== last);
  }
  const verse = candidates[Math.floor(Math.random() * candidates.length)];
  pushRecent(fishRecentGlobal, verse.id, 5);
  const nextUser = [...userRecent, verse.id].slice(-5);
  fishRecentByUser.set(userKey, nextUser);
  const themeList = ENCOURAGEMENTS[verseTheme(verse)] || ENCOURAGEMENTS.general;
  const encCandidates = themeList.filter((e) => !encRecentGlobal.includes(e));
  const encouragement = (encCandidates.length ? encCandidates : themeList)[Math.floor(Math.random() * (encCandidates.length ? encCandidates.length : themeList.length))];
  pushRecent(encRecentGlobal, encouragement, 2);
  res.json({ verse, encouragement, recent_ids: [...fishRecentGlobal] });
});
app.get('/api/prayers', (req, res) => res.json({ prayers: db.prepare('SELECT * FROM prayers ORDER BY id').all() }));
app.get('/api/events', (req, res) => res.json({ events: db.prepare('SELECT * FROM events ORDER BY date').all() }));
app.get('/api/music', (req, res) => res.json({ music: db.prepare('SELECT id, title, filename, created_at FROM music ORDER BY id DESC').all() }));
app.get('/api/settings/public', (req, res) => res.json({
  paypal_url: getSetting('paypal_url', 'https://www.paypal.com/donate'),
  section1_title: getSetting('section1_title', ''), section1_content: getSetting('section1_content', ''),
  section2_title: getSetting('section2_title', ''), section2_content: getSetting('section2_content', ''),
  button1_label: getSetting('button1_label', ''), button1_url: getSetting('button1_url', ''),
  button2_label: getSetting('button2_label', ''), button2_url: getSetting('button2_url', ''),
}));

// Messages (community space) — author names shown, but NO role is ever returned
app.get('/api/messages', auth, (req, res) => {
  res.json({ messages: db.prepare('SELECT id, author, text, created_at FROM messages ORDER BY id DESC LIMIT 200').all() });
});
app.post('/api/messages', auth, (req, res) => {
  const { text } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: 'Scrieți un mesaj.' });
  const user = db.prepare('SELECT name FROM users WHERE id=?').get(req.user.id);
  db.prepare('INSERT INTO messages (user_id, author, text) VALUES (?, ?, ?)').run(req.user.id, user.name, text.trim());
  res.json({ ok: true });
});

// Prayer support — "Cere susținere în rugăciune" (dedicated section).
// CLARIFICARE (2026-12-10, Cristian): cererea NU are nevoie de aprobare —
// apare IMEDIAT în lista comună, vizibilă tuturor, fără aprobare de admin.
// Adminul poate doar șterge ulterior dacă e nevoie (DELETE /api/admin/...).
// Vizitatorul scrie cererea + motivul cererii și alege să-și arate numele
// sau să rămână anonim. Cererile anonime arată "Anonim" tuturor — adminul
// vede totuși cine a trimis-o, în panoul Admin (câmpul submitter).
// Oricine poate apăsa "M-am rugat" pe o cerere; contorul este comun și
// vizibil tuturor. Identitatea adminului rămâne ascunsă membrilor:
// niciun rol nu este returnat vreodată pentru non-admini.
app.get('/api/prayer-requests', optionalAuth, (req, res) => {
  if (req.user && req.user.role === 'admin') {
    const rows = db.prepare('SELECT id, user_id, author, anonymous, text, reason, prayed_count, approved, created_at FROM prayer_requests ORDER BY id DESC').all();
    return res.json({ requests: rows.map((r) => ({ ...r, submitter: r.author, display_author: r.anonymous ? 'Anonim' : r.author })) });
  }
  // Members and anonymous visitors: all requests, anonymised, no approval gate.
  const rows = db.prepare('SELECT id, author, anonymous, text, reason, prayed_count, created_at FROM prayer_requests ORDER BY id DESC').all();
  res.json({ requests: rows.map((r) => ({ id: r.id, author: r.anonymous ? 'Anonim' : r.author, display_author: r.anonymous ? 'Anonim' : r.author, anonymous: r.anonymous, text: r.text, reason: r.reason || '', prayed_count: r.prayed_count, created_at: r.created_at })) });
});
app.post('/api/prayer-requests', auth, (req, res) => {
  const { text, reason, anonymous } = req.body || {};
  if (!text || !text.trim()) return res.status(400).json({ error: 'Scrieți cererea de rugăciune.' });
  const user = db.prepare('SELECT name FROM users WHERE id=?').get(req.user.id);
  const info = db.prepare('INSERT INTO prayer_requests (user_id, author, text, reason, anonymous, approved) VALUES (?, ?, ?, ?, ?, 1)').run(req.user.id, user.name, text.trim(), String(reason || '').trim(), anonymous ? 1 : 0);
  res.json({ ok: true, id: info.lastInsertRowid, note: 'Cererea a apărut imediat în lista comunității.' });
});
app.post('/api/prayer-requests/:id/pray', optionalAuth, (req, res) => {
  const row = db.prepare('SELECT prayed_count FROM prayer_requests WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'Cererea nu există.' });
  db.prepare('UPDATE prayer_requests SET prayed_count = prayed_count + 1 WHERE id=?').run(req.params.id);
  res.json({ ok: true, prayed_count: row.prayed_count + 1 });
});

// Bible reading progress (per user)
app.get('/api/reading', auth, (req, res) => {
  res.json({ progress: db.prepare('SELECT book, chapter FROM reading_progress WHERE user_id=? AND done=1').all(req.user.id) });
});
app.post('/api/reading', auth, (req, res) => {
  const { book, chapter } = req.body || {};
  if (!book || !chapter) return res.status(400).json({ error: 'Lipsește cartea sau capitolul.' });
  db.prepare('INSERT INTO reading_progress (user_id, book, chapter) VALUES (?, ?, ?) ON CONFLICT(user_id, book, chapter) DO UPDATE SET done=1, updated_at=datetime(\'now\')').run(req.user.id, book, chapter);
  res.json({ ok: true });
});

// ---- Admin ----
app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  res.json({ users: db.prepare('SELECT id, name, email, role, active, created_at FROM users ORDER BY id').all() });
});
app.post('/api/admin/users/:id/role', auth, adminOnly, (req, res) => {
  const { role } = req.body || {};
  if (!['admin', 'member'].includes(role)) return res.status(400).json({ error: 'Rol invalid.' });
  db.prepare('UPDATE users SET role=? WHERE id=?').run(role, req.params.id);
  res.json({ ok: true });
});
app.post('/api/admin/users/:id/active', auth, adminOnly, (req, res) => {
  const { active } = req.body || {};
  db.prepare('UPDATE users SET active=? WHERE id=?').run(active ? 1 : 0, req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: 'Nu vă puteți șterge propriul cont de administrator.' });
  db.prepare('DELETE FROM users WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.post('/api/admin/events', auth, adminOnly, (req, res) => {
  const { title, date, description } = req.body || {};
  if (!title || !date) return res.status(400).json({ error: 'Titlul și data sunt obligatorii.' });
  db.prepare('INSERT INTO events (title, date, description) VALUES (?, ?, ?)').run(title, date, description || '');
  res.json({ ok: true });
});
app.delete('/api/admin/events/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM events WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.post('/api/admin/prayer-requests/:id/approve', auth, adminOnly, (req, res) => {
  // Păstrat pentru compatibilitate: de la clarificarea din 2026-12-10 cererile
  // apar imediat, fără aprobare, deci acest endpoint nu mai este folosit de interfață.
  db.prepare('UPDATE prayer_requests SET approved=1 WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/prayer-requests/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM prayer_requests WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.delete('/api/admin/messages/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM messages WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});
app.post('/api/admin/settings', auth, adminOnly, (req, res) => {
  const allowed = ['paypal_url', 'section1_title', 'section1_content', 'section2_title', 'section2_content', 'button1_label', 'button1_url', 'button2_label', 'button2_url'];
  for (const k of allowed) if (req.body && typeof req.body[k] === 'string') setSetting(k, req.body[k]);
  res.json({ ok: true });
});
// Verse of the day — ADMIN ONLY. Admin picks a verse from the library or
// writes a custom one; it becomes today's verse for EVERY visitor.
app.post('/api/admin/verse-of-the-day', auth, adminOnly, (req, res) => {
  const { verse_id, reference, text } = req.body || {};
  let verse = null;
  if (verse_id) verse = db.prepare('SELECT reference, text FROM verses WHERE id=?').get(verse_id);
  else if (reference && text) verse = { reference: String(reference).trim(), text: String(text).trim() };
  if (!verse) return res.status(400).json({ error: 'Alegeți un verset din bibliotecă sau scrieți referința și textul.' });
  const today = new Date().toISOString().slice(0, 10);
  setSetting('daily_verse_override', JSON.stringify({ date: today, verse }));
  res.json({ ok: true, verse });
});
app.delete('/api/admin/verse-of-the-day', auth, adminOnly, (req, res) => {
  setSetting('daily_verse_override', '');
  res.json({ ok: true });
});
// Add a verse to the library — ADMIN ONLY (visitors cannot add verses).
app.post('/api/admin/verses', auth, adminOnly, (req, res) => {
  const { reference, text } = req.body || {};
  if (!reference || !text) return res.status(400).json({ error: 'Referința și textul sunt obligatorii.' });
  db.prepare('INSERT INTO verses (reference, text) VALUES (?, ?)').run(String(reference).trim(), String(text).trim());
  res.json({ ok: true });
});
// MP3 upload (admin only, no YouTube — files are served from this server)
// REGULĂ: DOAR administratorul (Cristian) încarcă muzică. Vizitatorii/membrii
// obișnuiți DOAR ascultă (playerul din tab-ul Muzică). Nu există niciun
// buton de upload pentru ei, nici în interfață, nici în API (adminOnly => 403).
const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')),
});
const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (req, file, cb) => /\.(mp3|wav|ogg|m4a)$/i.test(file.originalname) ? cb(null, true) : cb(new Error('Doar fișiere audio MP3/WAV/OGG.')),
});
app.post('/api/admin/music/upload', auth, adminOnly, upload.single('audio'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Alegeți un fișier audio.' });
  const title = (req.body.title || req.file.originalname).trim();
  db.prepare('INSERT INTO music (title, filename, uploaded_by) VALUES (?, ?, ?)').run(title, req.file.filename, req.user.id);
  res.json({ ok: true, filename: req.file.filename });
});
app.delete('/api/admin/music/:id', auth, adminOnly, (req, res) => {
  const row = db.prepare('SELECT filename FROM music WHERE id=?').get(req.params.id);
  if (row) { try { fs.unlinkSync(path.join(UPLOAD_DIR, row.filename)); } catch {} }
  db.prepare('DELETE FROM music WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/health', (req, res) => res.json({ ok: true, users: db.prepare('SELECT COUNT(*) c FROM users').get().c }));

// SPA fallback (after API routes)
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.use((err, req, res, next) => { res.status(400).json({ error: err.message || 'Eroare.' }); });

app.listen(PORT, () => console.log(`App per Cristiani rulează pe http://localhost:${PORT} — înregistrați-vă primul, ca administrator.`));

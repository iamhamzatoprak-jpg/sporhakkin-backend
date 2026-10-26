import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createReadStream, mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const publicDir = join(root, 'public');
const dataDir = resolve(process.env.SPORHAKKI_DATA_DIR || join(root, 'data'));
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(join(dataDir, 'sporhakki.sqlite'));
const publicOrigins = new Set((process.env.SPORHAKKI_ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean));

db.exec([
  'PRAGMA journal_mode = WAL;',
  'PRAGMA foreign_keys = ON;',
  'CREATE TABLE IF NOT EXISTS admin (id INTEGER PRIMARY KEY CHECK (id = 1), email TEXT NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL);',
  'CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), operator_name TEXT NOT NULL DEFAULT \'\', operator_email TEXT NOT NULL DEFAULT \'\', intake_enabled INTEGER NOT NULL DEFAULT 0, privacy_reviewed INTEGER NOT NULL DEFAULT 0);',
  'INSERT OR IGNORE INTO settings (id) VALUES (1);',
  'CREATE TABLE IF NOT EXISTS applications (id TEXT PRIMARY KEY, club_name TEXT NOT NULL, city TEXT NOT NULL, sport TEXT NOT NULL, contact_name TEXT NOT NULL, contact_email TEXT NOT NULL, contact_phone TEXT NOT NULL, club_url TEXT NOT NULL DEFAULT \'\', need_type TEXT NOT NULL, need_title TEXT NOT NULL, need_description TEXT NOT NULL, target_amount INTEGER, status TEXT NOT NULL DEFAULT \'new\', club_registry_checked INTEGER NOT NULL DEFAULT 0, representative_checked INTEGER NOT NULL DEFAULT 0, need_evidence_checked INTEGER NOT NULL DEFAULT 0, fundraising_route_checked INTEGER NOT NULL DEFAULT 0, admin_notes TEXT NOT NULL DEFAULT \'\', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);',
  'CREATE TABLE IF NOT EXISTS documents (id TEXT PRIMARY KEY, application_id TEXT NOT NULL REFERENCES applications(id) ON DELETE CASCADE, filename TEXT NOT NULL, mime_type TEXT NOT NULL, contents BLOB NOT NULL, created_at TEXT NOT NULL);'
].join('\n'));

const adminExists = db.prepare('SELECT id FROM admin WHERE id=1').get();
if (!adminExists) {
  const email = (process.env.SPORHAKKI_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SPORHAKKI_ADMIN_PASSWORD || '';
  if (!email || password.length < 12) {
    console.error('İlk kurulum için start.bat dosyasını çalıştırıp yönetici e-postası ve en az 12 karakterli parola belirleyin.');
    process.exit(1);
  }
  const salt = randomBytes(32).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  db.prepare('INSERT INTO admin (id,email,salt,password_hash) VALUES (1,?,?,?)').run(email, salt, hash);
  writeFileSync(join(dataDir, 'admin.ready'), 'initialized', { flag: 'w' });
} else if (!existsSync(join(dataDir, 'admin.ready'))) {
  writeFileSync(join(dataDir, 'admin.ready'), 'initialized', { flag: 'w' });
}

const sessions = new Map();
const limits = new Map();
const maxAge = 12 * 60 * 60 * 1000;
const statuses = new Set(['new', 'more_info', 'verified', 'rejected']);
const now = () => new Date().toISOString();
const json = (res, status, value, extra = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...corsHeaders(res.req), ...extra });
  res.end(JSON.stringify(value));
};

function rateLimit(key, max, windowMs) {
  const time = Date.now();
  const old = limits.get(key);
  if (!old || old.until < time) { limits.set(key, { count: 1, until: time + windowMs }); return true; }
  old.count += 1;
  return old.count <= max;
}
function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const scheme = forwardedProto || 'http';
  return origin === scheme + '://' + req.headers.host;
}
function isPublicApiRoute(req) {
  const path = String(req.url || '').split('?')[0];
  return path === '/api/public-settings' || path === '/api/applications';
}
function corsHeaders(req) {
  const origin = String(req.headers.origin || '');
  if (!origin) return {};
  const permitted = isSameOrigin(req) || (isPublicApiRoute(req) && publicOrigins.has(origin));
  if (!permitted) return {};
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Vary': 'Origin' };
}
function sameOrigin(req, allowPublicOrigin = false) {
  return isSameOrigin(req) || (allowPublicOrigin && isPublicApiRoute(req) && publicOrigins.has(String(req.headers.origin || '')));
}
function sessionFor(req) {
  const raw = String(req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith('sporhakki_session='));
  if (!raw) return null;
  const token = raw.slice('sporhakki_session='.length);
  const record = sessions.get(token);
  if (!record || record.expires < Date.now()) { sessions.delete(token); return null; }
  record.expires = Date.now() + maxAge;
  return token;
}
function requireAdmin(req, res) {
  if (sessionFor(req)) return true;
  json(res, 401, { error: 'Yönetici girişi gerekli.' });
  return false;
}
async function readJson(req, limitBytes = 8 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limitBytes) throw Object.assign(new Error('Gönderilen dosyalar çok büyük.'), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw Object.assign(new Error('Form bilgileri okunamadı.'), { status: 400 }); }
}
function clean(value, maxLength) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLength);
}
function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254; }
function getSettings() {
  const row = db.prepare('SELECT operator_name,operator_email,intake_enabled,privacy_reviewed FROM settings WHERE id=1').get();
  return { operatorName: row.operator_name, operatorEmail: row.operator_email, intakeEnabled: Boolean(row.intake_enabled), privacyReviewed: Boolean(row.privacy_reviewed) };
}
function validateAttachment(item) {
  const allowed = new Map([['application/pdf', '.pdf'], ['image/png', '.png'], ['image/jpeg', '.jpg']]);
  if (!item || !allowed.has(item.type)) throw new Error('Yalnızca PDF, PNG veya JPG belge eklenebilir.');
  const filename = basename(clean(item.name, 120)).replace(/[^a-zA-Z0-9._ -]/g, '_');
  if (extname(filename).toLowerCase() !== allowed.get(item.type)) throw new Error('Belge uzantısı ile dosya türü uyuşmuyor.');
  const data = String(item.data || '');
  if (!data || data.length > 3_000_000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new Error('Her belge en fazla 2 MB olabilir.');
  const contents = Buffer.from(data, 'base64');
  const isPdf = item.type === 'application/pdf' && contents.subarray(0, 5).toString() === '%PDF-';
  const isPng = item.type === 'image/png' && contents.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const isJpg = item.type === 'image/jpeg' && contents[0] === 255 && contents[1] === 216 && contents[2] === 255;
  if (!(isPdf || isPng || isJpg) || contents.length > 2 * 1024 * 1024) throw new Error('Belge içeriği geçersiz veya 2 MB sınırını aşıyor.');
  return { filename, mime: item.type, contents };
}
function sendFile(res, filePath) {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };
  res.writeHead(200, { 'Content-Type': types[extname(filePath).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  createReadStream(filePath).pipe(res);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { return json(res, 400, { error: 'Adres geçersiz.' }); }
  const method = req.method || 'GET';

  if (method === 'GET' && path === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    return res.end('ok');
  }

  if (method === 'OPTIONS') {
    const headers = corsHeaders(req);
    if (!headers['Access-Control-Allow-Origin'] || !isPublicApiRoute(req)) return json(res, 403, { error: 'Bu kaynağa erişim izni yok.' });
    res.writeHead(204, { ...headers, 'Cache-Control': 'no-store' });
    return res.end();
  }

  if (method === 'GET' && path === '/api/public-settings') {
    const s = getSettings();
    return json(res, 200, { intakeEnabled: s.intakeEnabled, operatorName: s.operatorName, operatorEmail: s.operatorEmail });
  }

  if (method === 'POST' && path === '/api/applications') {
    if (!sameOrigin(req, true)) return json(res, 403, { error: 'Başvuru güvenlik kontrolünden geçemedi. Sayfayı yenileyip tekrar deneyin.' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    if (!rateLimit('apply:' + ip, 5, 60 * 60 * 1000)) return json(res, 429, { error: 'Çok sayıda başvuru denendi. Bir süre sonra tekrar deneyin.' });
    const s = getSettings();
    if (!s.intakeEnabled || !s.operatorName || !s.operatorEmail || !s.privacyReviewed) return json(res, 423, { error: 'Kurum başvuruları henüz açılmadı. Yönetici önce işletmeci ve KVKK bilgilerini tamamlamalı.' });
    const body = await readJson(req);
    const data = {
      clubName: clean(body.clubName, 180), city: clean(body.city, 80), sport: clean(body.sport, 100),
      contactName: clean(body.contactName, 120), contactEmail: clean(body.contactEmail, 254).toLowerCase(),
      contactPhone: clean(body.contactPhone, 40), clubUrl: clean(body.clubUrl, 300),
      needType: clean(body.needType, 80), needTitle: clean(body.needTitle, 160),
      needDescription: clean(body.needDescription, 2000)
    };
    if (Object.entries(data).some(([key, value]) => key !== 'clubUrl' && !value)) return json(res, 400, { error: 'Zorunlu alanları doldurun.' });
    if (!validEmail(data.contactEmail)) return json(res, 400, { error: 'Geçerli bir e-posta adresi yazın.' });
    if (data.clubUrl) {
      try {
        const link = new URL(data.clubUrl);
        if (!['http:', 'https:'].includes(link.protocol)) return json(res, 400, { error: 'Kulüp bağlantısı http:// veya https:// ile başlamalı.' });
      } catch { return json(res, 400, { error: 'Kulüp bağlantısı geçersiz.' }); }
    }
    const phoneDigits = data.contactPhone.replace(/\D/g, '');
    if (phoneDigits.length < 10 || phoneDigits.length > 15) return json(res, 400, { error: 'Telefon numarasını ülke koduyla veya 10–15 rakam olacak şekilde yazın.' });
    const amount = body.targetAmount === '' || body.targetAmount == null ? null : Number(body.targetAmount);
    if (amount != null && (!Number.isSafeInteger(amount) || amount < 0 || amount > 50000000)) return json(res, 400, { error: 'Hedef tutar geçersiz.' });
    const rawDocs = Array.isArray(body.documents) ? body.documents : [];
    if (rawDocs.length > 3) return json(res, 400, { error: 'En fazla 3 belge ekleyebilirsiniz.' });
    const documents = rawDocs.map(validateAttachment);
    if (documents.reduce((sum, doc) => sum + doc.contents.length, 0) > 5 * 1024 * 1024) return json(res, 400, { error: 'Belgelerin toplamı 5 MB sınırını aşamaz.' });
    const id = randomBytes(12).toString('hex');
    const timestamp = now();
    const insert = db.prepare('INSERT INTO applications (id,club_name,city,sport,contact_name,contact_email,contact_phone,club_url,need_type,need_title,need_description,target_amount,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const insertDoc = db.prepare('INSERT INTO documents (id,application_id,filename,mime_type,contents,created_at) VALUES (?,?,?,?,?,?)');
    db.exec('BEGIN IMMEDIATE');
    try {
      insert.run(id,data.clubName,data.city,data.sport,data.contactName,data.contactEmail,data.contactPhone,data.clubUrl,data.needType,data.needTitle,data.needDescription,amount,'new',timestamp,timestamp);
      for (const doc of documents) insertDoc.run(randomBytes(12).toString('hex'),id,doc.filename,doc.mime,doc.contents,timestamp);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return json(res, 201, { ok: true, id, message: 'Başvurun alındı. Bağış veya kampanya otomatik olarak açılmaz; önce kurum ve ihtiyaç kontrol edilecek.' });
  }

  if (method === 'POST' && path === '/api/admin/login') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'Giriş güvenlik kontrolünden geçemedi.' });
    const ip = String(req.socket.remoteAddress || 'unknown');
    if (!rateLimit('login:' + ip, 8, 15 * 60 * 1000)) return json(res, 429, { error: 'Çok sayıda giriş denemesi. 15 dakika sonra tekrar deneyin.' });
    const body = await readJson(req, 10000);
    const admin = db.prepare('SELECT email,salt,password_hash FROM admin WHERE id=1').get();
    const email = clean(body.email, 254).toLowerCase();
    const password = String(body.password || '');
    const candidate = scryptSync(password, admin.salt, 64);
    const expected = Buffer.from(admin.password_hash, 'hex');
    if (email !== admin.email || candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) return json(res, 401, { error: 'E-posta veya parola hatalı.' });
    const token = randomBytes(32).toString('hex');
    sessions.set(token, { expires: Date.now() + maxAge });
    const secure = String(req.headers['x-forwarded-proto'] || '').includes('https') || process.env.NODE_ENV === 'production';
    const cookie = 'sporhakki_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + (maxAge / 1000) + (secure ? '; Secure' : '');
    return json(res, 200, { ok: true }, { 'Set-Cookie': cookie });
  }

  if (method === 'POST' && path === '/api/admin/logout') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'İstek güvenlik kontrolünden geçemedi.' });
    const token = sessionFor(req);
    if (token) sessions.delete(token);
    return json(res, 200, { ok: true }, { 'Set-Cookie': 'sporhakki_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' });
  }

  if (path.startsWith('/api/admin/')) {
    if (!requireAdmin(req, res)) return;
    if (method === 'GET' && path === '/api/admin/applications') {
      const rows = db.prepare('SELECT id,club_name AS clubName,city,sport,contact_name AS contactName,contact_email AS contactEmail,contact_phone AS contactPhone,club_url AS clubUrl,need_type AS needType,need_title AS needTitle,need_description AS needDescription,target_amount AS targetAmount,status,club_registry_checked AS clubRegistryChecked,representative_checked AS representativeChecked,need_evidence_checked AS needEvidenceChecked,fundraising_route_checked AS fundraisingRouteChecked,admin_notes AS adminNotes,created_at AS createdAt,updated_at AS updatedAt FROM applications ORDER BY created_at DESC LIMIT 300').all();
      const getDocs = db.prepare('SELECT id,filename,mime_type AS mimeType,created_at AS createdAt FROM documents WHERE application_id=? ORDER BY created_at');
      for (const row of rows) row.documents = getDocs.all(row.id);
      return json(res, 200, { applications: rows });
    }
    if (method === 'GET' && path === '/api/admin/settings') return json(res, 200, getSettings());
    if (method === 'POST' && path === '/api/admin/settings') {
      if (!sameOrigin(req)) return json(res, 403, { error: 'İstek güvenlik kontrolünden geçemedi.' });
      const body = await readJson(req, 20000);
      const operatorName = clean(body.operatorName, 180);
      const operatorEmail = clean(body.operatorEmail, 254).toLowerCase();
      const privacyReviewed = Boolean(body.privacyReviewed);
      const intakeEnabled = Boolean(body.intakeEnabled);
      if (operatorEmail && !validEmail(operatorEmail)) return json(res, 400, { error: 'İletişim e-postası geçerli değil.' });
      if (intakeEnabled && (!operatorName || !operatorEmail || !privacyReviewed)) return json(res, 400, { error: 'Başvuruları açmak için işletmeci adı, iletişim e-postası ve tamamlanmış KVKK metni onayı gerekir.' });
      db.prepare('UPDATE settings SET operator_name=?,operator_email=?,intake_enabled=?,privacy_reviewed=? WHERE id=1').run(operatorName,operatorEmail,intakeEnabled?1:0,privacyReviewed?1:0);
      return json(res, 200, { ok: true, settings: getSettings() });
    }
    const updateMatch = path.match(/^\/api\/admin\/applications\/([a-f0-9]+)$/);
    if (method === 'PATCH' && updateMatch) {
      if (!sameOrigin(req)) return json(res, 403, { error: 'İstek güvenlik kontrolünden geçemedi.' });
      const body = await readJson(req, 20000);
      const status = String(body.status || 'new');
      if (!statuses.has(status)) return json(res, 400, { error: 'Başvuru durumu geçersiz.' });
      const checks = [Boolean(body.clubRegistryChecked),Boolean(body.representativeChecked),Boolean(body.needEvidenceChecked),Boolean(body.fundraisingRouteChecked)];
      if (status === 'verified' && !checks.every(Boolean)) return json(res, 400, { error: 'Doğrulanmış olarak işaretlemek için dört kontrolün tamamı yapılmalı.' });
      const adminNotes = clean(body.adminNotes, 3000);
      const result = db.prepare('UPDATE applications SET status=?,club_registry_checked=?,representative_checked=?,need_evidence_checked=?,fundraising_route_checked=?,admin_notes=?,updated_at=? WHERE id=?').run(status,...checks.map(value => value ? 1 : 0),adminNotes,now(),updateMatch[1]);
      if (!result.changes) return json(res, 404, { error: 'Başvuru bulunamadı.' });
      return json(res, 200, { ok: true });
    }
    const docMatch = path.match(/^\/api\/admin\/documents\/([a-f0-9]+)$/);
    if (method === 'GET' && docMatch) {
      const doc = db.prepare('SELECT filename,mime_type,contents FROM documents WHERE id=?').get(docMatch[1]);
      if (!doc) return json(res, 404, { error: 'Belge bulunamadı.' });
      const safeName = doc.filename.replace(/["\\\r\n]/g, '_');
      res.writeHead(200, { 'Content-Type': doc.mime_type, 'Content-Length': doc.contents.length, 'Content-Disposition': 'attachment; filename="' + safeName + '"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return res.end(doc.contents);
    }
    return json(res, 404, { error: 'Yönetim uç noktası bulunamadı.' });
  }

  if (method !== 'GET' && method !== 'HEAD') return json(res, 405, { error: 'Bu işlem desteklenmiyor.' });
  let decoded = path;
  try { decoded = decodeURIComponent(path); } catch { return json(res, 400, { error: 'Adres geçersiz.' }); }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const filePath = resolve(publicDir, relative);
  if (filePath !== publicDir && !filePath.startsWith(publicDir + '\\') && !filePath.startsWith(publicDir + '/')) return json(res, 403, { error: 'Bu dosyaya erişilemiyor.' });
  if (!existsSync(filePath)) return json(res, 404, { error: 'Sayfa bulunamadı.' });
  if (method === 'HEAD') { res.writeHead(200); return res.end(); }
  return sendFile(res, filePath);
}

const server = http.createServer((req, res) => {
  res.req = req;
  handle(req, res).catch(error => {
    if (!res.headersSent) json(res, error.status || 500, { error: error.status ? error.message : 'Beklenmeyen bir hata oluştu.' });
    else res.destroy();
    if (!error.status) console.error('İstek işlenemedi:', error.message);
  });
});
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
server.listen(port, host, () => {
  console.log('SPORHAKKIN sistemi hazır: ' + host + ':' + port);
  console.log('Yönetim paneli: ' + host + ':' + port + '/admin.html');
  console.log('Başvurular ve belgeler şu kalıcı dizinde tutulur: ' + dataDir);
});
process.on('SIGINT', () => { db.close(); process.exit(0); });
process.on('SIGTERM', () => { db.close(); process.exit(0); });








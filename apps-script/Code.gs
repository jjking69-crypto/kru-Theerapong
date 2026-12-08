/**
 * ระบบประกาศผลการเรียน + ระบบหลังบ้าน ปพ.5 / ปพ.6 — Google Apps Script
 *
 *   หน้าแรก (ผู้ปกครอง):   URL ของเว็บแอป              → ค้นหาผลด้วยเลขประจำตัวนักเรียน
 *   หลังบ้าน (ครู):        URL ของเว็บแอป + ?page=admin → อัปโหลด / กรอก / สร้างไฟล์ ปพ.5 ปพ.6
 *
 * วิธีติดตั้งอยู่ใน README.md
 */

// ===== ตั้งค่า =====
// รหัสผ่านระบบโรงเรียน / แอดมิน / ผู้อำนวยการ: ตั้งและเปลี่ยนได้ที่หน้าแอดมิน (การ์ด "🔑 รหัสเข้าใช้")
// เก็บไว้ใน Script Properties (ไม่อยู่ในโค้ด) · ค่าด้านล่างเป็นค่าเริ่มต้นชั่วคราวเท่านั้น — เปิดเผยแล้ว ต้องเปลี่ยนทันทีหลังติดตั้ง
var PIN_DEFAULTS = { TEACHER_PIN: '72030101', ADMIN_PIN: '555666', DIRECTOR_PIN: '9987' };
function pinProp_(k) { try { return PropertiesService.getScriptProperties().getProperty('PIN_' + k) || PIN_DEFAULTS[k]; } catch (e) { return PIN_DEFAULTS[k]; } }
var TEACHER_PIN = pinProp_('TEACHER_PIN');
var ADMIN_PIN = pinProp_('ADMIN_PIN');
// ผู้อำนวยการ: ดู/ติดตามงานได้ทุกห้อง แต่แก้ไขอะไรไม่ได้
var DIRECTOR_PIN = pinProp_('DIRECTOR_PIN');
// โฟลเดอร์หลักใน Google Drive: ระบบจะสร้างไฟล์และโฟลเดอร์ทั้งหมด "ภายในโฟลเดอร์นี้เท่านั้น"
var ROOT_FOLDER_ID = '1HcYvW2C0e-sDZZ-fX7OpRIApfz6YiHSY';
// โฟลเดอร์ไฟล์ต้นฉบับ ปพ.5 / ปพ.6 ปีที่แล้ว: ระบบ "อ่านอย่างเดียว" เพื่อใช้เป็นแม่แบบของแต่ละห้อง/วิชา
var SOURCE_FOLDER_ID = '16yXoxARn6S6KbfJalxv8i5Lk04arN8ZG';
// โฟลเดอร์ต้นฉบับเพิ่มเติม (อ่านอย่างเดียว) เช่น โฟลเดอร์ส่ง ปพ.5 ของครูแต่ละปี — ระบบดึงตัวชี้วัด/แม่แบบจากไฟล์ในนี้ด้วย
var SOURCE_FOLDER_IDS = [SOURCE_FOLDER_ID, '1s-ekHBDg_BvrfXOJ7owVmclT0nnMJ9Yb'];
// ชื่อบนแท็บเบราว์เซอร์ของหน้าหลังบ้าน
var ADMIN_TITLE = 'หลังบ้าน ปพ.5 / ปพ.6';

var DATA_FOLDER_NAME = '_ข้อมูลระบบ (ห้ามลบ)';
var PUB_FOLDER_NAME = '_ประกาศผล (ห้ามลบ)';
var PDF_FOLDER_NAME = 'PDF ใบรายงาน';
var TPL_FOLDER_NAME = '_แม่แบบ (ห้ามลบ)';
var ROSTER_FOLDER_NAME = 'รายชื่อนักเรียน';
var SIG_FOLDER_NAME = '_โลโก้และลายเซ็น (ห้ามลบ)';
var PROP_PREFIX = 'rec:';

function doGet(e) {
  var page = e && e.parameter && e.parameter.page;
  var admin = page === 'admin', sup = page === 'super';
  var cfg = admin || sup ? null : getCfg_();
  var t = HtmlService.createTemplateFromFile(sup ? 'Super' : admin ? 'Index' : 'Public');
  t.homeUrl = webUrl_().replace(/\?.*$/, '');   // ปุ่ม "กลับหน้าแรก" ในหน้าครู/แอดมิน
  return t.evaluate()
    .setTitle(sup ? 'ระบบผู้ดูแล (แอดมิน)' : admin ? ADMIN_TITLE : (cfg.title || 'ประกาศผลการเรียน') + (cfg.school ? ' ' + cfg.school : ''))
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** แทรกเนื้อหาไฟล์ HTML อื่น (Css, JsApp ฯลฯ) */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ===== ตัวช่วย =====
// ระบบที่ผู้ดูแลหลักเปิด/ปิดได้ (ค่าเริ่มต้น = เปิดทั้งหมด)
var FLAG_DEFS = {
  publicOpen: 'หน้าประกาศผล (ผู้ปกครองดูผลการเรียน)',
  showMid: 'แสดงผลกลางปี (ภาคเรียนที่ 1)',
  showFinal: 'แสดงผลปลายปี (เกรด)',
  allowUpload: 'อัปโหลดไฟล์ ปพ.5 / ปพ.6',
  allowEdit: 'กรอกคะแนนในระบบ',
  allowDelete: 'ลบไฟล์ / ล้างข้อมูล',
  allowRoster: 'อัปโหลดรายชื่อนักเรียน',
  allowPublish: 'เผยแพร่ / ตั้งค่าหน้าประกาศผล',
  allowReport: 'สร้างใบรายงาน PDF',
  allowSignature: 'อัปโหลดลายเซ็นครู'
};
function flags_() {
  var v = {}; try { v = JSON.parse(props_().getProperty('FLAGS') || '{}'); } catch (e) {}
  var out = {}; Object.keys(FLAG_DEFS).forEach(function (k) { out[k] = v[k] !== false; });
  return out;
}
function roleOf_(pin) {
  pin = String(pin || '');
  if (ADMIN_PIN && pin === String(ADMIN_PIN)) return 'admin';
  if (TEACHER_PIN && pin === String(TEACHER_PIN)) return 'teacher';
  if (DIRECTOR_PIN && pin === String(DIRECTOR_PIN)) return 'director';
  if (kruOf_(pin)) return 'kru';
  if (!TEACHER_PIN && !ADMIN_PIN) return 'admin';
  return null;
}
function checkPin_(pin) {
  var role = roleOf_(pin);
  if (!role) {
    // กันการเดารหัส: ผิดเกิน 20 ครั้งใน 10 นาที พักทั้งระบบชั่วคราว
    var c = cache_(), k = 'pinfail', n = +(c.get(k) || 0);
    if (n >= 20) throw new Error('PIN_LOCKED');
    if (pin) c.put(k, String(n + 1), 600);
    throw new Error('PIN_REQUIRED');
  }
  return role;
}
/** ตรวจรหัส + ระบบนั้นต้องเปิดอยู่ (ผู้ดูแลหลักทำได้เสมอ) */
function need_(pin, flag) {
  var role = checkPin_(pin);
  if (role === 'director') throw new Error('ผู้อำนวยการดูข้อมูลได้อย่างเดียว แก้ไขไม่ได้');
  if (role !== 'admin' && flag && !flags_()[flag]) throw new Error('ปิดใช้งาน: ' + FLAG_DEFS[flag] + ' (ผู้ดูแลระบบปิดไว้)');
  return role;
}
// ===== ครูรายบุคคล (รหัส = เบอร์โทร 4 ตัวท้าย) — ทำได้เฉพาะวิชา/ห้องที่ตัวเองสอน =====
// รายชื่อครูและรหัสเก็บใน Script Properties (ตั้งที่ระบบแอดมิน) ไม่เขียนไว้ในโค้ด
var KRU_CORE = ['th', 'ma', 'sci', 'soc', 'his', 'pe', 'art', 'work', 'eng', 'cor'];
function kruList_() { try { var v = JSON.parse(props_().getProperty('KRU') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
function kruOf_(pin) {
  pin = String(pin || '');
  if (!/^\d{4,6}$/.test(pin)) return null;
  return kruList_().filter(function (k) { return String(k.pin) === pin; })[0] || null;
}
function kruCan_(k, level, room, slot) {
  if (!k) return false;
  var c = level + '/' + room, subs = k.subs || [];
  if (slot === 'pp6') return (k.pp6 || []).indexOf(c) >= 0;
  return subs.indexOf(c + '|' + slot) >= 0 || (KRU_CORE.indexOf(String(slot)) < 0 && subs.indexOf(c + '|+') >= 0);
}
/** need_ + ครูรายบุคคลต้องเป็นวิชา/ห้องของตัวเอง */
function needScope_(pin, flag, level, room, slot) {
  var role = need_(pin, flag);
  if (role === 'kru' && !kruCan_(kruOf_(pin), level, room, slot))
    throw new Error(slot === 'pp6' ? 'ห้องนี้ไม่ใช่ห้องประจำชั้น (ปพ.6) ของคุณ — กด "วิชาที่ฉันสอน" เพื่อเพิ่ม' : 'วิชา/ห้องนี้ไม่อยู่ในรายการที่คุณสอน — กด "วิชาที่ฉันสอน" เพื่อเพิ่ม');
  return role;
}
function noKru_(role) { if (role === 'kru') throw new Error('ส่วนนี้ใช้ได้เฉพาะระบบโรงเรียน/แอดมิน'); return role; }
function kruPublic_(k) { return k ? { id: k.id, name: k.name, subs: k.subs || null, pp6: k.pp6 || [] } : null; }
/** ครูแก้รายการวิชา/ห้องที่ตัวเองสอน และห้องประจำชั้น (ปพ.6) */
function api_saveMe(pin, json) {
  if (checkPin_(pin) !== 'kru') throw new Error('สำหรับครูรายบุคคลเท่านั้น');
  var v = JSON.parse(json || '{}');
  var okSub = function (x) { return /^[1-6]\/\d{1,2}\|[A-Za-z0-9_+\-]{1,40}$/.test(x); }, okCls = function (x) { return /^[1-6]\/\d{1,2}$/.test(x); };
  return withLock_(function () {
    var list = kruList_(), me = kruOf_(pin);
    list.forEach(function (k) {
      if (k.id !== me.id) return;
      if (Array.isArray(v.subs)) k.subs = v.subs.filter(okSub).slice(0, 300);
      if (Array.isArray(v.pp6)) k.pp6 = v.pp6.filter(okCls).slice(0, 30);
      me = k;
    });
    props_().setProperty('KRU', JSON.stringify(list));
    return kruPublic_(me);
  });
}
/** แอดมิน: รายชื่อครูและรหัส */
function api_kruList(pin) { if (checkPin_(pin) !== 'admin') throw new Error('เฉพาะผู้ดูแลระบบหลัก'); return kruList_(); }
function api_kruSave(pin, json) {
  if (checkPin_(pin) !== 'admin') throw new Error('เฉพาะผู้ดูแลระบบหลัก');
  var v = JSON.parse(json || '[]'), seen = {}, out = [];
  var fixed = [TEACHER_PIN, ADMIN_PIN, DIRECTOR_PIN].map(String);
  v.forEach(function (k, i) {
    var name = String(k.name || '').trim().slice(0, 80), p = String(k.pin || '').trim();
    if (!name) return;
    if (!/^\d{4}$/.test(p)) throw new Error('รหัสของ ' + name + ' ต้องเป็นตัวเลข 4 หลัก');
    if (fixed.indexOf(p) >= 0) throw new Error('รหัสของ ' + name + ' ซ้ำกับรหัสระบบ (ผอ./ระบบโรงเรียน/แอดมิน)');
    if (seen[p]) throw new Error('รหัส ' + p + ' ซ้ำกัน: ' + seen[p] + ' และ ' + name);
    seen[p] = name;
    out.push({ id: String(k.id || ('k' + Date.now().toString(36) + i)), name: name, pin: p, subs: Array.isArray(k.subs) ? k.subs : null, pp6: Array.isArray(k.pp6) ? k.pp6 : [] });
  });
  props_().setProperty('KRU', JSON.stringify(out));
  return out;
}
function props_() { return PropertiesService.getScriptProperties(); }
function cache_() { return CacheService.getScriptCache(); }

function rootFolder_() {
  try {
    return DriveApp.getFolderById(ROOT_FOLDER_ID);
  } catch (e) {
    throw new Error('เปิดโฟลเดอร์หลักใน Google Drive ไม่ได้ (ROOT_FOLDER_ID) กรุณาตรวจว่าบัญชีที่ติดตั้งสคริปต์มีสิทธิ์ "แก้ไข" โฟลเดอร์นั้น');
  }
}
function subFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
function classFolder_(entry) {
  var year = subFolder_(rootFolder_(), 'ปีการศึกษา ' + entry.year);
  return subFolder_(year, (entry.stage || 'ป') + '.' + entry.level + '-' + entry.room);
}
function safeName_(s) { return String(s).replace(/[\\/:*?"<>|#%]+/g, '-'); }
function trashById_(id) {
  if (!id) return;
  try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* ไม่มีไฟล์แล้ว */ }
}
// ดัชนีไฟล์: ปีปัจจุบันเก็บใน Script Properties (เร็ว) · ปีเก่าย้ายไปไฟล์ใน Drive อัตโนมัติเมื่อพื้นที่ใกล้เต็ม (Script Properties จุได้ ~500KB)
var ARCH_PROP = 'REC_ARCHIVE_ID', ARCH_LIMIT = 330000;
function readArch_() { var id = props_().getProperty(ARCH_PROP); if (!id) return {}; try { return JSON.parse(readText_(id) || '{}'); } catch (e) { return {}; } }
function writeArch_(m) { props_().setProperty(ARCH_PROP, writeText_(subFolder_(rootFolder_(), DATA_FOLDER_NAME), 'ดัชนีข้อมูลปีเก่า (ห้ามลบ).json', props_().getProperty(ARCH_PROP), JSON.stringify(m))); }
function propsKB_() { var a = props_().getProperties(), n = 0; Object.keys(a).forEach(function (k) { n += k.length + String(a[k]).length; }); return Math.round(n / 1024); }
function getEntry_(key) {
  var v = props_().getProperty(PROP_PREFIX + key);
  if (v) return JSON.parse(v);
  return readArch_()[key] || null;
}
function putEntry_(entry) {
  var arch = props_().getProperty(ARCH_PROP) ? readArch_() : null;
  if (arch && arch[entry.key] && !props_().getProperty(PROP_PREFIX + entry.key)) { arch[entry.key] = entry; writeArch_(arch); return; }
  props_().setProperty(PROP_PREFIX + entry.key, JSON.stringify(entry));
  archiveOld_();
}
function delEntry_(key) {
  props_().deleteProperty(PROP_PREFIX + key);
  if (props_().getProperty(ARCH_PROP)) { var a = readArch_(); if (a[key]) { delete a[key]; writeArch_(a); } }
}
// พื้นที่ใกล้เต็ม → ย้ายดัชนีของปีก่อนหน้าไปไฟล์ใน Drive
function archiveOld_() {
  var all = props_().getProperties(), n = 0;
  Object.keys(all).forEach(function (k) { n += k.length + String(all[k]).length; });
  if (n < ARCH_LIMIT) return 0;
  var cy = curYear_(), arch = readArch_(), moved = [];
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(PROP_PREFIX) !== 0) return;
    try { var e = JSON.parse(all[k]); if (+e.year < cy) { arch[e.key] = e; moved.push(k); } } catch (er) { /* ข้าม */ }
  });
  if (!moved.length) return 0;
  writeArch_(arch);
  moved.forEach(function (k) { props_().deleteProperty(k); });
  return moved.length;
}
function allEntries_() {
  var all = props_().getProperties(), out = [], seen = {};
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(PROP_PREFIX) === 0) { try { var e = JSON.parse(all[k]); seen[e.key] = 1; out.push(e); } catch (er) { /* ข้าม */ } }
  });
  if (all[ARCH_PROP]) { var a = readArch_(); Object.keys(a).forEach(function (k) { if (!seen[k]) out.push(a[k]); }); }
  return out;
}
// ฉบับก่อนหน้า: เก็บแบบย่อ (ประหยัดพื้นที่) · อ่านได้ทั้งแบบเก่า/ใหม่
function hx_(x) { return { dataId: x.d || x.dataId, fileId: x.f || x.fileId || null, at: x.t || x.at || 0, by: x.b || x.by || '', origName: x.o || x.origName || '', fileName: x.n || x.fileName || '' }; }
function hc_(x) { x = hx_(x); var o = { d: x.dataId, t: x.at }; if (x.fileId) o.f = x.fileId; if (x.by) o.b = String(x.by).slice(0, 40); if (x.origName && x.origName !== '(กรอกในระบบ)') o.o = String(x.origName).slice(0, 60); return o; }
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function webUrl_() { try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; } }

// ===== ไฟล์ข้อความใน Drive (พร้อมแคช) =====
function readText_(id) {
  if (!id) return null;
  var c = cache_(), k = 'f:' + id, v = c.get(k);
  if (v != null) return v;
  try { v = DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8'); } catch (e) { return null; }
  try { if (v.length < 95000) c.put(k, v, 600); } catch (e) { /* แคชเต็ม */ }
  return v;
}
function writeText_(folder, name, id, text) {
  var file = null;
  if (id) { try { file = DriveApp.getFileById(id); if (file.isTrashed()) file = null; } catch (e) { file = null; } }
  if (file) file.setContent(text);
  else file = folder.createFile(name, text, 'application/json');
  try { cache_().remove('f:' + file.getId()); } catch (e) { /* ไม่เป็นไร */ }
  return file.getId();
}

// ===== API หลังบ้าน =====
function api_ping(pin) {
  var role = checkPin_(pin);
  var root = rootFolder_();
  return { ok: true, rootUrl: role === 'admin' ? root.getUrl() : null, role: role, flags: flags_(), flagDefs: FLAG_DEFS, publicUrl: webUrl_(), curYear: curYear_(), curYearFixed: !!props_().getProperty('CUR_YEAR'), me: role === 'kru' ? kruPublic_(kruOf_(pin)) : null,
    pinDefault: role === 'admin' ? Object.keys(PIN_DEFAULTS).filter(function (k) { return !props_().getProperty('PIN_' + k); }) : null, storeKB: role === 'admin' ? propsKB_() : null };
}
/** จำนวนหลักของรหัส (ให้แป้นกดแสดงจุดครบ) — ไม่บอกตัวรหัส */
function api_pinInfo() { return { teacher: String(TEACHER_PIN || '').length, admin: String(ADMIN_PIN || '').length, director: String(DIRECTOR_PIN || '').length, kru: 4 }; }
/** แอดมินตั้ง/เปลี่ยนรหัส ระบบโรงเรียน · แอดมิน · ผู้อำนวยการ (ตัวเลข 4–12 หลัก ห้ามซ้ำกัน/ซ้ำรหัสครู) */
function api_setPins(pin, json) {
  if (checkPin_(pin) !== 'admin') throw new Error('เฉพาะผู้ดูแลระบบหลัก');
  var v = JSON.parse(json || '{}'), map = { teacher: 'TEACHER_PIN', admin: 'ADMIN_PIN', director: 'DIRECTOR_PIN' }, cur = { TEACHER_PIN: TEACHER_PIN, ADMIN_PIN: ADMIN_PIN, DIRECTOR_PIN: DIRECTOR_PIN };
  Object.keys(map).forEach(function (k) {
    if (v[k] == null || v[k] === '') return;
    var p = String(v[k]).trim();
    if (!/^\d{4,12}$/.test(p)) throw new Error('รหัสต้องเป็นตัวเลข 4–12 หลัก');
    cur[map[k]] = p;
  });
  var vals = [cur.TEACHER_PIN, cur.ADMIN_PIN, cur.DIRECTOR_PIN].map(String);
  if (vals[0] === vals[1] || vals[0] === vals[2] || vals[1] === vals[2]) throw new Error('รหัสทั้ง 3 ระบบต้องไม่ซ้ำกัน');
  var kp = kruList_().map(function (k) { return String(k.pin); });
  if (vals.some(function (x) { return kp.indexOf(x) >= 0; })) throw new Error('รหัสซ้ำกับรหัสครูรายบุคคล — เลือกรหัสอื่น');
  Object.keys(cur).forEach(function (k) { props_().setProperty('PIN_' + k, String(cur[k])); });
  logAct_(pin, 'เปลี่ยนรหัสเข้าใช้ระบบ', '');
  return { ok: true, lengths: { teacher: cur.TEACHER_PIN.length, admin: cur.ADMIN_PIN.length, director: cur.DIRECTOR_PIN.length } };
}
/** ตรวจรหัสจากแป้นตัวเลข (หน้าแรก/หลังบ้าน) */
function api_checkPin(pin) {
  try { return { role: checkPin_(pin) }; } catch (e) { return { role: null, locked: /LOCKED/.test(e.message) }; }
}
function api_getFlags(pin) { checkPin_(pin); return { flags: flags_(), defs: FLAG_DEFS }; }
function api_setFlags(pin, json) {
  if (checkPin_(pin) !== 'admin') throw new Error('เฉพาะผู้ดูแลระบบหลัก');
  var v = JSON.parse(json || '{}'), out = {};
  Object.keys(FLAG_DEFS).forEach(function (k) { out[k] = v[k] !== false; });
  props_().setProperty('FLAGS', JSON.stringify(out));
  return out;
}
function api_list(pin) { checkPin_(pin); return allEntries_(); }

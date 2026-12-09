/**
 * 시트를 표처럼 읽고 쓰는 도우미.
 * 한 줄 = 객체 하나, 열 이름 = 키. 한 번에 모아 읽고 모아 쓴다(시트 호출이 느리기 때문).
 */

function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  var sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('시트에 "' + name + '" 탭이 없어요. 메뉴 [독서 앱 > 처음 설정]을 실행하세요.');
  return sh;
}

/** 탭 전체를 읽는다. rows의 각 객체에는 시트의 줄 번호(_row)가 붙는다. */
function table_(name) {
  var sh = sheet_(name);
  var lr = sh.getLastRow(), lc = sh.getLastColumn();
  if (lr < 1 || lc < 1) return { sheet: sh, headers: [], rows: [] };
  var values = sh.getRange(1, 1, lr, lc).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var o = { _row: i + 1 }, empty = true;
    for (var j = 0; j < headers.length; j++) {
      if (!headers[j]) continue;
      var v = values[i][j];
      o[headers[j]] = v;
      if (v !== '' && v !== null) empty = false;
    }
    if (!empty) rows.push(o);
  }
  return { sheet: sh, headers: headers, rows: rows };
}

function rows_(name) { return table_(name).rows; }

function toRow_(headers, obj) {
  return headers.map(function (h) { return obj[h] === undefined || obj[h] === null ? '' : safeCell_(obj[h]); });
}

/** 학생이 쓴 글이 =, +, -, @로 시작하면 시트가 수식으로 읽지 않게 앞에 '를 붙인다. */
function safeCell_(v) {
  if (typeof v !== 'string' || !/^[=+\-@]/.test(v) || /^-?\d+(\.\d+)?$/.test(v)) return v;
  return "'" + v;
}

/** 객체 여러 개를 맨 아래에 한 번에 붙인다. */
function append_(name, objs) {
  if (!objs.length) return;
  var sh = sheet_(name);
  var headers = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  var data = objs.map(function (o) { return toRow_(headers, o); });
  sh.getRange(sh.getLastRow() + 1, 1, data.length, headers.length).setValues(data);
}

/** table_로 읽은 줄 하나를 고쳐 쓴다(obj의 _row 사용). */
function writeRow_(t, obj) {
  t.sheet.getRange(obj._row, 1, 1, t.headers.length).setValues([toRow_(t.headers, obj)]);
}

/** 탭의 내용(머리글 아래)을 통째로 바꾼다. */
function replaceAll_(name, objs) {
  var sh = sheet_(name);
  var lc = sh.getLastColumn();
  var headers = sh.getRange(1, 1, 1, lc).getValues()[0].map(String);
  var lr = sh.getLastRow();
  if (lr > 1) sh.getRange(2, 1, lr - 1, lc).clearContent();
  if (objs.length) {
    sh.getRange(2, 1, objs.length, headers.length).setValues(objs.map(function (o) { return toRow_(headers, o); }));
  }
}

/** table_로 읽은 줄 전체를 다시 쓴다(줄 수가 같거나 늘어난 경우). */
function rewrite_(t) {
  var lr = t.sheet.getLastRow();
  if (lr > 1) t.sheet.getRange(2, 1, lr - 1, t.headers.length).clearContent();
  if (t.rows.length) {
    t.sheet.getRange(2, 1, t.rows.length, t.headers.length).setValues(t.rows.map(function (o) { return toRow_(t.headers, o); }));
  }
}

/* ---------- 캐시: 자주 읽고 잘 안 바뀌는 탭 ---------- */

var CACHE_TABS_ = ['설정', '사용자', '관심 주제', '아이 말', '검색어 사전', '책의 종류', '활동'];

function cached_(key, fn) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var val = fn();
  try { cache.put(key, JSON.stringify(val), 600); } catch (e) { /* 100KB 넘으면 캐시 안 함 */ }
  return val;
}

function clearCache_() {
  CacheService.getScriptCache().removeAll(['config', 'users', 'taxonomy']);
}

/** 사람이 시트를 고치면 캐시를 비운다(단순 트리거). */
function onEdit(e) {
  try {
    var name = e && e.range ? e.range.getSheet().getName() : '';
    if (CACHE_TABS_.indexOf(name) >= 0) clearCache_();
  } catch (err) { /* 무시 */ }
}

/* ---------- 작은 도우미 ---------- */

function yes_(v) { return v === true || String(v).trim().toUpperCase() === 'Y' || String(v).trim() === 'TRUE'; }

function splitList_(v) {
  return String(v || '').split(/[,，]/).map(function (s) { return s.trim(); }).filter(String);
}

function norm_(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }

function today_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd');
}

function now_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
}

/** 시트가 날짜를 Date로 돌려줄 때도 'yyyy-MM-dd' 글자로 맞춘다. */
function dateStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd');
  return String(v || '').slice(0, 10);
}

/** 시트가 시각을 Date로 돌려줄 때도 'yyyy-MM-dd HH:mm' 글자로 맞춘다. */
function timeStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone() || 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  return String(v || '').slice(0, 16);
}

function daysBetween_(a, b) {
  var da = Date.parse(dateStr_(a)), db = Date.parse(dateStr_(b));
  if (isNaN(da) || isNaN(db)) return 9999;
  return Math.round((db - da) / 864e5);
}

function nextId_(rows, col, prefix) {
  var max = 0;
  rows.forEach(function (r) {
    var m = String(r[col] || '').match(/(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return prefix + String(max + 1).padStart(5, '0');
}

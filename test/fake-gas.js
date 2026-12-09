/* Apps Script 흉내(테스트용). Node와 브라우저 둘 다에서 돈다.
   시트처럼: 날짜 모양 글자는 Date로, 숫자 모양 글자는 숫자로 바꿔 저장한다(글자 서식 열 제외). */
(function (root) {
  var FAKE = root.FAKE = { email: '', props: {}, cache: {}, now: null, kakao: null, seq: 0, files: {}, made: {}, docs: {}, shared: [] };
  function chain() {
    var p = new Proxy(function () {}, { get: function (t, k) { if (k === 'build') return function () { return {}; }; return function () { return p; }; }, apply: function () { return p; } });
    return p;
  }
  function convert(v) {
    if (typeof v !== 'string') return v;
    if (v.charAt(0) === "'") return v.slice(1); // 시트처럼: 앞의 '는 '글자로 두기' 표시
    var m = v.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], (+m[4] || 0) - 9, +m[5] || 0, +m[6] || 0));
    if (/^-?\d+(\.\d+)?$/.test(v) && v.length < 15) return Number(v);
    return v;
  }
  function Sheet(ss, name) { this.ss = ss; this.name = name; this.data = []; this.textCols = {}; }
  Sheet.prototype = {
    getName: function () { return this.name; },
    getLastRow: function () { for (var i = this.data.length - 1; i >= 0; i--) if ((this.data[i] || []).some(function (x) { return x !== '' && x != null; })) return i + 1; return 0; },
    getLastColumn: function () { var m = 0; this.data.forEach(function (r) { for (var j = (r || []).length - 1; j >= 0; j--) if (r[j] !== '' && r[j] != null) { m = Math.max(m, j + 1); break; } }); return m; },
    getMaxColumns: function () { return Math.max(26, this.getLastColumn()); },
    getMaxRows: function () { return Math.max(1000, this.data.length); },
    getRange: function (r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); },
    insertColumnsAfter: function () {}, setFrozenRows: function () {}, setTabColor: function () {}, setColumnWidth: function () {},
    setName: function (n) { this.name = n; return this; },
    rows: function () { return this.data.map(function (r) { return (r || []).slice(); }); }
  };
  function Range(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
  Range.prototype = {
    getSheet: function () { return this.sh; },
    getValues: function () {
      var out = [];
      for (var i = 0; i < this.nr; i++) { var row = []; for (var j = 0; j < this.nc; j++) { var v = (this.sh.data[this.r - 1 + i] || [])[this.c - 1 + j]; row.push(v === undefined || v === null ? '' : (v instanceof Date ? new Date(v) : v)); } out.push(row); }
      return out;
    },
    setValues: function (vals) {
      if (vals.length !== this.nr || vals[0].length !== this.nc) throw new Error('setValues size mismatch ' + vals.length + 'x' + vals[0].length + ' vs ' + this.nr + 'x' + this.nc);
      for (var i = 0; i < this.nr; i++) {
        var ri = this.r - 1 + i; this.sh.data[ri] = this.sh.data[ri] || [];
        for (var j = 0; j < this.nc; j++) {
          var col = this.c + j, v = vals[i][j];
          this.sh.data[ri][col - 1] = this.sh.textCols[col] ? (v === '' ? '' : String(v).replace(/^'/, '')) : convert(v);
        }
      }
      return this;
    },
    clearContent: function () { for (var i = 0; i < this.nr; i++) { var row = this.sh.data[this.r - 1 + i]; if (row) for (var j = 0; j < this.nc; j++) row[this.c - 1 + j] = ''; } return this; },
    setNumberFormat: function (f) { if (f === '@') for (var j = 0; j < this.nc; j++) this.sh.textCols[this.c + j] = true; return this; },
    setFontWeight: function () { return this; }, setBackground: function () { return this; }, setNote: function () { return this; }, setDataValidation: function () { return this; },
    setWrap: function () { return this; }, setVerticalAlignment: function () { return this; }
  };
  function Spreadsheet(name) { this.sheets = [new Sheet(this, '시트1')]; this.name = name || ''; this.id = 'ss' + (++FAKE.seq); }
  Spreadsheet.prototype = {
    getSheetByName: function (n) { return this.sheets.filter(function (s) { return s.name === n; })[0] || null; },
    insertSheet: function (n, idx) { var s = new Sheet(this, n); this.sheets.splice(idx == null ? this.sheets.length : idx, 0, s); return s; },
    getSheets: function () { return this.sheets.slice(); }, getId: function () { return this.id; },
    deleteSheet: function (s) { this.sheets = this.sheets.filter(function (x) { return x !== s; }); }
  };
  var SS = new Spreadsheet();
  FAKE.ss = SS;
  root.SpreadsheetApp = {
    getActiveSpreadsheet: function () { return SS; }, openById: function () { return SS; },
    create: function (n) { var x = new Spreadsheet(n); FAKE.made[x.id] = x; return x; }, flush: function () {},
    getUi: function () { throw new Error('no ui'); }, newDataValidation: function () { return chain(); }
  };
  root.CacheService = { getScriptCache: function () { return {
    get: function (k) { return FAKE.cache[k] === undefined ? null : FAKE.cache[k]; },
    put: function (k, v) { if (String(v).length > 100000) throw new Error('too big'); FAKE.cache[k] = String(v); },
    removeAll: function (ks) { ks.forEach(function (k) { delete FAKE.cache[k]; }); }
  }; } };
  root.LockService = { getScriptLock: function () { return { waitLock: function () {}, tryLock: function () { return true; }, releaseLock: function () {} }; } };
  root.Session = { getActiveUser: function () { return { getEmail: function () { return FAKE.email; } }; }, getScriptTimeZone: function () { return 'Asia/Seoul'; } };
  root.PropertiesService = { getScriptProperties: function () { return { getProperty: function (k) { return FAKE.props[k] || null; }, setProperty: function (k, v) { FAKE.props[k] = String(v); } }; } };
  /* 드라이브·문서: 만든 것을 FAKE.files / FAKE.docs에 남긴다 */
  function Blob(data, mime, name) { this.data = data; this.mime = mime; this.name = name || ''; }
  Blob.prototype = { setName: function (n) { this.name = n; return this; }, getName: function () { return this.name; }, getContentType: function () { return this.mime; },
    getAs: function (m) { return new Blob(this.data, m, this.name); }, getDataAsString: function () { return typeof this.data === 'string' ? this.data : JSON.stringify(this.data); } };
  function File(id, blob) { this.id = id; this.blob = blob; this.trashed = false; this.viewers = []; }
  File.prototype = { getId: function () { return this.id; }, getName: function () { return this.blob.name; }, getUrl: function () { return 'https://drive.google.com/file/d/' + this.id + '/view'; },
    addViewer: function (e) { this.viewers.push(e); return this; }, setTrashed: function (t) { this.trashed = t; return this; }, isTrashed: function () { return this.trashed; },
    getAs: function (m) { return new Blob(this.blob.data, m, this.blob.name); } };
  function Folder(id, name) { this.id = id; this.name = name; this.trashed = false; }
  Folder.prototype = { getId: function () { return this.id; }, isTrashed: function () { return this.trashed; },
    createFile: function (b) { var f = new File('f' + (++FAKE.seq), b); f.folder = this.id; FAKE.files[f.id] = f; return f; } };
  FAKE.folders = {};
  root.DriveApp = {
    createFolder: function (n) { var f = new Folder('d' + (++FAKE.seq), n); FAKE.folders[f.id] = f; return f; },
    getFolderById: function (id) { if (!FAKE.folders[id]) throw new Error('no folder'); return FAKE.folders[id]; },
    getFileById: function (id) {
      if (FAKE.files[id]) return FAKE.files[id];
      if (FAKE.made[id]) return FAKE.files[id] = new File(id, new Blob(FAKE.made[id], 'sheet', FAKE.made[id].name));
      if (FAKE.docs[id]) return FAKE.files[id] = new File(id, new Blob(FAKE.docs[id].text.join('\n'), 'doc', FAKE.docs[id].name));
      throw new Error('no file ' + id);
    }
  };
  /* 문서: 모든 호출을 받아 주고, 글자는 text에 모은다 */
  function recorder(doc) {
    var p = new Proxy(function () {}, { get: function (t, k) {
      if (k === 'getId') return function () { return doc.id; };
      if (k === 'getParagraphs') return function () { return [p]; };
      return function () {
        for (var i = 0; i < arguments.length; i++) {
          var a = arguments[i];
          if (typeof a === 'string' && /^(setText|appendParagraph)$/.test(k)) doc.text.push(a);
          if (Array.isArray(a) && k === 'appendTable') a.forEach(function (r) { doc.text.push(r.join(' | ')); });
        }
        return p;
      };
    } });
    return p;
  }
  root.DocumentApp = { ParagraphHeading: { TITLE: 'TITLE' },
    create: function (n) { var d = { id: 'doc' + (++FAKE.seq), name: n, text: [] }; FAKE.docs[d.id] = d; var r = recorder(d); return { getId: function () { return d.id; }, getBody: function () { return r; }, saveAndClose: function () {} }; } };
  root.Utilities = { formatDate: function (d, tz, fmt) {
    var k = new Date(d.getTime() + 9 * 3600e3), p = function (n) { return String(n).padStart(2, '0'); };
    var s = k.getUTCFullYear() + '-' + p(k.getUTCMonth() + 1) + '-' + p(k.getUTCDate());
    if (fmt.indexOf('HH') >= 0) s += ' ' + p(k.getUTCHours()) + ':' + p(k.getUTCMinutes()) + (fmt.indexOf(':ss') >= 0 ? ':' + p(k.getUTCSeconds()) : '');
    return s;
  } };
  root.UrlFetchApp = { fetch: function (url, opt) {
    var ex = url.match(/spreadsheets\/d\/([^/]+)\/export\?format=xlsx/);
    if (ex) {
      var made = FAKE.made[ex[1]];
      var tabs = made.sheets.map(function (sh) { return { name: sh.name, rows: sh.rows() }; });
      return { getResponseCode: function () { return opt && opt.headers && opt.headers.Authorization ? 200 : 401; }, getBlob: function () { return new Blob(tabs, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); } };
    }
    var body = FAKE.kakao || { documents: [] };
    return { getResponseCode: function () { return 200; }, getContentText: function () { return JSON.stringify(url.indexOf('nl.go.kr') >= 0 ? { docs: [] } : body); } };
  } };
  root.ScriptApp = { getProjectTriggers: function () { return []; }, getOAuthToken: function () { return 'tok'; } };
  root.Utilities.newBlob = function (d, m, n) { return new Blob(d, m, n); };
  root.HtmlService = {};
})(typeof window !== 'undefined' ? window : globalThis);

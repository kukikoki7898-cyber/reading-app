/* 체험판 만들기: node test/demo.js → demo/ (가짜 시트와 지어낸 데이터로 브라우저 안에서 돈다) */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), dir = path.join(root, 'apps-script'), out = path.join(root, 'demo');
fs.mkdirSync(out, { recursive: true });
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const t = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const GS = ['Schema.gs', 'Db.gs', 'Code.gs', 'Books.gs', 'Logs.gs', 'Recommend.gs', 'Lists.gs', 'Dashboard.gs', 'Export.gs', 'SeedBooks.gs', 'Setup.gs'];
const runner = `<script>
window.confirm = function () { return true; };
staff_exportList = staff_exportLogs = function () { throw new Error('체험판에서는 파일을 만들지 않아요. 학교에 배포하면 드라이브에 PDF·엑셀이 생겨요.'); };
window.google = { script: { run: (function () { var s, f; var r = new Proxy({}, { get: function (t, k) {
  if (k === 'withSuccessHandler') return function (h) { s = h; return r; };
  if (k === 'withFailureHandler') return function (h) { f = h; return r; };
  return function () { var S = s, F = f, a = arguments; setTimeout(function () { try { S(JSON.parse(JSON.stringify(window[k].apply(null, a)) || 'null')); } catch (e) { F(e); } }, 120); };
} }); return r; })() } };
</script>`;
function build(page, file, as, simple) {
  const backend = `<script>${t('fake-gas.js')}</script>` + GS.map(f => `<script>${read(f)}</script>`).join('') +
    `<script>window.SEED_AS=${JSON.stringify(as)};</script><script>${t('seed.js')}</script>` + runner;
  const h = read(page + '.html')
    .replace('<base target="_top">', '')
    .replace("<?!= include('Styles'); ?>", read('Styles.html'))
    .replace("<?!= include('Common'); ?>", backend + read('Common.html'))
    .replace(/<\?= appName \?>/g, '우리 학년 책장')
    .replace('<?!= JSON.stringify(!!forceSimple) ?>', String(!!simple));
  fs.writeFileSync(path.join(out, file), h);
}
build('Student', 'student.html', 'kid1@s.kr', false);
build('Student', 'simple.html', '', true);
build('Staff', 'teacher.html', 'tch3@s.kr');
build('Staff', 'head.html', 'head3@s.kr');
build('Staff', 'librarian.html', 'lib@s.kr');
console.log(fs.readdirSync(out).join(' '));

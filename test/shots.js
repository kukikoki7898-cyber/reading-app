/* 화면 미리보기: node test/shots.js → test/out/*.png */
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const dir = path.join(__dirname, '..', 'apps-script'), out = path.join(__dirname, 'out');
fs.mkdirSync(out, { recursive: true });
const read = f => fs.readFileSync(path.join(dir, f), 'utf8');
const GS = ['Schema.gs', 'Db.gs', 'Code.gs', 'Books.gs', 'Logs.gs', 'Recommend.gs', 'Lists.gs', 'Dashboard.gs', 'Export.gs', 'SeedBooks.gs', 'Setup.gs'];
const runner = `<script>
window.google = { script: { run: (function () { var s, f; var r = new Proxy({}, { get: function (t, k) {
  if (k === 'withSuccessHandler') return function (h) { s = h; return r; };
  if (k === 'withFailureHandler') return function (h) { f = h; return r; };
  return function () { var S = s, F = f, a = arguments; setTimeout(function () { try { S(JSON.parse(JSON.stringify(window[k].apply(null, a)) || 'null')); } catch (e) { console.warn(e); F(e); } }, 30); };
} }); return r; })() } };
</script>`;
function build(page, opts) {
  let h = read(page + '.html');
  const backend = `<script>${fs.readFileSync(path.join(__dirname, 'fake-gas.js'), 'utf8')}</script>` +
    GS.map(f => `<script>${read(f)}</script>`).join('') + `<script>window.SEED_AS=${JSON.stringify(opts.as)};</script><script>${fs.readFileSync(path.join(__dirname, 'seed.js'), 'utf8')}</script>` + runner;
  h = h.replace("<?!= include('Styles'); ?>", read('Styles.html'))
    .replace("<?!= include('Common'); ?>", backend + read('Common.html'))
    .replace(/<\?= appName \?>/g, '우리 학년 책장')
    .replace('<?!= JSON.stringify(!!forceSimple) ?>', String(!!opts.simple));
  const file = path.join(out, opts.name + '.html');
  fs.writeFileSync(file, h);
  return 'file://' + file;
}
(async () => {
  const browser = await chromium.launch();
  const shoot = async (name, page, opts, vp, steps) => {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: Number(process.env.DSF) || opts.dsf || 1 });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
    await p.goto(build(page, Object.assign({ name }, opts)));
    await p.waitForTimeout(1200);
    if (steps) await steps(p);
    const wide = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await p.screenshot({ path: path.join(out, name + '.png'), fullPage: !!opts.full });
    console.log(name, 'overflow-x:', wide, errs.length ? 'ERRORS: ' + errs.join(' | ') : '');
    await ctx.close();
  };
  const desk = { width: 1280, height: 860 }, phone = { width: 390, height: 844 }, tab = { width: 720, height: 1000 };
  await shoot('home-desktop', 'Student', { as: 'kid1@s.kr', full: true }, desk);
  await shoot('home-phone', 'Student', { as: 'kid1@s.kr', full: true }, phone);
  await shoot('home-tablet', 'Student', { as: 'kid1@s.kr' }, tab);
  await shoot('simple-who-phone', 'Student', { as: '', simple: true, full: true }, phone, async p => {
    await p.click('[data-act=pick-grade][data-v="3"]'); await p.click('[data-act=pick-cls][data-v="2"]'); await p.click('[data-act=pick-num][data-v="15"]');
  });
  await shoot('simple-home-desktop', 'Student', { as: '', simple: true }, desk, async p => {
    await p.click('[data-act=pick-grade][data-v="3"]'); await p.click('[data-act=pick-cls][data-v="2"]'); await p.click('[data-act=pick-num][data-v="15"]');
    await p.click('[data-act=who-ok]'); await p.waitForTimeout(600);
  });
  await shoot('browse-phone', 'Student', { as: 'kid1@s.kr', full: true }, phone, async p => {
    await p.fill('#q', '소화'); await p.press('#q', 'Enter'); await p.waitForTimeout(600);
  });
  await shoot('book-desktop', 'Student', { as: 'kid1@s.kr' }, desk, async p => {
    await p.click('.spine >> nth=2'); await p.waitForTimeout(600);
  });
  await shoot('record-step2-phone', 'Student', { as: 'kid1@s.kr' }, phone, async p => {
    await p.click('.spine >> nth=4'); await p.waitForTimeout(500);
    await p.click('[data-act=start-record]'); await p.waitForTimeout(200);
    await p.click('[data-act=r-status][data-v="다 읽었어요"]'); await p.click('[data-act=r-star][data-v="4"]');
    await p.click('[data-act=r-next]'); await p.waitForTimeout(200);
  });
  await shoot('record-step5-desktop', 'Student', { as: 'kid1@s.kr' }, desk, async p => {
    await p.click('.spine >> nth=4'); await p.waitForTimeout(500);
    await p.click('[data-act=start-record]');
    await p.click('[data-act=r-status][data-v="다 읽었어요"]'); await p.click('[data-act=r-star][data-v="5"]');
    for (let i = 0; i < 4; i++) { if (i === 3) await p.click('[data-act=r-act][data-v="읽기만 했어요"]'); await p.click('[data-act=r-next]'); await p.waitForTimeout(100); }
    await p.check('#recsw'); await p.waitForTimeout(100);
    await p.click('[data-act=r-reason-chip] >> nth=1');
  });
  await shoot('done-phone', 'Student', { as: 'kid1@s.kr', full: true }, phone, async p => {
    await p.click('.spine >> nth=4'); await p.waitForTimeout(500);
    await p.click('[data-act=start-record]');
    await p.click('[data-act=r-status][data-v="다 읽었어요"]'); await p.click('[data-act=r-star][data-v="5"]');
    for (let i = 0; i < 4; i++) { if (i === 3) await p.click('[data-act=r-act][data-v="읽기만 했어요"]'); await p.click('[data-act=r-next]'); await p.waitForTimeout(100); }
    await p.click('[data-act=r-next]'); await p.waitForTimeout(800);
  });
  await shoot('dash-teacher-desktop', 'Staff', { as: 'tch3@s.kr', full: true }, desk, async p => {
    await p.click('[data-act=stu] >> nth=0'); await p.waitForTimeout(500);
    await p.hover('.cols .c >> nth=9'); await p.waitForTimeout(100);
  });
  await shoot('dash-teacher-phone', 'Staff', { as: 'tch3@s.kr', full: true }, phone);
  await shoot('dash-head-tablet', 'Staff', { as: 'head3@s.kr', full: true }, tab);
  await shoot('dash-lib-desktop', 'Staff', { as: 'lib@s.kr' }, desk);
  await shoot('dash-export-desktop', 'Staff', { as: 'tch3@s.kr' }, desk, async p => {
    await p.click('[data-act=exp-logs]'); await p.waitForTimeout(600);
    await p.locator('[data-act=exp-logs]').scrollIntoViewIfNeeded();
  });
  await shoot('staff-desktop', 'Staff', { as: 'head3@s.kr', full: true }, desk, async p => {
    await p.click('[data-act=tab][data-v=list]'); await p.waitForTimeout(200);
    await p.click('[data-act=open] >> nth=0'); await p.waitForTimeout(600);
    await p.click('[data-act=exp-list][data-v=pdf]'); await p.waitForTimeout(600);
  });
  await shoot('staff-phone', 'Staff', { as: 'lib@s.kr' }, phone, async p => {
    await p.click('[data-act=tab][data-v=list]'); await p.waitForTimeout(200);
    await p.click('[data-act=open] >> nth=0'); await p.waitForTimeout(600);
  });
  await browser.close();
})();

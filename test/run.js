/* 백엔드 전체 흐름 시험: node test/run.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
require('./fake-gas.js');
const dir = path.join(__dirname, '..', 'apps-script');
['Schema.gs', 'Db.gs', 'Code.gs', 'Books.gs', 'Logs.gs', 'Recommend.gs', 'Lists.gs', 'Dashboard.gs', 'Export.gs', 'SeedBooks.gs', 'Setup.gs'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.log('  ✗ ' + msg); } };
const throws = (fn, re, msg) => { try { fn(); fail++; console.log('  ✗ (no throw) ' + msg); } catch (e) { ok(re.test(e.message), msg + ' → ' + e.message); } };
const as = email => { FAKE.email = email; };
const clearRate = () => Object.keys(FAKE.cache).filter(k => k.startsWith('rl:')).forEach(k => delete FAKE.cache[k]);

console.log('1. 처음 설정');
setup(); setup(); // 두 번 실행해도 안전
ok(Object.keys(SCHEMA).every(n => FAKE.ss.getSheetByName(n)), '모든 탭이 생김');
ok(!FAKE.ss.getSheetByName('시트1'), '빈 시트1 지움');
ok(rows_('관심 주제').length === 12 && rows_('아이 말').length === 83, '관심 주제 12개, 아이 말 83개: ' + rows_('아이 말').length);
const cfg = config_();
ok(cfg.year === 2027 && cfg.classesPerGrade.join() === '4,4,4,4,4,4' && cfg.listSize === 20, '설정 읽기');

console.log('1-1. 궁동초 필독 목록 처음 값');
ok(cfg.schoolName === '궁동초등학교', '학교 이름: ' + cfg.schoolName);
ok(rows_('책').length === 166 && rows_('책 분류').length === 166, '책 166권(두 학년에 같은 책 1권): ' + rows_('책').length);
ok(rows_('책').every(b => /^97[89]\d{10}$/.test(String(b['ISBN'])) && b['표지 URL'] && b['등록 방식'] === '학교 필독 목록'), '모든 책에 ISBN·표지');
const seededCls = rows_('책 분류');
ok(seededCls.every(c => taxonomy_().wordTopic[c['대표 아이 말']] === c['대표 관심 주제'] && c['사서가 고침'] === 'Y'), '대표 아이 말은 앱의 아이 말, 사서가 고침 Y');
ok(seededCls.every(c => splitList_(c['함께 볼 아이 말']).every(w => taxonomy_().wordTopic[w])), '함께 볼 아이 말도 앱의 아이 말');
const pubLists = rows_('필독 목록').filter(l => l['상태'] === '공개' && Number(l['공개 학년도']) === 2027);
ok(pubLists.map(l => l['학년']).join() === '1,2,3,4,5,6', '학년별 공개 목록 6개');
ok([40, 40, 22, 25, 20, 20].every((n, i) => gradeList_(i + 1, []).books.length === n), '학년별 권수 40·40·22·25·20·20');
ok(gradeList_(1, []).books[0].title === '강아지똥' && gradeList_(6, []).books[19].title === '열세 살의 덩크 슛', '학교 목록 순서 그대로');
const fence = rows_('책').filter(b => b['제목'] === '담을 넘은 아이');
ok(fence.length === 1 && gradeList_(5, []).books[1].id === gradeList_(6, []).books[17].id, '5·6학년 같은 책은 한 권으로');
ok(api_search({ q: '똥푸' }).some(b => b.title === '쿵푸 아니고 똥푸'), '함께 찾을 말로 찾기');
ok(api_search({ q: '구제역' }).length === 2, '함께 찾을 말 "구제역" → 2권');
setup();
ok(rows_('책').length === 166 && rows_('필독 목록 도서').length === 167, '다시 실행해도 두 번 넣지 않음');
// 아래 시험은 빈 책장에서 시작한다
['책', '책 분류', '필독 목록', '필독 목록 도서'].forEach(n => replaceAll_(n, []));
clearCache_();

// 사용자: 예시 줄 대신 시험 명단
replaceAll_('사용자', [
  { '이메일': 'lib@s.kr', '역할': '사서', '표시 이름': '사서쌤', '활성': 'Y' },
  { '이메일': 'head3@s.kr', '역할': '부장', '학년': 3, '표시 이름': '3학년부장', '활성': 'Y' },
  { '이메일': 'tch@s.kr', '역할': '담임', '학년': 3, '반': 1, '표시 이름': '담임', '활성': 'Y' },
  { '이메일': 'kid1@s.kr', '역할': '학생', '학년': 3, '반': 1, '번호': 1, '표시 이름': '하늘', '보호자 동의': 'Y', '활성': 'Y' },
  { '이메일': 'kid2@s.kr', '역할': '학생', '학년': 3, '반': 2, '번호': 2, '표시 이름': '바다', '보호자 동의': 'Y', '활성': 'Y' },
  { '이메일': 'nokid@s.kr', '역할': '학생', '학년': 3, '반': 2, '번호': 3, '표시 이름': '동의없음', '보호자 동의': 'N', '활성': 'Y' },
  { '이메일': 'six@s.kr', '역할': '학생', '학년': 6, '반': 1, '번호': 1, '표시 이름': '졸업생', '보호자 동의': 'Y', '활성': 'Y' }
]);
clearCache_();

console.log('2. 책 등록·찾기');
const tax = taxonomy_();
const topicWords = tax.topics.map(t => t.words);
const BOOKS = [];
for (let i = 0; i < 40; i++) {
  const t = i % 12, w = topicWords[t][i % topicWords[t].length];
  const id = api_addBook({ title: '시험책 ' + (i + 1) + ' ' + w, author: '지은이' + (i % 7), isbn: String(9788900000000 + i), publisher: '출판사' }).id;
  BOOKS.push({ id, word: w, topic: tax.topics[t].name, type: tax.types[i % 7].name });
}
ok(BOOKS[0].id === 'B00001' && BOOKS[39].id === 'B00040', '책 ID 차례로');
ok(api_addBook({ title: '아무거나', isbn: '9788900000000' }).id === 'B00001', '같은 ISBN은 같은 책');
ok(rows_('책').length === 40, '책 40권');
ok(typeof rows_('책')[0]['ISBN'] === 'string', 'ISBN은 글자로 저장');

console.log('3. 간편 기록 저장');
const save = (who, b, extra) => api_saveLog(Object.assign({ mode: 'simple', who, bookId: b.id, status: '다 읽었어요', finishedOn: 'today', rating: 5, comment: '재미있어요',
  words: [b.word], type: b.type, acts: ['읽기만 했어요'], recommend: true, reason: '재밌어요', scope: '우리 학교' }, extra || {}));
// 3학년 4개 반 × 6명, 책 0–11은 많이, 12–23은 조금
let n = 0;
for (let cls = 1; cls <= 4; cls++) for (let num = 1; num <= 6; num++) {
  clearRate();
  const who = { grade: 3, cls, num };
  for (let k = 0; k < 6; k++) {
    const b = BOOKS[(cls * 3 + num + k * 2) % 24];
    save(who, b, { rating: 3 + ((num + k) % 3) }); n++;
  }
}
ok(rows_('독서 기록').length === n, '간편 기록 ' + n + '건 저장');
const r1 = save({ grade: 3, cls: 1, num: 1 }, BOOKS[4], { rating: 2 });
ok(rows_('독서 기록').length === n || r1.updated, '같은 번호·같은 책은 고쳐 쓰기');
ok(rows_('책 분류').length > 0, '처음 기록한 책은 바로 분류가 생김');
ok(api_search({ q: '소화' }).length >= 0, '검색 실행');

// 검사
throws(() => save({ grade: 3, cls: 9, num: 1 }, BOOKS[0]), /반을/, '없는 반');
throws(() => save({ grade: 3, cls: 1, num: 1 }, BOOKS[0], { rating: null, comment: '' }), /별점/, '별점·감상 둘 다 없음');
throws(() => save({ grade: 3, cls: 1, num: 1 }, BOOKS[0], { words: [] }), /이야기/, '아이 말 없음');
throws(() => save({ grade: 3, cls: 1, num: 1 }, BOOKS[0], { type: '잡지' }), /종류/, '없는 종류');
const three = api_saveLog({ mode: 'simple', who: { grade: 2, cls: 1, num: 1 }, bookId: BOOKS[30].id, status: '다 읽었어요', rating: 4, words: topicWords[0].slice(0, 3), type: '그림책', acts: ['글쓰기'] });
ok(rows_('독서 기록').filter(r => r['기록 ID'] === three.logId)[0]['아이 말'].split(',').length === 2, '아이 말은 2개까지만');
const notDone = api_saveLog({ mode: 'simple', who: { grade: 2, cls: 1, num: 1 }, bookId: BOOKS[31].id, status: '읽는 중', rating: 4, words: [topicWords[1][0]], type: '그림책', acts: ['글쓰기'], recommend: true, reason: 'x' });
ok(rows_('독서 기록').filter(r => r['기록 ID'] === notDone.logId)[0]['후배 추천'] === '', '다 읽지 않은 책은 추천 안 됨');
// 금지어
let st = table_('설정'); let ban = st.rows.filter(r => r['항목'] === '금지어')[0]; ban['값'] = '바보'; writeRow_(st, ban); clearCache_();
throws(() => save({ grade: 2, cls: 1, num: 1 }, BOOKS[32], { comment: '완전 바 보 같아' }), /고운 말/, '금지어(띄어 써도)');
// 하루 한도
clearRate();
throws(() => { for (let k = 0; k < 12; k++) save({ grade: 5, cls: 1, num: 9 }, BOOKS[k]); }, /오늘은 10권/, '하루 기록 한도');
// 1분 한도
clearRate();
throws(() => { for (let k = 0; k < 70; k++) save({ grade: 4, cls: 1 + (k % 4), num: 1 + Math.floor(k / 4) }, BOOKS[k % 40]); }, /1분 뒤/, '1분 저장 한도');
clearRate();

console.log('4. 로그인 학생');
as('kid1@s.kr');
let boot = api_bootstrap(false);
ok(boot.mode === 'login' && boot.me.name === '하늘', '로그인 학생으로 들어옴');
ok(Array.isArray(boot.recs) && boot.recs.length === 5, '기록이 없어도 추천 5권(필독 목록 없으면 점수순): ' + boot.recs.length);
const kidSave = p => api_saveLog(Object.assign({ mode: 'login', status: '다 읽었어요', finishedOn: 'yesterday', rating: 5, words: [], type: '', acts: ['관찰하기'], recommend: true, reason: '최고' }, p));
// 동물과 식물(6번째 주제) 책을 좋아함
const animal = BOOKS.filter(b => b.topic === '동물과 식물');
let res;
for (const b of animal.slice(0, 3)) res = kidSave({ bookId: b.id, words: [b.word], type: b.type });
ok(res.recs.length === 5, '저장하면 추천 5권 다시 고름');
ok(res.recs.every(r => !animal.slice(0, 3).some(b => b.id === r.id)), '읽은 책은 추천 안 함');
ok(res.recs.every(r => r.reason), '모든 추천에 이유');
console.log('    추천:', res.recs.map(r => r.title + ' — ' + r.reason).join(' | '));
ok(res.recs.some(r => r.reason === '새로운 주제도 읽어 볼까?'), '넓히기 1권');
const kid1Logs = rows_('독서 기록').filter(r => r['학생 키'] === 'kid1@s.kr');
ok(kid1Logs.length === 3 && kid1Logs[0]['접속 방식'] === '로그인' && kid1Logs[0]['반'] === 1, '로그인 기록에 접속 방식·반');
const target = res.recs[0];
const after = api_recReaction(target.id, '관심 없어요');
ok(!after.some(r => r.id === target.id), '관심 없어요 누른 책은 다시 안 나옴');
recomputeAllRecs_();
ok(!currentRecs_('kid1@s.kr').some(r => r.id === target.id), '밤 집계 뒤에도 안 나옴');
as('nokid@s.kr');
ok(api_bootstrap(false).mode === 'simple', '보호자 동의 없으면 간편 기록');
throws(() => kidSave({ bookId: BOOKS[0].id, words: [BOOKS[0].word], type: BOOKS[0].type }), /로그인 정보/, '동의 없는 학생은 로그인 저장 불가');
as('');
ok(api_bootstrap(true).mode === 'simple' && !api_bootstrap(true).recs, '간편 기록 주소는 추천·기록 없음');
as('kid1@s.kr');
ok(api_bootstrap(true).mode === 'simple', '?mode=simple이면 로그인 학생도 간편 기록');

console.log('5. 매일 밤 집계');
nightly();
const cls = rows_('책 분류');
ok(cls.length >= 24, '분류 ' + cls.length + '권');
const c0 = cls.filter(r => r['책 ID'] === BOOKS[1].id)[0];
ok(c0['대표 아이 말'] === BOOKS[1].word && c0['대표 관심 주제'] === BOOKS[1].topic, '대표 아이 말·주제 자동');
let ct = table_('책 분류'); let fix = ct.rows.filter(r => r['책 ID'] === BOOKS[1].id)[0];
fix['대표 아이 말'] = '곤충'; fix['대표 관심 주제'] = '동물과 식물'; fix['사서가 고침'] = 'Y'; writeRow_(ct, fix);
nightly();
ok(rows_('책 분류').filter(r => r['책 ID'] === BOOKS[1].id)[0]['대표 아이 말'] === '곤충', '사서가 고친 분류는 유지');
const pool = rows_('추천 풀').filter(r => r['학년'] === 3);
ok(pool.length > 0 && pool.some(r => r['후보 조건'] === 'Y'), '3학년 추천 풀 ' + pool.length + '권');
ok(pool.every(r => r['후보 조건'] !== 'Y' || (r['추천 학생 수'] >= 3 && r['추천 학급 수'] >= 2)), '후보 조건 3명·2학급');
ok(api_search({ q: '곤충' }).some(b => b.id === BOOKS[1].id), '사서가 바꾼 아이 말로 찾기');
ok(api_search({ q: '소화' }).every(b => [b.word].concat(b.also).includes('음식이 몸속을 지나가는 길') || b.title.includes('소화')), '교과서 용어 → 아이 말');
const tA = api_search({ topic: BOOKS[2].topic, type: BOOKS[2].type }).map(b => b.id).join();
const tB = api_search({ type: BOOKS[2].type, topic: BOOKS[2].topic }).map(b => b.id).join();
ok(tA && tA === tB, '주제→종류와 종류→주제가 같은 결과');

console.log('6. 필독 목록 만들기·승인');
as('tch@s.kr');
throws(() => staff_buildList(3, 'next'), /부장·사서만/, '담임은 목록을 못 만듦');
as('kid1@s.kr');
throws(() => staff_bootstrap(), /교사 화면/, '학생은 교사 화면 불가');
as('head3@s.kr');
let d = staff_buildList(3, 'next');
const inc = d.items.filter(i => i.included);
ok(d.list.id === '2028-3-v1' && d.list.status === '초안', '내년 3학년 초안 ' + d.list.id);
ok(d.items.length <= 30 && inc.length <= 20, '후보 ' + d.items.length + '권, 포함 ' + inc.length + '권');
const per = {}; inc.forEach(i => per[i.topic] = (per[i.topic] || 0) + 1);
ok(Math.max(...Object.values(per)) <= 6, '한 주제 6권 이하: ' + JSON.stringify(per));
ok(Object.keys(per).length >= Math.min(4, new Set(d.items.map(i => i.topic)).size), '최소 4개 주제');
const out1 = inc[0].bookId;
throws(() => staff_setItem(d.list.id, out1, false, ''), /사유/, '뺄 때 사유 필요');
d = staff_setItem(d.list.id, out1, false, '연령 부적합');
ok(!d.items.filter(i => i.bookId === out1)[0].included && d.list.status === '검토 중', '제외하면 검토 중');
d = staff_addItem(d.list.id, BOOKS[39].id);
ok(d.items.some(i => i.bookId === BOOKS[39].id && i.source === '교사 추가'), '교사 추가');
d = staff_approve(d.list.id);
ok(d.list.headBy === '3학년부장' && d.list.status === '검토 중', '부장 승인만으로는 공개 안 됨');
as('lib@s.kr');
d = staff_setItem(d.list.id, out1, true, '');
ok(!d.list.headBy, '승인 뒤 고치면 승인이 풀림');
d = staff_approve(d.list.id);
as('head3@s.kr');
d = staff_approve(d.list.id);
ok(d.list.status === '공개' && d.list.libBy === '사서쌤' && d.list.headBy, '두 사람 승인 → 공개');
throws(() => staff_setItem(d.list.id, out1, false, '기타'), /공개된 목록/, '공개된 목록은 고칠 수 없음');
const v2 = staff_newVersion(d.list.id);
ok(v2.list.id === '2028-3-v2' && v2.items.length === d.items.length, '새 버전 초안 복사');
as('lib@s.kr'); staff_approve(v2.list.id); as('head3@s.kr'); staff_approve(v2.list.id);
ok(rows_('필독 목록').filter(l => l['목록 ID'] === '2028-3-v1')[0]['상태'] === '지난 버전', '새 버전 공개되면 이전은 지난 버전');

// 첫해 목록(올해 공개)
let f = staff_buildList(3, 'first');
ok(f.list.id === '2027-3-v1' && f.items.length === 0, '첫해 빈 목록');
BOOKS.slice(20, 28).forEach(b => { f = staff_addItem(f.list.id, b.id); });
as('lib@s.kr'); staff_approve(f.list.id); as('head3@s.kr'); f = staff_approve(f.list.id);
ok(f.list.status === '공개', '첫해 목록 공개');
as('');
const gl = api_gradeList(3);
ok(gl.published && gl.books.length === 8, '학생이 3학년 필독 목록을 봄');

console.log('7. 맞춤 추천과 필독 목록');
as('kid2@s.kr');
boot = api_bootstrap(false);
console.log('    kid2:', JSON.stringify(boot.recs.map(r=>[r.id,r.reason]))); ok(boot.recs.length === 5 && boot.recs.every(r => r.reason === '우리 학년 필독 도서예요'), '기록이 적으면 필독 목록에서 추천');
as('kid1@s.kr');
res = kidSave({ bookId: BOOKS[20].id, words: [BOOKS[20].word], type: BOOKS[20].type, rating: 4 });
boot = api_bootstrap(false);
ok(boot.list.books.filter(b => b.id === BOOKS[20].id)[0].status === '다 읽었어요', '필독 목록에 읽음 표시');
const recRows = rows_('맞춤 추천').filter(r => r['학생 이메일'] === 'kid1@s.kr');
ok(recRows.filter(r => r['현재 추천'] === 'Y').length === 5, '현재 추천 5줄');
ok(recRows.some(r => r['반응'] === '관심 없어요'), '관심 없어요 기억');

console.log('8. 책 정보·신고');
const det = api_bookDetail(BOOKS[1].id, 3);
ok(det.book.id === BOOKS[1].id && det.readers > 0, '책 정보');
ok(det.reasons.length === 0, '올해 추천 이유는 아직 후배에게 안 보임');
ok(det.comments.length > 0, '우리 학교 공개 감상은 보임');
api_report(det.comments[0].id, '부적절한 내용', { grade: 3, cls: 1, num: 1 });
api_report(det.comments[0].id, '부적절한 내용', { grade: 3, cls: 1, num: 1 });
as('lib@s.kr');
const reps = staff_reports();
ok(reps.length === 1, '같은 사람 신고는 한 번만');
staff_resolveReport(reps[0].id, true);
ok(!api_bookDetail(BOOKS[1].id, 3).comments.some(c => c.id === det.comments[0].id), '숨긴 감상은 안 보임');
ok(staff_reports().length === 0, '신고 처리 완료');

console.log('8-1. 교사 대시보드');
append_('사용자', [{ '역할': '학생', '학년': 3, '반': 1, '번호': 7, '표시 이름': '조용이', '활성': 'Y' }]); // 이메일 없는 명단 줄
clearCache_();
as('tch@s.kr');
let db = staff_dashboard(1, 4);
ok(db.scope.grade === 3 && db.scope.cls === 1 && db.scope.fixed === 'class', '담임은 자기 반으로 고정');
ok(db.figures.logs > 0 && db.figures.active >= 6, '기록 ' + db.figures.logs + '건, 참여 ' + db.figures.active + '명');
ok(db.hasRoster && db.missing.some(m => m.num === 7 && m.name === '조용이'), '명단에 있고 기록 없는 학생 = 미참여');
const s1 = db.students.filter(s => s.num === 1)[0];
ok(s1.name === '하늘' && /로그인/.test(s1.mode) && /간편/.test(s1.mode), '로그인·간편 기록을 한 학생으로 합침: ' + s1.mode);
ok(db.topics.reduce((a, t) => a + t.n, 0) > 0 && db.types.length === 7, '주제·종류 분포');
ok(db.weeks.length === 10 && db.weeks[9].n > 0, '최근 10주, 이번 주 ' + db.weeks[9].n + '건');
ok(db.figures.threeBooks.of === db.students.length && db.figures.recommend.pct !== null, '지표 계산');
ok(db.groups.length === 0, '한 반만 볼 땐 비교 없음');
throws(() => staff_studentLogs(3, 2, 1), /볼 수 있는/, '담임은 다른 반 학생 기록 못 봄');
ok(staff_studentLogs(3, 1, 1).length >= 3, '자기 반 학생 기록 펼쳐 보기');
as('head3@s.kr');
db = staff_dashboard(5, 0);
ok(db.scope.grade === 3 && db.groupBy === 'cls' && db.groups.length === 4, '부장은 자기 학년, 반끼리 비교 ' + db.groups.length);
as('lib@s.kr');
db = staff_dashboard(0, 0);
ok(db.scope.label === '전교' && db.groupBy === 'grade' && db.groups.some(g => g.key === 2) && db.groups.some(g => g.key === 4), '사서는 전교, 학년끼리 비교');
db = staff_dashboard(4, 0);
ok(!db.hasRoster && db.missing.length === 0 || db.missing.every(m => !m.name), '명단 없는 학년은 빠진 번호로 짐작');
// 신고 범위
const other = rows_('독서 기록').filter(r => r['학년'] === 3 && r['반'] === 2 && r['한 줄 감상'])[0];
api_report(other['기록 ID'], '나쁜 말', { grade: 3, cls: 2, num: 5 });
as('tch@s.kr');
ok(staff_reports().length === 0 && staff_bootstrap().openReports === 0, '담임은 다른 반 신고 안 보임');
const repId = rows_('신고').filter(r => r['처리 상태'] === '접수')[0]['신고 ID'];
throws(() => staff_resolveReport(repId, false), /맡은 반/, '담임은 다른 반 신고 처리 불가');
as('head3@s.kr');
ok(staff_reports().length === 1, '부장은 자기 학년 신고 보임');
staff_resolveReport(repId, false);

console.log('8-2. 수식 막기');
ok(toRow_(['a', 'b', 'c'], { a: '=HYPERLINK("x")', b: '-3', c: '+82 10' }).join('|') === "'=HYPERLINK(\"x\")|-3|'+82 10", "=, + 로 시작하는 글 앞에 '");
clearRate();
const inj = save({ grade: 3, cls: 4, num: 9 }, BOOKS[5], { comment: '=IMPORTXML("http://x")' });
ok(rows_('독서 기록').filter(r => r['기록 ID'] === inj.logId)[0]['한 줄 감상'] === '=IMPORTXML("http://x")', '감상은 글자 그대로 저장');

console.log('8-3. 내보내기');
as('tch@s.kr');
let ex1 = staff_exportLogs(0, 0);
const f1 = Object.values(FAKE.files).filter(f => f.getName() === ex1.name)[0];
ok(/2027학년도 3학년 1반 독서 기록/.test(ex1.name) && /\.xlsx$/.test(ex1.name), '담임 반 독서 기록 엑셀: ' + ex1.name);
ok(f1 && f1.viewers.includes('tch@s.kr') && /uc\?export=download&id=/.test(ex1.download), '요청한 선생님만 보기 권한 + 내려받기 주소');
const tabs = f1.blob.data;
ok(tabs.map(t => t.name).join() === '생기부 참고,독서 기록', '탭 두 개');
const kidRow = tabs[0].rows.filter(r => r[2] === 1)[0];
ok(kidRow[3] === '하늘' && kidRow[4] >= 3 && /시험책/.test(kidRow[5]) && kidRow[7], '생기부 참고 줄: ' + kidRow.slice(3, 8).join(' / '));
ok(tabs[0].rows.some(r => r[3] === '조용이' && r[4] === 0), '기록 없는 학생도 줄이 있음');
ok(Object.values(FAKE.made).every(m => FAKE.files[m.id] && FAKE.files[m.id].trashed), '임시 시트는 휴지통으로');
const folder1 = FAKE.props.EXPORT_FOLDER_ID;
staff_exportLogs(3, 1);
ok(FAKE.props.EXPORT_FOLDER_ID === folder1 && Object.values(FAKE.files).filter(f => f.folder === folder1).length === 2, '같은 폴더에 쌓임');
as('lib@s.kr');
throws(() => staff_exportLogs(0, 0), /학년을/, '전교 독서 기록은 학년을 골라야 함');
const pub = rows_('필독 목록').filter(l => l['상태'] === '공개' && l['추천 집계 학년도'])[0]['목록 ID'];
const pdf = staff_exportList(pub, 'pdf');
const pf = Object.values(FAKE.files).filter(f => f.getName() === pdf.name)[0];
const doc = Object.values(FAKE.docs).pop();
ok(/\.pdf$/.test(pdf.name) && pf.blob.mime === 'application/pdf', 'PDF 파일: ' + pdf.name);
ok(doc.text.some(t => /3학년 필독 도서 \d+권/.test(t)) && doc.text.some(t => /사서교사 사서쌤/.test(t)), '제목·승인자');
ok(doc.text.filter(t => /^\d+ \| 시험책/.test(t)).length === rows_('필독 목록 도서').filter(i => i['목록 ID'] === pub && i['포함'] === 'Y').length, '포함한 책만 표에');
ok(FAKE.files[doc.id] && FAKE.files[doc.id].trashed, '임시 문서는 휴지통으로');
const xl = staff_exportList(pub, 'xlsx');
const xt = Object.values(FAKE.files).filter(f => f.getName() === xl.name)[0].blob.data;
ok(xt[0].name === '필독 목록' && xt[0].rows.length - 1 === doc.text.filter(t => /^\d+ \| 시험책/.test(t)).length && xt[1].name === '뺀 후보', '필독 목록 엑셀 두 탭');
ok(xt[0].rows.slice(1).some(r => r[7]), '선배 한마디 들어감');

console.log('9. 외부 도서·새 학년도');
FAKE.props.KAKAO_REST_KEY = 'x';
FAKE.kakao = { documents: [{ title: '곤충 도감', authors: ['김작가'], publisher: '보림', isbn: '8900000000 9788900000001', thumbnail: 'https://img/x.jpg' }] };
const ex = api_externalSearch('곤충 도감');
ok(ex.items.length === 1 && ex.items[0].isbn === '9788900000001' && ex.items[0].existingId === 'B00002', '카카오 결과 + 이미 있는 책 표시');
delete FAKE.props.KAKAO_REST_KEY;
ok(/키가 아직 없어요/.test(api_externalSearch('x').error), '키 없으면 안내');
newSchoolYear();
clearCache_();
ok(config_().year === 2028, '학년도 +1');
const us = rows_('사용자');
ok(us.filter(u => u['이메일'] === 'kid1@s.kr')[0]['학년'] === 4 && us.filter(u => u['이메일'] === 'kid1@s.kr')[0]['반'] === '', '학생 진급, 반 비움');
ok(us.filter(u => u['이메일'] === 'six@s.kr')[0]['활성'] === 'N', '6학년 졸업');
as('');
ok(api_gradeList(3).books.length === d.items.filter(i => i.included).length || api_gradeList(3).published, '새 학년도에 작년 추천 목록이 공개됨');
const det2 = api_bookDetail(BOOKS[1].id, 3);
ok(det2.reasons.length > 0 && det2.reasons[0].who === '작년 3학년 선배', '새 학년도엔 선배 추천 이유가 보임: ' + (det2.reasons[0] || {}).who);

console.log(`\n통과 ${pass}, 실패 ${fail}`);
process.exit(fail ? 1 : 0);

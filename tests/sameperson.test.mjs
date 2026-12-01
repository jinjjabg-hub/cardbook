// 같은 사람 판정(2026-11 감사 ST-01): 앱(index.html _cbSameKeys)과 저장 버튼(save-to-cardbook.js _cbSamePerson)이 같은 규칙인지,
// 이름만 같은 다른 사람을 합치지 않는지 — 두 파일에서 함수 본문을 그대로 꺼내 같은 사례로 확인
import { readFileSync } from 'fs';
import assert from 'assert';
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fn = (s, head) => { const i = s.indexOf(head); assert.ok(i >= 0, head); return s.slice(i, s.indexOf('\n}', i) + 2); };
const html = src('../index.html'), btn = src('../save-to-cardbook.js');
const app = new Function(fn(html, 'function cbUrlKey(url){') + fn(html, 'function _cbSameKeys(a, b) {') +
  '\nreturn (a, b) => (a.name||"").trim() === (b.name||"").trim() && !!(a.name||"").trim() && _cbSameKeys(a, b);')();
const save = new Function(fn(btn, 'function _cbNormUrl(url) {') + fn(btn, 'function _cbSamePerson(a, b) {') + '\nreturn _cbSamePerson;')();

const AC = id => 'https://jinjjabg-hub.github.io/autocard/c/?id=' + id;
const cases = [
  // [기존 카드, 새 카드, 같은 사람?, 설명]
  [{ name: '김민수', phone: '010-1111-2222' }, { name: '김민수', phone: '01011112222' }, true, '이름·전화 같음(표기만 다름)'],
  [{ name: '김민수', phone: '010-1111-2222' }, { name: '김민수', phone: '+82 10-1111-2222' }, true, '국가번호 표기'],
  [{ name: '김민수', phone: '010-1111-2222' }, { name: '김민수', phone: '010-9999-8888' }, false, '이름 같고 전화 다름'],
  [{ name: '김민수', phone: '010-1111-2222', email: 'a@x.com' }, { name: '김민수', phone: '010-9999-8888', email: 'a@x.com' }, false, '전화가 다르면 이메일이 같아도 다른 사람'],
  [{ name: '김민수' }, { name: '김민수', phone: '010-1111-2222' }, false, '기존 카드에 전화가 없고 이름만 같음(예전엔 합쳐짐)'],
  [{ name: '김민수', phone: '010-1111-2222' }, { name: '김민수' }, false, '새 카드에 전화 없음, 이름만 같음'],
  [{ name: '김민수' }, { name: '김민수' }, false, '이름만 있음'],
  [{ name: '김민수', email: 'Kim@X.com' }, { name: '김민수', email: 'kim@x.com ' }, true, '이메일 같음'],
  [{ name: '김민수', url: 'https://bizhome.bizmy.net/kim/' }, { name: '김민수', url: 'https://bizhome.bizmy.net/kim?ref=u1' }, true, '같은 비즈홈 주소'],
  [{ name: '김민수', url: AC('aaaaaa1') }, { name: '김민수', url: AC('bbbbbb2') }, false, '서로 다른 자동 명함(예전엔 주소가 같게 취급됨)'],
  [{ name: '김민수', url: AC('aaaaaa1') }, { name: '김민수', url: AC('aaaaaa1') + '&ref=x' }, true, '같은 자동 명함'],
  [{ name: '김민수', phone: '010-1111-2222' }, { name: '김민준', phone: '010-1111-2222' }, false, '이름이 다르면 다른 사람'],
];
for (const [a, b, same, why] of cases) {
  assert.equal(app(a, b), same, '앱: ' + why);
  assert.equal(save(a, b), same, '저장 버튼: ' + why);
}
// 저장 버튼이 이름·페이지 경로를 문서 ID로 쓰지 않는지(자동 명함은 경로가 모두 같아 서로 덮어썼음)
assert.ok(!/docId = cardData\.id \|\| cardData\.name/.test(btn), '이름을 문서 ID로 쓰지 않음');
assert.ok(btn.includes("if(!docId) docId = 'link-'"), '같은 사람이 없으면 새 문서');
console.log('SAME PERSON TESTS PASSED');

// 명함 업데이트 알림(2026-11 감사 SC-02): 화면은 Firestore에 직접 쓰지 못하고, Worker(/card/notice)가 명함 주인을 확인한 뒤 저장한다
// + 화면(index.html cbUrlKey)과 Worker(noticeKey)가 같은 주소에 같은 키를 만드는지(다르면 알림 뱃지가 안 뜸)
import { generateKeyPairSync } from 'crypto';
import { readFileSync } from 'fs';
import assert from 'assert';

// 1) 키 규칙: 두 파일에서 함수 본문을 그대로 꺼내 같은 주소를 넣어 비교
const grab = (file, head) => {
  const s = readFileSync(new URL(file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const i = s.indexOf(head); assert.ok(i >= 0, '함수를 못 찾음: ' + head);
  const j = s.indexOf('\n}', i);
  return new Function(s.slice(i, j + 2) + '\nreturn ' + head.match(/function (\w+)/)[1] + ';')();
};
const clientKey = grab('../index.html', 'function cbUrlKey(url){');
const workerKey = grab('./worker.mjs', 'function noticeKey(url) {');
const oldKey = url => { if (!url) return null; let u = String(url).trim().toLowerCase(); u = u.replace(/^https?:\/\//, '').replace(/#.*$/, '').replace(/\?.*$/, ''); u = u.replace(/index\.html$/, '').replace(/\/+$/, ''); return encodeURIComponent(u); };
const bizhome = ['https://bizhome.bizmy.net/kim/', 'https://bizhome.bizmy.net/kim/index.html', 'HTTPS://BizHome.bizmy.net/Kim#top', 'https://bizhome.bizmy.net/kim?ref=u9', 'https://example.com/autocardx/?id=abcdef1'];
const autocard = ['https://jinjjabg-hub.github.io/autocard/c/?id=AbC123xyz', 'https://jinjjabg-hub.github.io/autocard/c/?ref=u1&id=abc123xyz', 'https://jinjjabg-hub.github.io/cardbook/autocard/c/?id=zzz999', 'https://jinjjabg-hub.github.io/autocard/c/'];
for (const u of [...bizhome, ...autocard, '', null]) assert.equal(clientKey(u), workerKey(u), '화면과 Worker의 키가 다름: ' + u);
for (const u of bizhome) assert.equal(workerKey(u), oldKey(u), '비즈홈 키는 예전과 같음(이미 보낸 알림 유지): ' + u);
assert.notEqual(workerKey('https://jinjjabg-hub.github.io/autocard/c/?id=aaaaaa1'), workerKey('https://jinjjabg-hub.github.io/autocard/c/?id=bbbbbb2'), '자동 명함끼리 키가 섞이지 않음');

// 2) 저장 경로: 가짜 Google 로그인 확인 + 가짜 Firestore(문서 ID는 저장된 글자 그대로)
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = { FIREBASE_SA: JSON.stringify({ client_email: 'sa@x', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
const docs = {
  'autocards/abcdef1': { status: 'published', ownerUid: 'u1' },
  'autocards/draft01': { status: 'draft', ownerUid: 'u1' },
  'users/u2': { bizhomeUrl: 'https://bizhome.bizmy.net/kim/' },
  'users/u4': { bizhomeUrl: 'https://bizhome.bizmy.net/park' },
  'users/u5': { autocardUrl: 'https://jinjjabg-hub.github.io/autocard/c/?id=draft01' },
  ['dicaClaims/' + encodeURIComponent('bizhome.bizmy.net/lee')]: { uid: 'u3' },
  ['card_updates/' + encodeURIComponent('bizhome.bizmy.net/park')]: { ownerUid: 'u9', notice: '예전 알림' },
};
const enc = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { stringValue: v }]));
globalThis.fetch = async (url, opt = {}) => {
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes('identitytoolkit')) { const t = JSON.parse(opt.body).idToken; return J(/^u\d$/.test(t || '') ? { users: [{ localId: t }] } : { error: { message: 'INVALID_ID_TOKEN' } }); }
  if (url.includes('oauth2.googleapis.com')) return J({ access_token: 't', expires_in: 3600 });
  if (url.includes(':commit')) {
    for (const wr of JSON.parse(opt.body).writes) docs[wr.update.name.split('/documents/')[1]] = Object.fromEntries(Object.entries(wr.update.fields).map(([k, v]) => [k, v.stringValue]));
    return J({});
  }
  const m = url.match(/\/documents\/(.+)$/);
  if (m && !opt.method) { const d = docs[decodeURIComponent(m[1])]; return d ? J({ fields: enc(d), updateTime: 't' }) : J({ error: {} }, 404); }
  throw new Error('예상 밖 호출: ' + url);
};
const w = (await import('./worker.mjs')).default;
const send = async (idToken, url, notice = '사무실을 옮겼어요') => {
  const r = await w.fetch(new Request('https://w/card/notice', { method: 'POST', body: JSON.stringify({ idToken, url, notice, name: '테스트' }) }), env);
  return [r.status, await r.json()];
};
const AC = 'https://jinjjabg-hub.github.io/autocard/c/?id=abcdef1';
const saved = u => docs['card_updates/' + workerKey(u)];
let st;

// 자동 명함: 발행된 명함의 주인만
[st] = await send('u1', AC); assert.equal(st, 200); assert.equal(saved(AC).ownerUid, 'u1'); assert.equal(saved(AC).notice, '사무실을 옮겼어요');
assert.equal(saved(AC).url, AC); assert.equal(clientKey(AC), workerKey(AC), '화면이 이 알림을 찾을 수 있음');
[st] = await send('u2', AC, '가짜 알림'); assert.equal(st, 403, '남의 자동 명함'); assert.equal(saved(AC).notice, '사무실을 옮겼어요', '덮어쓰지 못함');
// 비즈홈: 등록 기록(dicaClaims)이 있으면 그 주인만
const LEE = 'https://bizhome.bizmy.net/lee/';
[st] = await send('u2', LEE); assert.equal(st, 403);
[st] = await send('u3', LEE); assert.equal(st, 200);
// 주인 기록이 없는 링크: 내 계정에 등록한 내 명함만
[st] = await send('u3', 'https://bizhome.bizmy.net/choi'); assert.equal(st, 403, '아무도 안 쓴 주소라도 내 계정에 등록 안 했으면 거절'); assert.equal(saved('https://bizhome.bizmy.net/choi'), undefined);
[st] = await send('u2', 'https://bizhome.bizmy.net/kim'); assert.equal(st, 200, '내가 등록한 내 명함');
[st] = await send('u3', 'https://bizhome.bizmy.net/kim', '가짜'); assert.equal(st, 403, '등록 안 한 남의 명함'); assert.equal(saved('https://bizhome.bizmy.net/kim').ownerUid, 'u2');
// 다른 사람이 먼저 보낸 알림이 있으면, 같은 주소를 등록했어도 덮어쓰지 못함
[st] = await send('u4', 'https://bizhome.bizmy.net/park'); assert.equal(st, 403); assert.equal(saved('https://bizhome.bizmy.net/park').notice, '예전 알림');
// 발행 전 자동 명함은 그 주소를 등록한 사람만
[st] = await send('u5', 'https://jinjjabg-hub.github.io/autocard/c/?id=draft01'); assert.equal(st, 200);
[st] = await send('u2', 'https://jinjjabg-hub.github.io/autocard/c/?id=draft01'); assert.equal(st, 403);
// 입력 확인
[st] = await send('u1', 'javascript:alert(1)'); assert.equal(st, 400);
[st] = await send('u1', AC, '   '); assert.equal(st, 400);
[st] = await send('u1', AC, '가'.repeat(200)); assert.equal(st, 200); assert.equal(saved(AC).notice.length, 80, '80자로 자름');
[st] = await send('forged', AC); assert.equal(st, 500, '로그인 필요');
[st] = await send(undefined, AC); assert.equal(st, 500, '로그인 필요');
console.log('NOTICE TESTS PASSED');

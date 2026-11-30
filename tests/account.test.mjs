// 회원 탈퇴(2026-11 감사 PV-01): 이 토큰으로 최근(10분 안) 로그인했는지 확인 → 로그인 계정(Auth) 먼저 삭제 → 내 데이터 삭제
// 계정 삭제가 실패하면 아무것도 지우지 않는다. 결제 기록·동의 기록·자동 명함은 남긴다(법·처리방침·별도 서비스)
import { generateKeyPairSync } from 'crypto';
import assert from 'assert';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = { FIREBASE_SA: JSON.stringify({ client_email: 'sa@x', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
const seed = () => Object.fromEntries([
  'users/u1', 'users/u1/cards/c1', 'users/u1/cards/c2', 'users/u2', 'users/u2/cards/c9',
  'lunch_logs/u1', 'lunch_logs/u1/picks/p1', 'lunch_logs/u1/connectShown/s1', 'lunch_logs/u2/picks/p2',
  'cardStats/u1', 'bannerClicks/dica/byUser/u1', 'bannerClicks/mandu/byUser/u1', 'consents/u1', 'cardStats/u2',
].map(n => [n, {}]).concat([
  ['card_updates/k1', { ownerUid: 'u1' }], ['card_updates/k2', { ownerUid: 'u2' }],
  ['dicaClaims/d1', { uid: 'u1' }], ['dicaClaims/d2', { uid: 'u2' }],
  ['cardSaves/u1_u2', { owner: 'u1', saver: 'u2' }], ['cardSaves/u3_u1', { owner: 'u3', saver: 'u1' }], ['cardSaves/u3_u4', { owner: 'u3', saver: 'u4' }],
  ['rewardSaves/r1', { owner: 'u1', saver: 'u5' }], ['rewardSaves/r2', { owner: 'u6', saver: 'u1' }], ['rewardSaves/r3', { owner: 'u6', saver: 'u7' }],
  ['lunch_events/e1', { uid: 'u1' }], ['lunch_events/e2', { uid: 'u2' }],
  ['payments/pay1', { uid: 'u1' }], ['autocards/ac1', { ownerUid: 'u1' }],
]));
let docs = seed(), log = [], authFail = false, failQ = {};   // failQ: 컬렉션 → 앞으로 실패시킬 조회 횟수(-1이면 계속)
const sec = Math.floor(Date.now() / 1000);
const jwt = (sub, authTime) => 'h.' + Buffer.from(JSON.stringify({ sub, auth_time: authTime })).toString('base64url') + '.sig';
const T = { fresh: jwt('u1', sec - 60), stale: jwt('u1', sec - 3600), otherSub: jwt('u2', sec - 60) };
const scopeOf = body => JSON.parse(Buffer.from(new URLSearchParams(body).get('assertion').split('.')[1], 'base64url').toString()).scope;
globalThis.fetch = async (url, opt = {}) => {
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes('accounts:lookup')) {   // 진짜 토큰만 통과. lastLoginAt은 일부러 '방금'(다른 기기 로그인) — 토큰의 auth_time을 봐야 함
    const t = JSON.parse(opt.body).idToken;
    return J([T.fresh, T.stale, T.otherSub].includes(t) ? { users: [{ localId: 'u1', lastLoginAt: String(Date.now()) }] } : { error: { message: 'INVALID_ID_TOKEN' } });
  }
  if (url.includes('oauth2.googleapis.com')) return J({ access_token: 'tok:' + scopeOf(opt.body), expires_in: 3600 });
  if (url.includes('accounts:delete')) {
    log.push('auth-delete:' + JSON.parse(opt.body).localId + ':' + opt.headers.Authorization);
    return authFail ? J({ error: { message: 'PERMISSION_DENIED' } }, 403) : J({});
  }
  if (url.includes(':runQuery')) {
    const parent = decodeURIComponent(url.split('/documents')[1].split(':runQuery')[0]).replace(/^\//, '');
    const q = JSON.parse(opt.body).structuredQuery, col = q.from[0].collectionId, f = q.where?.fieldFilter;
    if (failQ[col]) { if (failQ[col] > 0) failQ[col]--; return J({ error: { message: 'UNAVAILABLE' } }, 503); }
    const prefix = (parent ? parent + '/' : '') + col + '/';
    const hits = Object.keys(docs).filter(n => n.startsWith(prefix) && !n.slice(prefix.length).includes('/') && (!f || docs[n][f.field.fieldPath] === f.value.stringValue));
    return J(hits.length ? hits.map(n => ({ document: { name: 'projects/p/databases/(default)/documents/' + n } })) : [{ readTime: 't' }]);
  }
  if (url.includes(':commit')) {
    assert.ok(opt.headers.Authorization.endsWith('/auth/datastore'), 'Firestore는 datastore 권한 토큰으로');
    for (const wr of JSON.parse(opt.body).writes) { assert.ok(wr.delete, '탈퇴는 지우기만'); const n = wr.delete.split('/documents/')[1]; log.push('del:' + n); delete docs[n]; }
    return J({});
  }
  throw new Error('예상 밖 호출: ' + url);
};
const w = (await import('./worker.mjs')).default;
const del = async idToken => { const r = await w.fetch(new Request('https://w/account/delete', { method: 'POST', body: JSON.stringify({ idToken }) }), env); return [r.status, await r.json()]; };
const total = Object.keys(seed()).length;
let st, r;

// 1) 로그인 안 했거나 가짜 토큰 → 아무것도 안 지움
[st] = await del('forged'); assert.equal(st, 401);
[st] = await del(undefined); assert.equal(st, 401);
// 2) 이 토큰으로 로그인한 지 오래됨(다른 기기에서 방금 로그인했어도) → 다시 로그인 요청
[st, r] = await del(T.stale); assert.equal(st, 401); assert.equal(r.needRelogin, true);
[st, r] = await del(T.otherSub); assert.equal(st, 401, '토큰 주인과 계정이 다르면 거절'); assert.equal(r.needRelogin, true);
assert.deepEqual(log, [], '아무것도 지우지 않음'); assert.equal(Object.keys(docs).length, total);
// 3) 로그인 계정 삭제 실패 → 데이터도 그대로
authFail = true; [st] = await del(T.fresh); assert.equal(st, 502);
assert.equal(log.filter(x => x.startsWith('del:')).length, 0); assert.equal(Object.keys(docs).length, total);
// 4) 정상: 로그인 계정을 먼저(관리 권한 토큰), 그다음 데이터
authFail = false; log = [];
[st, r] = await del(T.fresh); assert.equal(st, 200); assert.equal(r.ok, true);
assert.equal(log[0], 'auth-delete:u1:Bearer tok:https://www.googleapis.com/auth/cloud-platform', '로그인 계정이 먼저');
const gone = ['users/u1', 'users/u1/cards/c1', 'users/u1/cards/c2', 'lunch_logs/u1', 'lunch_logs/u1/picks/p1', 'lunch_logs/u1/connectShown/s1',
  'card_updates/k1', 'dicaClaims/d1', 'cardSaves/u1_u2', 'cardSaves/u3_u1', 'rewardSaves/r1', 'rewardSaves/r2', 'lunch_events/e1',
  'cardStats/u1', 'bannerClicks/dica/byUser/u1', 'bannerClicks/mandu/byUser/u1'];
for (const n of gone) assert.ok(!docs[n], '남아 있음: ' + n);
const kept = ['users/u2', 'users/u2/cards/c9', 'lunch_logs/u2/picks/p2', 'cardStats/u2', 'card_updates/k2', 'dicaClaims/d2', 'cardSaves/u3_u4', 'rewardSaves/r3', 'lunch_events/e2',
  'consents/u1', 'payments/pay1', 'autocards/ac1'];
for (const n of kept) assert.ok(docs[n], '지워지면 안 됨: ' + n);
assert.equal(Object.keys(docs).length, kept.length); assert.equal(r.incomplete, undefined);
// 5) 정리 중 한 번 실패(일시 오류) → 다시 시도해서 전부 지움
docs = seed(); failQ = { lunch_events: 1 };
[st, r] = await del(T.fresh); assert.equal(st, 200); assert.equal(r.incomplete, undefined, '재시도로 성공'); assert.ok(!docs['lunch_events/e1']);
// 6) 계속 실패하는 단계 → 건너뛰고 나머지는 끝까지 지움, 실패 목록을 돌려줌(계정은 이미 지워졌으니 ok)
docs = seed(); failQ = { cardSaves: -1 }; const errs = [], ce = console.error; console.error = (...a) => errs.push(a.join(' '));
[st, r] = await del(T.fresh); console.error = ce;
assert.equal(st, 200); assert.equal(r.ok, true); assert.deepEqual(r.incomplete, ['cardSaves.owner', 'cardSaves.saver']);
assert.ok(errs.some(e => e.includes('탈퇴 정리 실패') && e.includes('u1') && e.includes('cardSaves.owner')), '운영자가 볼 수 있게 로그에 남김');
for (const n of gone.filter(n => !n.startsWith('cardSaves/'))) assert.ok(!docs[n], '실패한 단계 뒤도 계속 지움: ' + n);
assert.ok(docs['cardSaves/u1_u2'] && docs['cardSaves/u3_u1'], '실패한 단계의 문서만 남음');
console.log('ACCOUNT DELETE TESTS PASSED');

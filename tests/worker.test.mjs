import { generateKeyPairSync } from 'crypto';
import assert from 'assert';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = { ANTHROPIC_API_KEY: 'k', FIREBASE_SA: JSON.stringify({ client_email: 'sa@x', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
let db = {}, writes = [], claims = new Map(), models = [], claimsDown = false;   // claims: dicaClaims 문서 이름 → 필드
// GitHub Pages가 같은 비즈홈을 열어 주는 주소 모양들(2027-01 실제 사이트에서 확인)
const BH = 'https://bizhome.bizmy.net/', KIM = ['kim', 'kim/', 'kim/index.html', 'kim/index', 'kim//', '/kim/', '%6Bim/', 'kim%2F', 'kim%2Findex.html', 'kim/%69ndex.html', 'x%2F..%2Fkim/'].map(p => BH + p);
globalThis.fetch = async (url, opt = {}) => {
  const body = opt.body && typeof opt.body === 'string' && opt.body.startsWith('{') ? JSON.parse(opt.body) : null;
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes('identitytoolkit')) return J({ users: [{ localId: body.idToken }] });
  if (url.includes('oauth2.googleapis.com')) return J({ access_token: 't', expires_in: 3600 });
  if (url.includes('api.anthropic.com')) {
    models.push(body.model);
    const txt = body.messages[0].content[0].text;
    const out = txt.includes('번역') ? { en: { title: 'Broker', company: 'Gildong', slogan: 'S', work: 'W', help: 'H', referral: 'R' }, ja: { title: 'ブローカー', company: 'ギルドン', slogan: 'S', work: 'W', help: 'H', referral: 'R' } } : { slogan: '첫 상가를 함께 찾습니다', work: '상가 매매·임대 중개', help: '처음 가게 여는 사장님', referral: '이전 고민 사장님' };
    return J({ content: [{ type: 'text', text: JSON.stringify(out) }] });
  }
  if (KIM.includes(url) || [BH + 'index', BH + 'kimindex.html'].includes(url)) return new Response('<html></html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  if (url.includes(':commit')) {
    for (const w of body.writes) {
      const name = w.update?.name || '';
      if (name.includes('/dicaClaims/')) { if (claims.has(name)) return new Response('ALREADY_EXISTS', { status: 409 }); claims.set(name, w.update.fields); }
    }
    writes.push(...body.writes); return J({});
  }
  // 가짜 비즈홈 페이지: 있는 개인 명함만 200(HTML)
  if (/^https:\/\/(jinjjabg-hub\.github\.io|bizhome\.bizmy\.net|bnich\.bizmy\.net)\//.test(url)) {
    const PAGES = ['https://jinjjabg-hub.github.io/NAMECARD/이서원/', 'https://bizhome.bizmy.net/kim', 'https://jinjjabg-hub.github.io/bni-giants/',
      'https://bnich.bizmy.net/김경태/', 'https://jinjjabg-hub.github.io/BNI-PIONEER-cards/김경태/', 'https://bnich.bizmy.net/조은영/', 'https://bnich.bizmy.net/조은영/index.html', 'https://jinjjabg-hub.github.io/BNI-PIONEER-cards/김경태/index.html', 'https://bnich.bizmy.net/index', 'https://jinjjabg-hub.github.io/BNI-PIONEER-cards/조은영/', 'https://bnich.bizmy.net/'];
    return PAGES.includes(decodeURIComponent(url)) ? new Response('<html></html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) : new Response('Not Found', { status: 404, headers: { 'Content-Type': 'text/html' } });
  }
  const c = url.match(/(projects\/.+\/dicaClaims\/[^/?]+)$/);
  if (c) { if (claimsDown) return J({}, 503); const d = claims.get(decodeURIComponent(c[1])); return d ? J({ fields: d }) : J({}, 404); }
  const m = url.match(/documents\/(autocards|users)\/([^/?]+)$/);
  if (m) { const d = db[m[1] + '/' + m[2]]; return d ? J({ fields: d }) : new Response('{}', { status: 404 }); }
  throw new Error('unexpected fetch ' + url);
};
const worker = (await import('./worker.mjs')).default;
const call = async (path, body) => (await worker.fetch(new Request('https://w' + path, { method: 'POST', body: JSON.stringify(body) }), env)).json();

// 1) draft
let r = await call('/autocard/draft', { lang: 'ko', answers: { work: '상가 중개' } });
assert.equal(r.slogan, '첫 상가를 함께 찾습니다'); assert.equal(r.work, '상가 매매·임대 중개'); assert.equal(r.help, '처음 가게 여는 사장님'); assert.equal(models[0], 'claude-haiku-5-5');
r = await call('/autocard/draft', { lang: 'ko', answers: {} }); assert.ok(r.error);
// 2) translate: from 제외, 요청 언어만
r = await call('/autocard/translate', { from: 'ko', to: ['en', 'ja', 'ko', 'xx'], texts: { title: '중개사', slogan: 's' } });
assert.deepEqual(Object.keys(r).sort(), ['en', 'ja']); assert.equal(r.en.work, 'W'); assert.equal(r.ja.help, 'H');
// 3) 자동 명함 보너스
const AC = 'https://jinjjabg-hub.github.io/cardbook/autocard/c/?id=abcdefghij1234567890';
db['autocards/abcdefghij1234567890'] = { status: { stringValue: 'published' }, ownerUid: { stringValue: 'u1' } };
db['users/u1'] = { credits: { integerValue: '50' } };
r = await call('/credits/dica-bonus', { idToken: 'u2', url: AC }); assert.equal(r.granted, false, 'not owner'); console.log('not owner →', r.reason);
writes = [];
r = await call('/credits/dica-bonus', { idToken: 'u1', url: AC }); assert.equal(r.granted, true); assert.equal(r.bonus, 50); assert.equal(r.credits, 100);
assert.ok(writes.some(w => w.update?.fields?.autocard50Granted?.booleanValue === true));
assert.ok(!writes.some(w => w.update?.name?.includes('dicaClaims')), 'autocard must not use DiCA claims');
db['users/u1'] = { credits: { integerValue: '100' }, autocard50Granted: { booleanValue: true } };
r = await call('/credits/dica-bonus', { idToken: 'u1', url: AC }); assert.equal(r.granted, false); console.log('twice →', r.reason);
db['autocards/abcdefghij1234567890'].status.stringValue = 'pending';
db['users/u3'] = {}; db['autocards/abcdefghij1234567890'].ownerUid.stringValue = 'u3';
r = await call('/credits/dica-bonus', { idToken: 'u3', url: AC }); assert.equal(r.granted, false); console.log('pending →', r.reason);
// 자동 명함은 주소 끝에 index.html이 붙어도 예전처럼 50장 길로만 간다(비즈홈 키 규칙과 무관)
db['autocards/abcdefghij1234567890'].status.stringValue = 'published';
for (const p of ['cardbook/autocard/c/index.html', 'cardbook/autocard/index.html', 'autocard/index.html']) {
  r = await call('/credits/dica-bonus', { idToken: 'u3', url: `https://jinjjabg-hub.github.io/${p}?id=abcdefghij1234567890` }); assert.equal(r.bonus, 50, p);
}
assert.equal(claims.size, 0);
// 비즈홈 하나에 500장은 한 번만: 주소 모양(/kim · /kim/index.html · /kim/index · //  · %6b …)을 바꿔도 같은 비즈홈
const bonus = (idToken, url) => call('/credits/dica-bonus', { idToken, url });
const claimName = key => 'projects/mandu-e7c3c/databases/(default)/documents/dicaClaims/' + encodeURIComponent(key);
const viewOwner = async url => { writes = []; await call('/card/stat', { type: 'view', url }); return writes[0]?.update?.name.split('/cardStats/')[1]; };
for (const first of KIM) {
  claims.clear();
  r = await bonus('k1', first); assert.equal(r.granted, true, '처음 등록: ' + first); assert.equal(r.bonus, 500);
  assert.deepEqual([...claims.keys()], [claimName('bizhome.bizmy.net/kim')], '키는 하나: ' + first);
  for (const again of KIM) {
    r = await bonus('k2', again); assert.equal(r.granted, false, `${first} 로 등록된 비즈홈을 ${again} 로 또 받음`); assert.match(r.reason, /이미 다른 계정/);
    assert.equal(await viewOwner(again), 'k1', '통계는 주인에게: ' + again);
  }
}
// 예전에 …/index.html 키로 등록된 기록: 또 지급하지 않고, 주인은 어느 주소로 열려도 그대로
claims.clear(); claims.set(claimName('bizhome.bizmy.net/kim/index.html'), { uid: { stringValue: 'old1' } });
for (const u of KIM) {
  r = await bonus('k2', u); assert.equal(r.granted, false, '예전 기록이 있는데 또 지급: ' + u); assert.match(r.reason, /이미 다른 계정/);
  assert.equal(await viewOwner(u), 'old1', '예전 주인 유지: ' + u);
}
assert.equal(claims.size, 1, '거절하면 새 기록을 만들지 않음');
// 두 키가 모두 있으면(예전에 두 번 지급된 비즈홈) 지금 쓰는 키의 주인
claims.set(claimName('bizhome.bizmy.net/kim'), { uid: { stringValue: 'new1' } }); assert.equal(await viewOwner(BH + 'kim/index.html'), 'new1');
// 등록 기록을 못 읽으면 '없음'으로 보지 않는다 — 지급하지 않음
claims.clear(); claimsDown = true;
r = await bonus('k2', BH + 'kim/'); assert.equal(r.granted, false); assert.match(r.reason, /확인하지 못했/); assert.equal(claims.size, 0); claimsDown = false;
// 첫 화면은 /index로 열어도 개인 비즈홈이 아니고, 이름이 index.html로 끝나기만 하는 다른 페이지는 다른 비즈홈
r = await bonus('k2', BH + 'index'); assert.equal(r.granted, false, '첫 화면'); assert.equal(claims.size, 0);
r = await bonus('k1', BH + 'kim'); assert.equal(r.granted, true); r = await bonus('k2', BH + 'kimindex.html'); assert.equal(r.granted, true);
claims.clear(); writes = [];
// 4) DiCA 링크는 기존대로 500장 (자동 명함 받은 사람도 DiCA 보너스 별도 1회)
db['users/u1'] = { credits: { integerValue: '100' }, autocard50Granted: { booleanValue: true } };
// 비즈홈은 실제로 있는 개인 명함 페이지만(2026-11 감사 SC-03)
r = await call('/credits/dica-bonus', { idToken: 'u1', url: 'https://bizhome.bizmy.net/nobody' }); assert.equal(r.granted, false, '없는 페이지'); console.log('no page →', r.reason);
r = await call('/credits/dica-bonus', { idToken: 'u1', url: 'https://jinjjabg-hub.github.io/bni-giants/' }); assert.equal(r.granted, false, '목록(저장소 첫) 페이지는 개인 명함 아님');
r = await call('/credits/dica-bonus', { idToken: 'u1', url: 'https://bizhome.bizmy.net/' }); assert.equal(r.granted, false, '첫 화면');
r = await call('/credits/dica-bonus', { idToken: 'u1', url: 'https://jinjjabg-hub.github.io/other-repo/x/' }); assert.equal(r.granted, false, '비즈홈 저장소가 아님');
assert.equal(claims.size, 0, '확인 실패 시 주인 기록을 만들지 않음');
r = await call('/credits/dica-bonus', { idToken: 'u1', url: 'https://jinjjabg-hub.github.io/NAMECARD/이서원/' });
assert.equal(r.granted, true); assert.equal(r.bonus, 500); assert.equal(r.credits, 600);
assert.ok(claims.has(claimName('jinjjabg-hub.github.io/namecard/' + encodeURIComponent('이서원').toLowerCase())), '한글 주소의 키는 예전과 같음(이미 등록된 기록 유지)');
// 5) 파이오니어 비즈홈 맞춤 주소 bnich.bizmy.net = BNI-PIONEER-cards 저장소: 500장 지급, 같은 비즈홈은 어느 주소로든 한 번만
const B = (idToken, url) => call('/credits/dica-bonus', { idToken, url });
const NEW = 'https://bnich.bizmy.net/', OLD = 'https://jinjjabg-hub.github.io/BNI-PIONEER-cards/';
claims.clear();
r = await B('b1', NEW); assert.equal(r.granted, false, '첫 화면');
r = await B('b1', NEW + 'nobody/'); assert.equal(r.granted, false, '없는 페이지');
r = await B('b1', 'https://bnich.bizmy.net.evil.com/김경태/'); assert.equal(r.granted, false, '비슷한 가짜 도메인');
assert.equal(claims.size, 0);
r = await B('b1', NEW + '김경태/'); assert.equal(r.granted, true, '새 주소로 등록'); assert.equal(r.bonus, 500);
r = await B('b2', OLD + '김경태/'); assert.equal(r.granted, false, '새 주소로 등록된 비즈홈을 예전 주소로 또 받지 못함'); assert.match(r.reason, /이미 다른 계정/);
r = await B('b3', OLD + '조은영/'); assert.equal(r.granted, true, '예전 주소로 등록');
r = await B('b4', NEW + '조은영/'); assert.equal(r.granted, false, '예전 주소로 등록된 비즈홈을 새 주소로 또 받지 못함'); assert.match(r.reason, /이미 다른 계정/);
// 두 주소 × index.html도 같은 비즈홈 하나
for (const u of [OLD + '김경태/index.html', NEW + '조은영/index.html']) { r = await B('b5', u); assert.equal(r.granted, false, u); assert.match(r.reason, /이미 다른 계정/); }
assert.equal(await viewOwner(OLD + '김경태/index.html'), 'b1'); assert.equal(await viewOwner(NEW + '조은영/index.html'), 'b3');
r = await B('b6', NEW + 'index'); assert.equal(r.granted, false, '첫 화면을 /index로'); assert.equal(claims.size, 2);
console.log('ALL WORKER TESTS PASSED');

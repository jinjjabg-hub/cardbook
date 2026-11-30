// 하루 사용 한도(2026-11 감사 SC-01): 로그인 없이 AI를 부르던 /ocr-parse 삭제, 오토명함 AI(초안·번역)는 IP·사람·전체 하루 한도,
// 위아래 확인(/orient)도 사람별 하루 한도. KV 쓰기가 몰려 실패하면 1번 다시 써 보고, 그래도 실패하면 막는다
import assert from 'assert';
const day = new Date().toISOString().slice(0, 10);
const kv = new Map(); let putFail = 0;   // 앞으로 실패시킬 KV 쓰기 횟수(-1이면 계속 실패)
const env = { ANTHROPIC_API_KEY: 'k', OCR_CACHE: {
  get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; },
  put: async (k, v) => { if (putFail) { if (putFail > 0) putFail--; throw new Error('KV PUT failed: 429 Too Many Requests'); } kv.set(k, v); } } };
const ACCOUNTS = { 'tok-user': { localId: 'u1', email: 'a@b.c', emailVerified: true }, 'tok-admin': { localId: 'adm', email: 'jinjjabg@gmail.com', emailVerified: true } };
let ai = 0;
globalThis.fetch = async (url, opt) => {
  if (url.includes('identitytoolkit')) { const t = JSON.parse(opt.body).idToken; return new Response(JSON.stringify(ACCOUNTS[t] ? { users: [ACCOUNTS[t]] } : { error: { message: 'INVALID_ID_TOKEN' } })); }
  if (url.includes('anthropic.com')) { ai++; return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"upsideDown": false, "slogan": "s"}' }] })); }
  throw new Error('예상 밖 호출: ' + url);
};
const w = (await import('./worker.mjs')).default;
const post = async (path, body, ip = '1.1.1.1', e = env) => {
  const r = await w.fetch(new Request('https://w' + path, { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: JSON.stringify(body) }), e);
  return [r.status, await r.json().catch(() => ({}))];
};
const draft = { lang: 'ko', answers: { work: '보험 설계' } };
let st, r, before;

// 1) 로그인 없이 AI를 부르던 /ocr-parse는 없어짐
before = ai; [st] = await post('/ocr-parse', { text: '홍길동 010-1234-5678' });
assert.equal(st, 404); assert.equal(ai, before, 'AI 호출 없음');

// 2) 로그인 없는 오토명함 AI: 같은 IP 하루 20번까지, 막힌 요청은 AI를 부르지 않음
const codes = [];
for (let i = 0; i < 21; i++) {
  before = ai; [st, r] = await post('/autocard/draft', draft, '2.2.2.2'); codes.push(st);
  if (st === 429) { assert.equal(r.limited, true); assert.equal(ai, before, '막힌 요청은 AI를 부르지 않음'); } else assert.ok(ai > before);
}
assert.equal(codes.filter(s => s !== 429).length, 20, 'IP당 20번'); assert.equal(codes[20], 429);
[st] = await post('/autocard/translate', { from: 'ko', to: ['en'], texts: { title: '대표' } }, '2.2.2.2'); assert.equal(st, 429, '번역도 같은 한도');
[st] = await post('/autocard/draft', draft, '3.3.3.3'); assert.notEqual(st, 429, '다른 IP는 따로');

// 3) 로그인한 사람은 IP 한도가 아니라 사람 한도(60)
[st] = await post('/autocard/draft', { ...draft, idToken: 'tok-user' }, '2.2.2.2'); assert.notEqual(st, 429, '같은 IP라도 로그인하면 사람 기준');
kv.set(`rl:ac-ai:uid:u1:${day}`, '60');
[st] = await post('/autocard/draft', { ...draft, idToken: 'tok-user' }, '9.9.9.9'); assert.equal(st, 429, '사람 한도 60');
[st] = await post('/autocard/draft', { ...draft, idToken: 'forged' }, '2.2.2.2'); assert.equal(st, 429, '가짜 토큰은 로그인 안 한 것과 같음');

// 4) 관리자는 한도 없음
kv.set(`rl:ac-ai:uid:adm:${day}`, '999');
[st] = await post('/autocard/draft', { ...draft, idToken: 'tok-admin' }, '2.2.2.2'); assert.notEqual(st, 429);

// 5) 로그인 없는 호출의 하루 전체 합계 500(차단기): 처음 보는 IP도 막힘
kv.set(`rl:ac-ai:anon-total:${day}`, '500');
[st] = await post('/autocard/draft', draft, '4.4.4.4'); assert.equal(st, 429, '전체 합계 초과');
kv.set(`rl:ac-ai:anon-total:${day}`, '100');

// 6) KV 쓰기 실패: 1번 실패는 다시 써서 통과, 계속 실패하면 막음
putFail = 1; [st] = await post('/autocard/draft', draft, '5.5.5.5'); assert.notEqual(st, 429, '1번 실패는 재시도로 통과'); assert.equal(putFail, 0);
putFail = -1; before = ai; [st] = await post('/autocard/draft', draft, '6.6.6.6'); assert.equal(st, 429, '계속 실패하면 막음'); assert.equal(ai, before);
putFail = 0;

// 7) 위아래 확인: 사람당 하루 200번. 이미 확인한 사진(캐시)은 한도와 상관없이 바로
const h = 'c'.repeat(64);
[st] = await post('/orient', { image: 'x', hash: h, idToken: 'tok-user' }); assert.equal(st, 200);
kv.set(`rl:orient:u1:${day}`, '200');
before = ai; [st, r] = await post('/orient', { image: 'y', hash: 'd'.repeat(64), idToken: 'tok-user' });
assert.equal(st, 429); assert.equal(r.limited, true); assert.equal(ai, before);
[st, r] = await post('/orient', { image: 'x', hash: h, idToken: 'tok-user' }); assert.equal(st, 200); assert.equal(r.cached, true);

// 8) KV가 없는 환경(로컬 시험)은 한도 없이 동작 — 예전 규칙 유지
[st] = await post('/autocard/draft', draft, '2.2.2.2', { ANTHROPIC_API_KEY: 'k' }); assert.notEqual(st, 429);
console.log('LIMIT TESTS PASSED');

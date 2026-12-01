// BNI 회원 확인(/bni-check, 2026-11 감사 SC-04): 비밀값 BNI_CHECK_KEY가 있고 X-Api-Key가 같을 때만 응답, 키 설정 전에는 닫힘,
// 하루 한도, 명부를 끝 페이지까지(필요한 필드만) 읽음
import { generateKeyPairSync } from 'crypto';
import assert from 'assert';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const kv = new Map();
const base = { FIREBASE_SA: JSON.stringify({ client_email: 'sa@x', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  OCR_CACHE: { get: async k => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
const page1 = { documents: [{ fields: { phone: { stringValue: '010-1111-2222' }, name: { stringValue: '김일' }, chapter: { stringValue: '파이오니어' } } }], nextPageToken: 'p2' };
const page2 = { documents: [{ fields: { phone: { stringValue: '010.3333.4444' }, name: { stringValue: '이삼' }, chapter: { stringValue: '자이언츠' } } }] };
let reads = [];
globalThis.fetch = async (url) => {
  if (url.includes('oauth2.googleapis.com')) return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }));
  if (url.includes('/bni_members?')) { reads.push(url); assert.ok(url.includes('mask.fieldPaths=phone'), '필요한 필드만'); return new Response(JSON.stringify(url.includes('pageToken=p2') ? page2 : page1)); }
  throw new Error('예상 밖 호출: ' + url);
};
const w = (await import('./worker.mjs')).default;
const check = async (env, phone, key) => { const r = await w.fetch(new Request('https://w/bni-check?phone=' + encodeURIComponent(phone), { headers: key ? { 'X-Api-Key': key } : {} }), env); return [r.status, await r.json()]; };
let st, r;
// 1) 키를 설정하기 전: 닫힘(명부를 읽지 않음)
[st] = await check(base, '01011112222'); assert.equal(st, 401); assert.equal(reads.length, 0);
[st] = await check(base, '01011112222', 'anything'); assert.equal(st, 401);
// 2) 키 설정 후: 키가 다르거나 없으면 401
const env = { ...base, BNI_CHECK_KEY: 'secret-1' };
[st] = await check(env, '01011112222'); assert.equal(st, 401);
[st] = await check(env, '01011112222', 'wrong'); assert.equal(st, 401); assert.equal(reads.length, 0);
// 3) 맞는 키: 기존과 같은 응답 형식, 둘째 페이지 회원도 찾음
[st, r] = await check(env, '010-1111-2222', 'secret-1'); assert.equal(st, 200); assert.deepEqual(r, { isBni: true, name: '김일', chapter: '파이오니어' });
[st, r] = await check(env, '01033334444', 'secret-1'); assert.deepEqual(r, { isBni: true, name: '이삼', chapter: '자이언츠' }, '끝 페이지까지 읽음');
[st, r] = await check(env, '01099998888', 'secret-1'); assert.deepEqual(r, { isBni: false });
reads = []; [st, r] = await check(env, '12', 'secret-1'); assert.deepEqual(r, { isBni: false }); assert.equal(reads.length, 0, '번호가 아니면 읽지 않음');
// 4) 하루 한도
kv.set(`rl:bni:keyed:${new Date().toISOString().slice(0, 10)}`, '3000');
[st] = await check(env, '01011112222', 'secret-1'); assert.equal(st, 429);
console.log('BNI CHECK TESTS PASSED');

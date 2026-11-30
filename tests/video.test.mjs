// 동영상 스캔(/ocr-frame): 장면마다 여러 장, 같은 사람은 영상 하나에서 한 번만 차감, 장수가 모자라면 새 사람은 막음
import { generateKeyPairSync } from 'crypto';
import assert from 'assert';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const kv = new Map(), claude = []; let answer = '{"name":"Kim 철수","company":"T.M Link","uncertain":["email","company","email","없는칸"]}';
const env = { OCR_CACHE: { get: async (k, t) => { const v = kv.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => kv.set(k, v) }, ANTHROPIC_API_KEY: 'k', TOSS_SECRET_KEY: 'test_sk', FIREBASE_SA: JSON.stringify({ client_email: 'sa@x', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }) };
const docs = {};   // 'users/u1' → { fields(plain), updateTime }
let tick = 0;
const plain = v => v.integerValue !== undefined ? Number(v.integerValue) : v.booleanValue ?? v.stringValue ?? v.timestampValue;
const encF = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v }]));
const monthKey = () => { const d = new Date(); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
globalThis.fetch = async (url, opt = {}) => {
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes('oauth2')) return J({ access_token: 't', expires_in: 3600 });
  if (url.includes('identitytoolkit')) return J({ users: [{ localId: JSON.parse(opt.body).idToken }] });
  if (url.includes('tosspayments')) return J({ method: '카드' });
  if (url.includes('anthropic.com')) { claude.push(JSON.parse(opt.body)); return J({ content: [{ type: 'text', text: answer }] }); }
  if (url.includes(':commit')) {
    const { writes } = JSON.parse(opt.body);
    for (const w of writes) {   // 조건 먼저 전부 확인(원자성)
      const name = (w.update?.name || w.transform?.document).split('/documents/')[1];
      if (w.currentDocument?.exists === false && docs[name]) return new Response('ALREADY_EXISTS', { status: 409 });
      if (w.currentDocument?.updateTime && docs[name]?.updateTime !== w.currentDocument.updateTime) return new Response('FAILED_PRECONDITION', { status: 400 });
    }
    for (const w of writes) {
      if (w.update) { const name = w.update.name.split('/documents/')[1]; const d = docs[name] || (docs[name] = { fields: {} });
        for (const [k, v] of Object.entries(w.update.fields)) if (!w.updateMask || w.updateMask.fieldPaths.includes(k)) d.fields[k] = plain(v); d.updateTime = 't' + (++tick); }
      if (w.transform) { const name = w.transform.document.split('/documents/')[1]; const d = docs[name] || (docs[name] = { fields: {} });
        for (const t of w.transform.fieldTransforms) d.fields[t.fieldPath] = (d.fields[t.fieldPath] || 0) + Number(t.increment.integerValue); d.updateTime = 't' + (++tick); }
    }
    return J({});
  }
  const m = url.match(/documents\/(.+)$/);
  if (m) { const name = decodeURIComponent(m[1]); const d = docs[name]; return d ? J({ fields: encF(d.fields), updateTime: d.updateTime }) : new Response('{}', { status: 404 }); }
  throw new Error('unexpected ' + url);
};
const worker = (await import('./worker.mjs')).default;
const call = async (path, b) => { const r = await worker.fetch(new Request('https://w' + path, { method: 'POST', body: JSON.stringify(b) }), env); return r.json(); };
const left = () => docs['users/u1'].fields.credits + docs['users/u1'].fields.freeRemain;
const A = { name: '김철수', phone: '010-1234-5678', box: [0, 0, 400, 300] }, B = { name: '이영희', email: 'Lee@X.com', box: [500, 0, 900, 300] }, C = { name: '박민수', company: '한빛' };
answer = JSON.stringify({ cards: [A, B, { name: '' }] });
let r = await call('/ocr-frame', { idToken: 'u1', image: 'x', sid: 'video00001' });
const start = left() + 2;
assert.equal(r.cards.length, 2, '이름·연락처 없는 칸은 버림'); assert.equal(r.charged, 2);
assert.equal(r.cards[0].key, 'p:1012345678'); assert.equal(r.cards[1].key, 'e:lee@x.com');
assert.ok(claude[0].messages[0].content[1].text.includes('box'), '위치 요청');
// 다음 장면: A는 또 나오고(전화 형식만 다름) C가 새로 → 1장만 차감
answer = JSON.stringify({ cards: [{ ...A, phone: '01012345678' }, C] });
r = await call('/ocr-frame', { idToken: 'u1', image: 'y', sid: 'video00001' });
assert.equal(r.cards.length, 2); assert.equal(r.charged, 1); assert.equal(left(), start - 3);
// 다른 영상이면 같은 사람도 다시 셈
r = await call('/ocr-frame', { idToken: 'u1', image: 'y', sid: 'video00002' });
assert.equal(r.charged, 2);
// 장수가 1장 남으면 새 사람 1명만, 나머지는 locked
docs['users/u1'].fields.credits = 0; docs['users/u1'].fields.freeRemain = 1;
answer = JSON.stringify({ cards: [{ name: 'a', phone: '01011112222' }, { name: 'b', phone: '01033334444' }] });
r = await call('/ocr-frame', { idToken: 'u1', image: 'z', sid: 'video00003' });
assert.equal(r.cards.length, 1); assert.equal(r.locked, 1); assert.equal(r.needCharge, true); assert.equal(left(), 0);
// 0장이면 거절, sid 없으면 거절
r = await call('/ocr-frame', { idToken: 'u1', image: 'z', sid: 'video00004' }); assert.equal(r.needCharge, true); assert.ok(r.error);
r = await call('/ocr-frame', { idToken: 'u1', image: 'z' }); assert.ok(r.error);
console.log('VIDEO FRAME TESTS PASSED');

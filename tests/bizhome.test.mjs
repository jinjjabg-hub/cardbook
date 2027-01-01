// 비즈홈 주소 인식: 화면(index.html)·Worker·저장 버튼이 같은 도메인 목록을 쓰는지, 맞춤 주소(bizhome·bnich)를 비즈홈으로 알아보는지,
// bnich로 등록했다가 보너스를 못 받은 사람이 한 번만 다시 요청하는지
import { readFileSync } from 'fs';
import assert from 'assert';
const src = f => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fn = (s, head) => { const i = s.indexOf(head); assert.ok(i >= 0, head); return s.slice(i, s.indexOf('\n}', i) + 2); };
const line = (s, head) => { const i = s.indexOf(head); assert.ok(i >= 0, head); return s.slice(i, s.indexOf(';', i) + 1); };
const html = src('../index.html'), wk = src('../worker.js'), btn = src('../save-to-cardbook.js');
const list = (s, name) => new Function(line(s, 'const ' + name + ' = [') + 'return ' + name)();

// 1) 세 파일의 도메인 목록이 같다 — 하나만 빠지면 등록은 되는데 보너스·통계가 안 되는 일이 생긴다
const hosts = list(wk, 'DICA_DOMAINS');
assert.deepEqual(list(html, 'CB_DICA_DOMAINS'), hosts); assert.deepEqual(list(btn, '_CB_STAT_HOSTS'), hosts);
assert.ok(hosts.includes('bnich.bizmy.net'));
assert.deepEqual(list(html, 'CB_BIZHOME_REPOS'), list(wk, 'BIZHOME_REPOS'));

// 2) 비즈홈 판별과 원본 HTML 주소
const has = new Function(line(html, 'const CB_BIZHOME_REPOS = [') + fn(html, 'function _hasBizhome(url) {') + 'return _hasBizhome')();
for (const u of ['https://bnich.bizmy.net/kim/', 'https://bizhome.bizmy.net/kim/', 'https://jinjjabg-hub.github.io/BNI-PIONEER-cards/kim/']) assert.equal(has(u), true, u);
for (const u of ['https://bnich.bizmy.net.evil.com/kim/', 'https://jinjjabg-hub.github.io/autocard/c/?id=abcdef1', 'https://cardbook.bizmy.net/']) assert.equal(has(u), false, u);
const raw = new Function(line(html, 'const CB_DICA_DOMAINS = [') + fn(html, 'function _dicaRawUrl(pageUrl) {') + 'return _dicaRawUrl')();
const R = 'https://raw.githubusercontent.com/jinjjabg-hub/';
assert.equal(raw('https://bnich.bizmy.net/kim/'), R + 'BNI-PIONEER-cards/main/kim/index.html');
assert.equal(raw('https://jinjjabg-hub.github.io/BNI-PIONEER-cards/kim/'), R + 'BNI-PIONEER-cards/main/kim/index.html');
assert.equal(raw('https://bizhome.bizmy.net/kim/'), R + 'bizhome/main/kim/index.html');
assert.equal(raw('https://bnich.bizmy.net/'), null); assert.equal(raw('https://example.com/kim/'), null);

// 3) 보너스 다시 요청: bnich로 등록한 사람만, 확실한 답을 들을 때까지만
const retry = (bizhome, answers) => {
  const store = {}, asked = [];
  const run = new Function('myCards', 'currentUser', 'localStorage', 'grantDicaOwnerBonus', fn(html, 'async function retryBnichBonus() {') + 'return retryBnichBonus')(
    { bizhome }, { uid: 'u1' }, { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, async u => { asked.push(u); return answers.shift(); });
  return { run, asked };
};
let t = retry('https://bnich.bizmy.net/kim/', [undefined, { granted: false, reason: '지원하지 않는 도메인' }, { granted: true, bonus: 500 }]);
for (let i = 0; i < 5; i++) await t.run();
assert.equal(t.asked.length, 3, '인터넷 끊김·배포 중이면 다시, 받은 뒤에는 그만');
t = retry('https://bnich.bizmy.net/kim/', [{ granted: false, reason: '이미 다른 계정에서 등록된 명함이에요.' }]);
await t.run(); await t.run(); assert.equal(t.asked.length, 1, '거절 안내는 한 번만');
for (const u of ['https://bizhome.bizmy.net/kim/', null]) { t = retry(u, []); await t.run(); assert.equal(t.asked.length, 0); }
console.log('BIZHOME ADDRESS TESTS PASSED');

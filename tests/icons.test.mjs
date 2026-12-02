// 아이콘 글꼴(fonts/material-symbols-cardbook.woff2)은 쓰는 아이콘만 담은 부분 파일이라, 목록에 없는 이름을 쓰면 화면에 글자(예: "save")로 보인다.
// 화면 코드에 쓴 아이콘 이름이 모두 fonts/README.md의 목록에 있는지 확인한다(새 아이콘을 쓰면 목록과 글꼴 파일을 같이 바꿀 것)
import { readFileSync } from 'fs';
import assert from 'assert';
const read = f => readFileSync(new URL(f, import.meta.url), 'utf8');
const listed = new Set((read('../fonts/README.md').match(/담긴 아이콘\(\d+개\): ([a-z0-9_,]+)/) || [])[1]?.split(',') || []);
assert.ok(listed.size > 0, 'README에서 아이콘 목록을 못 찾음');
const used = new Set();
for (const f of ['../index.html', '../features.js']) for (const m of read(f).matchAll(/class="ms">([a-z0-9_]+)</g)) used.add(m[1]);
const missing = [...used].filter(n => !listed.has(n));
assert.deepEqual(missing, [], '글꼴에 없는 아이콘(목록에 더하고 글꼴 파일을 다시 받을 것): ' + missing.join(', '));
assert.ok(readFileSync(new URL('../fonts/material-symbols-cardbook.woff2', import.meta.url)).length > 1000, '아이콘 글꼴 파일');
console.log('ICON FONT TESTS PASSED (' + used.size + '개 사용)');

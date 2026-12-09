// 구글 Apps Script에 붙여 넣을 파일을 만든다: apps-script/Code.gs(규칙 + 시트 저장소 + 입구)와 appsscript.json.
//   node server/build.mjs
// Code.gs 는 server/core.js, store.js, main.js 를 이 순서로 이어 붙인 것이다(앞의 것을 뒤에서 쓴다).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
export const OUT = path.join(ROOT, 'apps-script');
const FILES = ['core.js', 'store.js', 'main.js'];

export function bundle() {
  const head = [
    '// 비상연락망 서버(구글 Apps Script). 이 파일은 server/build.mjs 가 만든다. 고칠 때는 server/ 의 원본을 고친다.',
    '// 붙여 넣는 법: README의 "구글 시트와 Apps Script" 절.',
    '',
  ].join('\n');
  return head + FILES.map((f) => `// ── server/${f} ${'─'.repeat(60 - f.length)}\n${readFileSync(path.join(here, f), 'utf8').trim()}\n`).join('\n');
}

export function build() {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, 'Code.gs'), bundle());
  writeFileSync(path.join(OUT, 'appsscript.json'), readFileSync(path.join(here, 'appsscript.json')));
  return OUT;
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(`만들었어요: ${build()}`);

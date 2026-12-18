// 올리기: web/ 을 사이트 브랜치(gh-pages)를 꺼낸 폴더로 옮긴다.
//   git worktree add ../site gh-pages   (처음 한 번)
//   node tools/release.mjs ../site
//
// 화면 파일(css, js)은 내용의 지문이 붙은 폴더(css-1a2b3c4d/, js-1a2b3c4d/)에 넣고 index.html 과 privacy.html 이 그 폴더를 가리키게 한다.
// 브라우저는 새로 고쳐도 css 와 js 를 한동안(Cloudflare 가 4시간으로 늘린다) 다시 받지 않는다.
// 이름이 그대로면 고친 파일과 옛 파일이 섞여 보인다(3.5 에서 '내 이름'이 폰에 그대로 남았다).
// 이름이 바뀌면 index.html 만 새로 받아도 화면 전체가 한 번에 새것이 된다.
//
// 지키는 것: 저장소의 config.js(실제 주소와 키)와 CNAME 은 건드리지 않는다.
// 남기는 것: 옛 index.html 을 들고 있는 폰이 깨지지 않게, 지문 폴더는 앞의 두 벌까지 남긴다.
//           지문이 없던 때의 css/ 와 js/ 도 그대로 둔다(3.5 의 것. 더 고치지 않는다).
import { cpSync, rmSync, readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'web');
const out = resolve(process.argv[2] || '');
if (!process.argv[2] || !existsSync(join(out, 'CNAME')) || !existsSync(join(out, 'config.js'))) {
  console.error('올릴 저장소 폴더를 알려 주세요(CNAME 과 config.js 가 있는 곳): node tools/release.mjs ../site');
  process.exit(1);
}

const files = (dir) => readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)])).sort();

// css 와 js 의 내용으로 지문을 만든다(하나라도 바뀌면 둘 다 새 폴더로 간다)
const hash = createHash('sha256');
for (const dir of ['css', 'js']) {
  for (const f of files(join(web, dir))) hash.update(relative(web, f)).update('\0').update(readFileSync(f)).update('\0');
}
const tag = hash.digest('hex').slice(0, 8);

// 그 밖의 것(fonts, icons, html)은 제자리에. config.js 와 CNAME 은 저장소의 것을 둔다
for (const name of readdirSync(web)) {
  if (name === 'config.js' || name === 'CNAME' || name === 'css' || name === 'js') continue;
  rmSync(join(out, name), { recursive: true, force: true });
  cpSync(join(web, name), join(out, name), { recursive: true });
}
for (const dir of ['css', 'js']) {
  rmSync(join(out, `${dir}-${tag}`), { recursive: true, force: true });
  cpSync(join(web, dir), join(out, `${dir}-${tag}`), { recursive: true });
}

function point(file, pairs) {
  const path = join(out, file);
  let text = readFileSync(path, 'utf8');
  for (const [from, to] of pairs) {
    if (text.split(from).length !== 2) throw new Error(`${file} 에서 바꿀 곳을 찾지 못했어요: ${from}`);
    text = text.replace(from, to);
  }
  writeFileSync(path, text);
}
point('index.html', [['href="css/app.css"', `href="css-${tag}/app.css"`], ['src="js/main.js"', `src="js-${tag}/main.js"`]]);
point('privacy.html', [['href="css/app.css"', `href="css-${tag}/app.css"`]]);

// 옛 지문 폴더: 가장 새것 두 벌만 남긴다
for (const dir of ['css', 'js']) {
  const old = readdirSync(out).filter((n) => new RegExp(`^${dir}-[0-9a-f]{8}$`).test(n) && n !== `${dir}-${tag}`)
    .sort((a, b) => statSync(join(out, b)).mtimeMs - statSync(join(out, a)).mtimeMs);
  for (const n of old.slice(2)) rmSync(join(out, n), { recursive: true, force: true });
}
console.log(`올릴 준비가 됐어요: ${out} (css-${tag}, js-${tag})`);

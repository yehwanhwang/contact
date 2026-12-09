// 미리 보기 만들기: web/ 의 화면을 그대로 가져오고, js/api.js 만 미리 보기용(demo/api.js)으로 바꿔 demo/dist 에 모은다.
// 미리 보기용 api.js 는 진짜 서버의 규칙(server/core.js)을 브라우저 안에서 돌린다(js/core.js 로 넣는다).
//   node demo/build.mjs        만들기만
//   npm run demo               만들어서 내 컴퓨터에서 열기(demo/serve.mjs)
// dist/index.html 은 <head> 없이 내용만 있는 조각이다(claude.ai 아티팩트로 올릴 때의 모양). serve.mjs 가 틀을 씌운다.
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
export const dist = join(here, 'dist');

function patch(file, from, to) {
  const path = join(dist, file);
  const text = readFileSync(path, 'utf8');
  if (text.split(from).length !== 2) throw new Error(`${file} 에서 바꿀 곳을 찾지 못했어요: ${from}`);
  writeFileSync(path, text.replace(from, to));
}

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

/** demo/dist 를 새로 만들고, 든 파일을 dist 기준 경로로 돌려준다. */
export function build() {
  rmSync(dist, { recursive: true, force: true });
  mkdirSync(join(dist, 'css'), { recursive: true });
  cpSync(join(root, 'web/js'), join(dist, 'js'), { recursive: true });
  cpSync(join(here, 'api.js'), join(dist, 'js/api.js')); // 서버를 부르는 코드 대신 메모리 안의 서버
  writeFileSync(join(dist, 'js/core.js'), `${readFileSync(join(root, 'server/core.js'), 'utf8')}\nexport default FamsosCore;\n`);
  cpSync(join(here, 'demo.js'), join(dist, 'js/demo.js'));
  cpSync(join(here, 'demo.css'), join(dist, 'css/demo.css'));
  cpSync(join(here, 'index.html'), join(dist, 'index.html'));

  // 링크 창에 미리 보기가 열린 주소 대신 꾸며 낸 주소를 보여 준다(누가 받아도 열리지 않는 주소)
  patch('js/model.js', 'export const siteUrl = () => `${location.origin}${location.pathname}`;', "export const siteUrl = () => 'https://famsos.example/';");

  // 색과 글자 크기: app.css 그대로다(보는 기기의 밝기 설정을 따른다).
  // 글꼴만 CSS 안에 data: 주소로 넣는다(claude.ai 아티팩트는 글꼴을 data: 주소로 받는다). 라이선스는 옆에 둔다.
  const css = readFileSync(join(root, 'web/css/app.css'), 'utf8').replace(/url\('\.\.\/fonts\/(vz-sans-[a-z0-9]+\.woff2)'\)/g,
    (_, f) => `url('data:font/woff2;base64,${readFileSync(join(root, 'web/fonts', f)).toString('base64')}')`);
  writeFileSync(join(dist, 'css/app.css'), css);
  mkdirSync(join(dist, 'fonts'));
  cpSync(join(root, 'web/fonts/OFL.txt'), join(dist, 'fonts/OFL.txt'));

  return files(dist).map((f) => relative(dist, f).split('\\').join('/')).sort();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const f of build()) console.log(f);
}

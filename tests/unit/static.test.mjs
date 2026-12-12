// 배포되는 정적 파일과 서버 규칙(server/core.js)이 서로 어긋난 곳이 없는지:
// 파일 참조, 보안 정책(CSP), 금지된 코드 패턴, 서버 오류 코드의 안내 문구, 앱이 부르는 함수, 설정 견본.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WEB = path.join(ROOT, 'web');
const read = (rel) => readFileSync(path.join(WEB, rel), 'utf8');
const walk = (dir) => readdirSync(path.join(WEB, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name).replace(/\\/g, '/')]));
const Core = createRequire(import.meta.url)('../../server/core.js');
const serverSrc = ['server/core.js', 'server/main.js'].map((f) => readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const PAGES = ['index.html', 'privacy.html'];

/** <meta http-equiv="Content-Security-Policy"> 의 내용 */
const metaCsp = (html) => /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
const directives = (csp) => csp.split(';').map((d) => d.trim()).filter(Boolean);

test('페이지가 가리키는 파일이 모두 있고, 인라인 스크립트·스타일과 바깥 파일이 없다', () => {
  for (const page of PAGES) {
    const html = read(page);
    for (const m of html.matchAll(/(?:href|src)="([^"#]+)"/g)) {
      if (/^mailto:/.test(m[1])) continue; // 처리방침의 문의 메일
      if (/^https?:/.test(m[1])) assert.fail(`${page}: 밖에서 불러오는 파일이 있다: ${m[1]}`);
      assert.ok(existsSync(path.join(WEB, m[1])), `${page} 이 가리키는 파일이 없다: ${m[1]}`);
    }
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), `${page} 에 인라인 스크립트가 없어야 한다`);
    assert.ok(!/\sstyle="/.test(html) && !/<style/.test(html), `${page} 에 인라인 스타일이 없어야 한다`);
  }
  // 글꼴 파일도 실제로 있다(CSS 가 가리키는 것)
  for (const m of read('css/app.css').matchAll(/url\('?([^')]+)'?\)/g)) {
    assert.ok(existsSync(path.join(WEB, 'css', m[1])), `app.css 가 가리키는 파일이 없다: ${m[1]}`);
  }
});

test('모든 화면 모듈이 main.js 에서 이어지고, 이어지지 않는 파일이 없다', () => {
  const seen = new Set();
  const visit = (rel) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const src = read(rel);
    for (const m of src.matchAll(/from '(\.[^']+)'/g)) visit(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  };
  visit('js/main.js');
  // <head> 에서 모듈보다 먼저 읽는 스크립트
  for (const page of PAGES) for (const m of read(page).matchAll(/<script src="(js\/[^"]+)"/g)) seen.add(m[1]);
  assert.deepEqual(walk('js').filter((f) => !seen.has(f)), [], '쓰이지 않는 모듈');
});

test('보안 정책(CSP): 페이지마다 <meta> 로 걸고, 서버는 Apps Script 주소만 연다', () => {
  // GitHub Pages 는 응답 헤더를 못 바꾸므로 페이지 안의 <meta> 로 건다.
  const csp = metaCsp(read('index.html'));
  assert.ok(csp, 'index.html 에 CSP <meta> 가 있어야 한다');
  const d = directives(csp);
  for (const must of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data:", "base-uri 'none'", "form-action 'none'"]) {
    assert.ok(d.includes(must), must);
  }
  // fetch 는 script.google.com 으로 보내고, 답은 script.googleusercontent.com 으로 넘겨받는다(넘겨받는 주소도 CSP 가 본다)
  assert.ok(d.includes("connect-src 'self' https://script.google.com https://script.googleusercontent.com"), 'connect-src');
  assert.ok(!/unsafe-inline|unsafe-eval|\*/.test(csp));
  // 개인정보 처리방침 화면은 스크립트를 읽지 않고, 서버에 연결하지 않는다
  const privacy = directives(metaCsp(read('privacy.html')) || '');
  for (const must of ["default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "base-uri 'none'", "form-action 'none'"]) assert.ok(privacy.includes(must), `privacy: ${must}`);
  assert.ok(!privacy.some((x) => x.startsWith('connect-src')), 'privacy.html 은 서버에 연결하지 않는다');
  assert.deepEqual([...read('privacy.html').matchAll(/<script\b/g)], []);

  // 틀(iframe) 막기는 헤더(frame-ancestors)로 걸 수 없어서 main.js 가 한다
  assert.match(read('js/main.js'), /window\.top !== window\.self/);
});

test('밝기와 글자 크기는 폰 설정을 따른다: 글자는 모두 rem, 크롬은 text-scale, 아이폰은 -apple-system-body', () => {
  const css = read('css/app.css');
  // 글자 크기를 px 로 고정하면 폰에서 글자를 키워도 그대로다
  assert.deepEqual([...css.matchAll(/font-size:[^;]*\d+px/g)].map((m) => m[0]), [], 'font-size 는 rem 으로');
  // 좁아지는 기준도 글자 크기를 따라 em 으로(px 로 두면 글자를 키운 폰에서는 걸리지 않는다)
  assert.deepEqual([...css.matchAll(/@media[^{]*\d+px/g)].map((m) => m[0]), [], '미디어 쿼리는 em 으로');
  assert.ok(!/^\s*(html|:root)\s*\{[^}]*font-size/m.test(css), '루트 글자 크기는 브라우저(폰 설정)에 맡긴다');
  assert.match(css, /@supports \(font: -apple-system-body\) and \(-webkit-touch-callout: default\)/);
  // 밝기: 손으로 고르는 설정(data-theme)은 없고 prefers-color-scheme 만
  assert.match(css, /@media \(prefers-color-scheme: light\)/);
  assert.ok(!css.includes('data-theme'));
  for (const page of PAGES) {
    const html = read(page);
    assert.match(html, /<meta name="text-scale" content="scale" \/>/, `${page}: text-scale`);
    assert.match(html, /<meta name="color-scheme" content="dark light" \/>/, `${page}: color-scheme`);
    assert.match(html, /<meta name="theme-color" content="#111214" media="\(prefers-color-scheme: dark\)" \/>/, `${page}: 어두운 theme-color`);
    assert.match(html, /<meta name="theme-color" content="#f2f3f6" media="\(prefers-color-scheme: light\)" \/>/, `${page}: 밝은 theme-color`);
  }
});

test('GitHub Pages 그대로 올린다: Jekyll 을 끄고, 서버 설정 파일에 기대지 않는다', () => {
  assert.ok(existsSync(path.join(WEB, '.nojekyll')), 'web/.nojekyll');
  assert.ok(!existsSync(path.join(WEB, '_headers')), '_headers 는 GitHub Pages 가 읽지 않는다');
});

test('화면 코드에 HTML 문자열 주입이나 인라인 스타일, 바깥 주소가 없다', () => {
  for (const f of walk('js')) {
    const src = read(f);
    for (const [pattern, why] of [
      [/\.innerHTML|\.outerHTML|insertAdjacentHTML|document\.write/, 'HTML 문자열을 그대로 넣는 코드'],
      [/\beval\(|new Function\(/, '문자열을 코드로 실행'],
      // 하나만 둔다: 키보드 높이(--kb)는 CSSOM 으로 적는다(style 속성 글자가 아니라서 CSP 가 막지 않는다. e2e 가 CSP 아래에서 확인한다)
      [/\.style\.(?!setProperty\('--kb')|setAttribute\('style'/, '인라인 스타일(CSP가 막는다)'],
      [/console\.log\(/, '남겨 둔 console.log'],
      [/page\.append\(/, 'page.append 는 null 을 "null" 글자로 붙인다. fill() 을 쓴다'],
    ]) assert.ok(!pattern.test(src), `${f}: ${why}`);
    // 바깥 주소는 카카오 로그인 화면 하나뿐(api.js)
    const urls = [...src.matchAll(/https?:\/\/[^\s'"`)]+/g)].map((m) => m[0])
      .filter((u) => !/^http:\/\/www\.w3\.org\//.test(u))
      .filter((u) => !(f === 'js/api.js' && u === 'https://kauth.kakao.com/oauth/authorize'));
    assert.deepEqual(urls, [], `${f} 에 바깥 주소가 있다`);
  }
});

test('서버가 내는 오류 코드를 앱이 모두 한국어로 안내한다', () => {
  const block = /const MESSAGES = \{([\s\S]*?)\n\};/.exec(read('js/ui.js'))[1];
  const messages = new Set([...block.matchAll(/^ {2}([a-z_]+): ['"]/gm)].map((m) => m[1]));
  // fail('code') · fail('code:칸') · famsosFail_('code') · error: 'code:…'
  const codes = new Set([...serverSrc.matchAll(/(?:fail|famsosFail_)\('([a-z_]+)/g), ...serverSrc.matchAll(/error: '([a-z_]+)/g)].map((m) => m[1]));
  // fail('invite_' + status)  →  invite_gone, invite_expired
  codes.delete('invite_');
  for (const s of ['gone', 'expired']) codes.add(`invite_${s}`);
  assert.ok(codes.size >= 20, `코드가 ${codes.size}개뿐이다`);
  // 앱이 스스로 내는 코드(인터넷, 카카오에서 돌아오기)
  for (const c of ['network', 'login_cancelled', 'too_many_requests']) codes.add(c);
  for (const code of codes) assert.ok(messages.has(code), `오류 코드 ${code} 의 안내 문구가 없다(ui.js)`);
  for (const code of messages) {
    if (code === 'picker_failed') continue; // 폰 연락처 고르기(화면에서 낸다)
    assert.ok(codes.has(code), `ui.js 의 ${code} 를 내는 곳이 없다`);
  }
});

test('앱이 부르는 함수와 서버 함수가 같고, 로그인 없이 되는 것은 링크 미리 보기뿐이다', () => {
  const env = { now: () => Date.now(), uuid: () => '00000000-0000-4000-8000-000000000000', token: () => 'x'.repeat(43), hash: (s) => `h:${s}` };
  const core = Core.create(env);
  const defined = new Set(core.functions);
  const called = new Set();
  // 바로 부르는 것(rpc), 뒤에서 보내는 것(later), 사본으로 읽는 것(read, sync)
  for (const f of walk('js')) for (const m of read(f).matchAll(/(?:rpc|later)\('([a-z_]+)'|(?:read|sync)\([^,()]+(?:\([^()]*\))?, '([a-z_]+)'/g)) called.add(m[1] || m[2]);
  // 앱(native-app)만 부르는 것: 알림 받을 기기 등록. 웹은 알림을 받지 않는다
  const APP_ONLY = ['device_register'];
  for (const fn of APP_ONLY) assert.ok(!called.has(fn), `웹은 ${fn} 을 부르지 않는다`);
  assert.deepEqual([...called, ...APP_ONLY].sort(), [...defined].sort());

  const anon = [];
  for (const fn of defined) {
    try {
      core.call(Core.emptyDb(), { fn, p: {} });
      anon.push(fn);
    } catch (e) {
      assert.equal(e.code, 'not_authenticated', fn);
    }
  }
  assert.deepEqual(anon, ['invite_peek']);
  // 앱도 로그인 없이 부르는 것은 invite_peek 하나뿐이다
  const anonCalls = walk('js').flatMap((f) => [...read(f).matchAll(/rpc\('([a-z_]+)'[^;]*\{ anon:/g)].map((m) => m[1]));
  assert.deepEqual([...new Set(anonCalls)], ['invite_peek']);
});

test('설정(config.js)에는 비밀값이 없고, 주소는 Apps Script 웹 앱 모양이다', () => {
  const cfg = read('config.js');
  // 카카오 REST API 키는 로그인 화면 주소에 그대로 보이는 값이라 넣어도 된다. 클라이언트 시크릿은 서버(스크립트 속성)에만.
  assert.ok(!/SECRET|secret['"]?\s*:/.test(cfg.replace(/\/\/.*$/gm, '')), '클라이언트 시크릿은 config.js 에 넣지 않는다');
  const api = /API_URL:\s*'([^']*)'/.exec(cfg)?.[1];
  assert.match(api, /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/);
  assert.match(cfg, /KAKAO_REST_KEY:\s*'[^']+'/);
});

test('개인정보 처리방침이 앱이 실제로 두는 것과 지우는 길을 적고, 앱에서 이어진다', () => {
  const html = read('privacy.html');
  for (const word of ['카카오 회원번호', '닉네임', '이름', '전화번호', '소속', '본 기록', '구글 스프레드시트', '내 정보 모두 지우기']) {
    assert.ok(html.includes(word), `privacy.html 에 '${word}'`);
  }
  // 앱이 저장하는 표가 바뀌면 처리방침도 다시 본다
  assert.deepEqual(Object.keys(Core.SCHEMA), ['users', 'sessions', 'people', 'contacts', 'circles', 'members', 'invites', 'requests', 'events', 'holidays', 'devices', 'meta']);
  assert.ok(read('js/views/manage.js').includes("'내 정보 모두 지우기'"), '설정의 지우기 버튼 이름과 같아야 한다');
  const linked = walk('js').filter((f) => read(f).includes("'privacy.html'"));
  assert.ok(linked.includes('js/views/welcome.js') && linked.includes('js/views/manage.js'), `처리방침 링크: ${linked}`);
});

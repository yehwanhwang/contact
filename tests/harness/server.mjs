// 개발·테스트용 서버. 실제 서비스에서는 쓰지 않는다.
//
//   web/ 의 정적 파일  +  Apps Script 흉내(apps-script/Code.gs 를 그대로, 시트는 메모리)  +  카카오 로그인 흉내
//
// 앱 코드는 실제 서비스와 똑같은 요청을 보낸다:
//   GET  /dev/kakao/authorize   카카오 로그인 화면 대신 "개발용 사용자 고르기"(쿠키 famsos_dev_user 가 있으면 바로 통과)
//   POST /api                   Apps Script 웹 앱처럼 답을 다른 주소에 두고 302 로 넘긴다
//   GET  /api/echo?key=…        넘겨받은 답(script.googleusercontent.com 자리)
// 서버 코드가 카카오에 묻는 것(토큰 받기, 사용자 정보)은 아래 kakao 가 대신 답한다.
//
// 실행: node tests/harness/server.mjs [--port 8787] [--slow]
//   --slow  요청마다 1.2초 늦게 답한다(실제 Apps Script 처럼). 시트는 메모리에만 있어 끄면 사라진다.
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGas } from './gas.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const WEB = path.join(ROOT, 'web');
const args = process.argv.slice(2);
const opt = (name, dflt) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : dflt);

export const KAKAO_REST_KEY = 'dev-rest-key';
export const KAKAO_CLIENT_SECRET = 'dev-client-secret';

// 정적 파일은 GitHub Pages 처럼 보안 헤더 없이 낸다. 보안 정책(CSP)은 페이지 안의 <meta> 가 건다.
const DEV_PAGE_CSP = "default-src 'none'; style-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'";

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const send = (res, status, body, headers = {}) => {
  const data = body == null ? '' : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
  res.end(data);
};
async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw;
}

/** 카카오 흉내: 로그인 화면이 준 code 를 토큰으로, 토큰을 사용자 정보로 바꾼다. */
function fakeKakao() {
  const users = new Map(); // 이름(카카오 닉네임) → 카카오 회원번호
  const codes = new Map(); // code → { name, redirect_uri }
  const tokens = new Map(); // 카카오 접근 토큰 → 이름
  let next = 4000000001;
  const idOf = (name) => {
    if (!users.has(name)) users.set(name, next++);
    return users.get(name);
  };
  return {
    users,
    issue(name, redirectUri) {
      idOf(name);
      const code = randomBytes(24).toString('base64url');
      codes.set(code, { name, redirect_uri: redirectUri });
      return code;
    },
    /** UrlFetchApp.fetch 자리 */
    fetch(url, opts = {}) {
      if (url === 'https://kauth.kakao.com/oauth/token') {
        const p = opts.payload || {};
        const entry = codes.get(p.code);
        codes.delete(p.code); // 한 번만 쓴다
        if (p.grant_type !== 'authorization_code' || p.client_id !== KAKAO_REST_KEY || p.client_secret !== KAKAO_CLIENT_SECRET) {
          return { code: 401, body: { error: 'invalid_client' } };
        }
        if (!entry || entry.redirect_uri !== p.redirect_uri) return { code: 400, body: { error: 'invalid_grant', error_code: 'KOE320' } };
        const access = randomBytes(24).toString('base64url');
        tokens.set(access, entry.name);
        return { code: 200, body: { access_token: access, token_type: 'bearer', expires_in: 21599 } };
      }
      if (url === 'https://kapi.kakao.com/v2/user/me') {
        const name = tokens.get(String(opts.headers?.Authorization || '').replace(/^Bearer /, ''));
        if (!name) return { code: 401, body: { code: -401, msg: 'this access token does not exist' } };
        return { code: 200, body: { id: idOf(name), properties: { nickname: name }, kakao_account: { profile_nickname_needs_agreement: false, profile: { nickname: name } } } };
      }
      return { code: 404, body: '' };
    },
  };
}

/**
 * @param opts.port    0 이면 빈 포트
 * @param opts.latency 요청마다 늦출 시간(ms)
 */
export async function start({ port = Number(opt('port', process.env.PORT || 8787)), latency = args.includes('--slow') ? 1200 : 0 } = {}) {
  const kakao = fakeKakao();
  const gas = createGas({ fetch: (url, o) => kakao.fetch(url, o) });
  const answers = new Map(); // /api/echo 로 넘길 답
  let base = '';

  function authorize(req, res, url) {
    const q = url.searchParams;
    const redirect = q.get('redirect_uri');
    if (q.get('client_id') !== KAKAO_REST_KEY || q.get('response_type') !== 'code' || !redirect) return send(res, 400, { error: 'invalid_request' });
    if (redirect !== base) return send(res, 400, { error: 'invalid_request', error_code: 'KOE006', msg: '등록하지 않은 리다이렉트 URI' });
    const back = (params) => {
      const u = new URL(redirect);
      for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
      if (q.get('state')) u.searchParams.set('state', q.get('state'));
      return send(res, 302, '', { Location: u.toString() });
    };
    if (q.get('cancel')) return back({ error: 'access_denied', error_description: 'User denied access' });
    const cookieUser = /(?:^|;\s*)famsos_dev_user=([^;]+)/.exec(req.headers.cookie || '')?.[1];
    const name = q.get('dev_user') || (cookieUser && decodeURIComponent(cookieUser));
    if (name) return back({ code: kakao.issue(name, redirect) });

    const self = (extra) => esc(`${url.pathname}${url.search}&${extra}`);
    const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>개발용 카카오 로그인</title><link rel="stylesheet" href="/css/app.css">
<main class="app"><h1>개발용 카카오 로그인</h1>
<p class="lead">실제 서비스에서는 이 자리에 카카오 로그인 화면이 나옵니다. 쓸 사용자를 고르세요. 이름은 카카오 닉네임처럼 이름 칸에 미리 채워집니다.</p>
<ul>${[...kakao.users.keys()].map((n) => `<li><a href="${self(`dev_user=${encodeURIComponent(n)}`)}">${esc(n)}</a></li>`).join('')}</ul>
<form method="get" action="${esc(url.pathname)}">${[...q].map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('')}
<label class="field"><span>새 사용자 이름</span><input name="dev_user" required></label> <button class="btn">로그인</button></form>
<p><a href="${self('cancel=1')}">취소(카카오 로그인을 마치지 않음)</a></p></main>`;
    return send(res, 200, html, { 'Content-Type': MIME['.html'], 'Content-Security-Policy': DEV_PAGE_CSP });
  }

  async function api(req, res, url) {
    if (url.pathname === '/api/echo') {
      const key = url.searchParams.get('key');
      const out = answers.get(key);
      answers.delete(key);
      if (!out) return send(res, 404, 'not found', { 'Content-Type': 'text/plain' });
      return send(res, 200, out, { 'Access-Control-Allow-Origin': '*' });
    }
    if (req.method === 'GET') return send(res, 200, gas.context.doGet().getContent(), { 'Content-Type': 'text/plain; charset=utf-8' });
    if (req.method !== 'POST') return send(res, 405, 'method not allowed', { 'Content-Type': 'text/plain' });
    const body = await readBody(req);
    if (latency) await new Promise((r) => setTimeout(r, latency));
    const out = gas.context.doPost({ postData: { contents: body, type: req.headers['content-type'] || '' } }).getContent();
    const key = randomBytes(16).toString('base64url');
    answers.set(key, out);
    return send(res, 302, '', { Location: `/api/echo?key=${key}`, 'Access-Control-Allow-Origin': '*' });
  }

  async function serveStatic(req, res, url) {
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    if (rel === '/config.js') {
      // 개발용 설정: 같은 주소의 흉내 서버와 흉내 카카오를 쓴다
      const cfg = { API_URL: `${base}api`, KAKAO_REST_KEY, KAKAO_AUTH_URL: `${base}dev/kakao/authorize`, DEV: true };
      return send(res, 200, `globalThis.FAMSOS_CONFIG = ${JSON.stringify(cfg)};`, { 'Content-Type': MIME['.js'] });
    }
    const file = path.normalize(path.join(WEB, rel));
    if (!file.startsWith(WEB + path.sep)) return send(res, 403, 'forbidden', { 'Content-Type': 'text/plain' });
    try {
      const data = await readFile(file);
      send(res, 200, data, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    } catch {
      send(res, 404, 'not found', { 'Content-Type': 'text/plain' });
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    try {
      if (url.pathname === '/dev/kakao/authorize') return authorize(req, res, url);
      if (url.pathname === '/api' || url.pathname === '/api/echo') return await api(req, res, url);
      return await serveStatic(req, res, url);
    } catch (e) {
      send(res, 500, { message: String(e?.message || e) });
    }
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  base = `http://localhost:${server.address().port}/`;
  // Apps Script 처음 설정과 스크립트 속성(실제로는 사람이 한 번 한다)
  gas.properties.setProperty('KAKAO_REST_KEY', KAKAO_REST_KEY);
  gas.properties.setProperty('KAKAO_CLIENT_SECRET', KAKAO_CLIENT_SECRET);
  gas.properties.setProperty('SITE_URL', base);
  gas.run('setup');
  server.url = base;
  server.gas = gas;
  server.kakao = kakao;
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const server = await start();
  console.log(`개발 서버: ${server.url}\n(시트는 메모리에만 있어요. 끄면 처음으로 돌아가요.)`);
}

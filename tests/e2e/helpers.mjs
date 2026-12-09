// E2E 도우미: 개발 서버(Apps Script 흉내 + 카카오 로그인 흉내)와 실제 브라우저(Chromium)로 화면을 밟는다.
//
// 준비물: playwright.  npm i -D playwright && npx playwright install chromium
// 다른 크롬을 쓰려면 CHROME_PATH 환경 변수에 실행 파일 경로를 준다.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { start } from '../harness/server.mjs';

function loadPlaywright() {
  try {
    return createRequire(import.meta.url)('playwright');
  } catch {
    throw new Error('E2E 테스트에는 playwright 가 필요해요:  npm i -D playwright && npx playwright install chromium');
  }
}

/** 서버가 시트에 두는 링크 토큰의 해시(SHA-256, 16진수) */
export const tokenHash = (token) => createHash('sha256').update(token).digest('hex');
export const DAY = 86_400_000;
export const isoAgo = (ms) => new Date(Date.now() - ms).toISOString();
/** 한국 날짜(YYYY-MM-DD), n일 뒤 */
export const kstDay = (n = 0) => new Date(Date.now() + 9 * 3600_000 + n * DAY).toISOString().slice(0, 10);

export const UA = {
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  androidKakao: 'Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.8.5',
  samsungInternet: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneKakao: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5',
};

/** 서버(빈 시트)와 브라우저를 띄운다. 테스트 파일마다 한 번. */
export async function setup() {
  const server = await start({ port: 0 });
  const { chromium } = loadPlaywright();
  // 로캘이 비어 있는 리눅스에서는 크로미엄이 한글 파일 이름을 'download'로 바꾼다. 폰처럼 UTF-8로 띄운다.
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, env: { ...process.env, LANG: process.env.LANG || 'C.UTF-8' } });
  return {
    base: server.url,
    browser,
    gas: server.gas,
    /** 시트를 직접 고친다(주인이 시트를 손으로 고친 것과 같다: 시간 옮기기, 링크 닫기). fn(db) 이 표를 고친다. */
    edit: (fn) => server.gas.edit(fn),
    /** 시트의 지금 내용 */
    read: () => server.gas.read(),
    /** 이름으로 사람(people 줄)을 찾는다 */
    person: (name) => server.gas.read().people.find((p) => p.name === name),
    close: async () => {
      await browser.close();
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    },
  };
}

/**
 * 사용자 한 명의 폰(브라우저 컨텍스트).
 * @param login          개발용 로그인 이름(카카오 계정에 해당). 이름 칸에 미리 채워진다.
 * @param opts.contacts  폰 연락처 고르기(Contact Picker)가 돌려줄 사람들. 주면 안드로이드 크롬처럼 고르기가 된다.
 * @param opts.leave     앱 안 화면에서 크롬·사파리로 넘어가는 것을 그대로 둔다(기본은 '여기서 계속하기'를 누른 상태).
 * @param opts.keepalive 뒤에서 보내는 저장의 keepalive. page.route 로 /api 를 가로채는 테스트는 false 로 둔다
 *                       (플레이라이트가 가로챈 keepalive 요청은 끝나지 않는다. 브라우저에서는 문제가 없다).
 */
export async function device(env, login, { colorScheme = 'dark', userAgent, contacts, leave = false, keepalive = true, viewport = { width: 390, height: 844 } } = {}) {
  const ctx = await env.browser.newContext({
    viewport, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme, deviceScaleFactor: 1,
    permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true, ...(userAgent ? { userAgent } : {}),
  });
  ctx.setDefaultTimeout(Number(process.env.E2E_TIMEOUT || 15000)); // 화면이 멈췄을 때 오래 기다리지 않는다
  await ctx.addCookies([{ name: 'famsos_dev_user', value: encodeURIComponent(login), url: env.base }]);
  // 앱 안 화면(카카오톡)은 열자마자 크롬으로 넘어간다. 그 화면 자체를 보는 테스트가 아니면 '여기서 계속하기'를 누른 것으로 둔다.
  if (!keepalive) await ctx.addInitScript(() => { window.FAMSOS_KEEPALIVE = false; });
  if (!leave) await ctx.addInitScript(() => { try { sessionStorage.setItem('famsos.left', 'stay'); } catch { /* about:blank */ } });
  // 받아 주기를 기다리는 화면은 15초마다 서버에 묻는다. 테스트에서는 더 자주.
  await ctx.addInitScript(() => { window.FAMSOS_POLL_MS = 300; });
  if (contacts) {
    await ctx.addInitScript((list) => {
      Object.defineProperty(navigator, 'contacts', {
        configurable: true,
        value: { select: async () => list, getProperties: async () => ['name', 'tel'] },
      });
    }, contacts);
  }
  const page = await ctx.newPage();
  // 화면에서 난 오류(예외, CSP 위반, console.error). 서버가 일부러 거절한 요청의 로그는 뺀다.
  const problems = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/Failed to load resource/.test(m.text())) return;
    problems.push(`console: ${m.text()}`);
  });
  return { env, login, ctx, page, problems };
}

let seq = 0;
/** 겹치지 않는 로그인 이름 */
export const uniq = (prefix) => `${prefix}-${++seq}-${Math.random().toString(36).slice(2, 6)}`;

export const heading = (p, name) => p.page.getByRole('heading', { name, exact: true });
export const dialog = (p, name) => (name ? p.page.getByRole('dialog', { name }) : p.page.getByRole('dialog'));
export const toast = (p, text) => p.page.locator('.toast', { hasText: text });

/** 첫 화면(또는 초대 링크)을 열고 카카오로 들어간다. 개발 서버는 쿠키의 이름으로 바로 로그인시킨다. */
export async function enter(p, url = p.env.base) {
  await p.page.goto(url);
  await p.page.getByRole('button', { name: '카카오로 들어가기' }).click();
}

/** 처음 들어와 이름을 정한다. 링크(url)를 눌러 들어왔으면 이름을 정하면서 그 링크를 보낸 사람에게 받아 달라고 묻는다. */
let phoneSeq = 0;
export async function signUp(p, name, { url } = {}) {
  p.name = name;
  await enter(p, url);
  await p.page.getByLabel('이름', { exact: true }).fill(name);
  // 이름마다 다른 꾸며 낸 번호(010-0000-xxxx)
  p.phone = `0100000${String(1000 + (++phoneSeq)).padStart(4, '0')}`;
  await p.page.getByLabel('전화번호', { exact: true }).fill(p.phone);
  await p.page.getByRole('button', { name: '시작하기' }).click();
  await heading(p, '우리 가족').waitFor();
}

/**
 * 우리 가족 화면을 새로 연다(가족이 카톡 링크를 다시 누른 것처럼).
 * 같은 주소로 goto 하면 브라우저가 다시 읽지 않으므로 빈 페이지를 거친다.
 * 화면은 다 그린 다음에 바꿔 끼우므로, 제목이 보이면 목록도 이미 있다.
 */
export async function home(p) {
  await p.page.goto('about:blank');
  await p.page.goto(p.env.base + '#/');
  await heading(p, '우리 가족').waitFor();
  await settled(p);
}

/**
 * 뒤에서 읽고 보내는 일이 모두 끝났을 때. 화면은 기기에 둔 사본으로 먼저 그려지므로,
 * 다른 기기에서 바뀐 것(테스트가 서버에 직접 넣은 것 포함)을 보려면 이것을 기다린다.
 */
export const settled = (p) => p.page.waitForFunction(() => !document.documentElement.hasAttribute('data-syncing') && !document.body.classList.contains('busy'));

/** 가족 연결하기에서 링크를 만들어 주소를 돌려준다(보내는 것은 테스트가 주소를 직접 여는 것으로 대신한다) */
export async function sendLink(p) {
  await p.page.goto(p.env.base + '#/connect');
  await p.page.getByRole('button', { name: '링크 보내기' }).click();
  const sheet = dialog(p, '링크가 준비됐어요');
  const url = await sheet.locator('.linkbox').textContent();
  await sheet.getByRole('button', { name: '닫기' }).click();
  await sheet.waitFor({ state: 'detached' });
  // 창은 닫히자마자 보이지 않게 되고, 창이 넣은 히스토리 항목은 바로 다음 차례에 뺀다(ui.js). 그것까지 기다린다.
  await p.page.waitForFunction(() => !history.state?.famsosSheet);
  return url;
}

/**
 * 링크를 만든 사람이 우리 가족 화면의 '들어오려고 해요'를 눌러 답한다.
 * choice: '받기' | '안 받기' | '나하고만 보기' | '함께 보기'(먼저 들어온 사람이 있을 때)
 * 열린 창(dialog)을 돌려주기 전에 고르게 하려면 choice 를 비운다.
 */
export async function answer(p, name, choice) {
  await home(p);
  await p.page.getByRole('button', { name: new RegExp(`^${name}님이 들어오려고 해요`) }).click();
  const sheet = dialog(p, `${name}님이 들어오려고 해요`);
  await sheet.waitFor();
  if (!choice) return sheet;
  await sheet.getByRole('button', { name: choice === '함께 보기' ? /함께 보기/ : new RegExp(`^${choice}`) }).click();
  await toast(p, choice === '안 받기' ? '받지 않았어요' : `${name}님을 받았어요`).waitFor();
  await sheet.waitFor({ state: 'detached' });
  await settled(p); // 받은 사람은 이름부터 보이고('연결하는 중이에요'), 목록은 뒤에서 읽어 온다
  return sheet;
}

const FAMILY = '[aria-label="연결된 가족"] a.row.person';

/** 첫 화면에 보이는 가족 이름(위에서부터) */
export async function people(p) {
  await home(p);
  return p.page.locator(`${FAMILY} .row-title`).allTextContents();
}

/** 가족 줄 아래의 설명(언제 확인한 목록인지) */
export const peopleSub = (p) => p.page.locator(`${FAMILY} .row-sub`).allTextContents();

/** 지금 화면에 그려진 가족 이름(화면을 새로 열지 않는다) */
export const shownPeople = (p) => p.page.locator(`${FAMILY} .row-title`).allTextContents();

/** 가족 이름을 눌러 그 사람의 화면으로 */
export async function openPerson(p, name) {
  await home(p);
  await p.page.locator(FAMILY, { has: p.page.locator('.row-title', { hasText: new RegExp(`^${name}$`) }) }).click();
  await heading(p, name).waitFor();
  await settled(p); // 사본으로 먼저 그렸으면, 서버에 닿는 것(본 기록이 남는 것)은 뒤에서 읽을 때다
}

/** 첫 화면의 '나' 줄(내 비상연락처). 비상연락처가 하나도 없으면 이 줄은 없다(준비 카드의 '내 비상연락처 넣기'가 대신한다). */
export const meRow = (p) => p.page.locator('a.row.person:has(.avatar.me)');

/** 내 비상연락처 화면으로. 제목은 내 이름이다. 목록이 비어 있으면 '나' 줄이 없어서 주소로 연다. */
export async function openMine(p) {
  await home(p);
  if (await meRow(p).count()) await meRow(p).click();
  else await p.page.goto(`${p.env.base}#/p/${p.env.person(p.name).id}`);
  await p.page.locator('.me-tag').waitFor();
  await settled(p);
}

/** 지금 화면의 연락처 이름 */
export const contactNames = (p) => p.page.locator('.contact .row-title').allTextContents();

/** 연락처 한 줄(가족의 목록에서는 전화 링크, 내 목록에서는 고치기 버튼) */
export const contactRow = (p, name) => p.page.locator('.contact-main', { has: p.page.locator('.row-title', { hasText: new RegExp(`^${name}$`) }) });

/** 내 목록의 줄을 눌러 고치는 창을 연다 */
export async function openContact(p, name) {
  await contactRow(p, name).click();
  await dialog(p, '연락처 고치기').waitFor();
  return dialog(p, '연락처 고치기');
}

/** 지금 화면의 기록 문장 */
export const logLines = (p) => p.page.locator('.log .what').allTextContents();

/** 넣기 화면에서 한 명 적어 넣는다 */
export async function addOne(p, name, phone, tag) {
  const { page } = p;
  await page.getByLabel('이름', { exact: true }).fill(name);
  await page.getByLabel('전화번호').fill(phone);
  if (tag) await page.getByRole('radio', { name: tag, exact: true }).check();
  await page.getByRole('button', { name: '넣기', exact: true }).click();
  // 버튼이 잠깐 '넣었어요'로 바뀌고, 아래 '방금 넣은 분'에 이름이 남는다
  await page.locator('.added', { hasText: name }).waitFor();
}

/** 가로로 넘치는 것이 없는지(좁은 폰에서 글자가 잘리거나 옆으로 밀리지 않는지) */
export async function horizontalOverflow(p) {
  return p.page.evaluate(() => document.scrollingElement.scrollWidth - window.innerWidth);
}

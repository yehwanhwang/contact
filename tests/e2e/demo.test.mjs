// 미리 보기(demo/): 서버 없이 꾸며 낸 가족으로 화면을 눌러 보는 페이지가 실제로 도는지.
// 규칙은 진짜 서버의 server/core.js 를 브라우저 안에서 그대로 쓴다. 규칙 자체는 tests/server 가 본다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startDemo } from '../../demo/serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let server; let browser; let url;
const problems = [];

before(async () => {
  ({ server, url } = await startDemo({ port: 0 }));
  browser = await createRequire(import.meta.url)('playwright').chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
});
after(async () => {
  try {
    assert.deepEqual(problems, [], '미리 보기 화면에서 오류가 났다');
  } finally {
    await browser?.close();
    server?.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});

/** 미리 보기를 새로 연다(꾸며 낸 가족은 페이지를 열 때마다 처음 상태다) */
async function open(colorScheme = 'dark') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme });
  ctx.setDefaultTimeout(Number(process.env.E2E_TIMEOUT || 15000));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`));
  await page.goto(url);
  await page.getByRole('heading', { name: '우리 가족', exact: true }).waitFor();
  return page;
}
const family = (page) => page.locator('[aria-label="연결된 가족"] a.row.person .row-title').allTextContents();
const mine = (page) => page.locator('a.row.person:has(.avatar.me)');
/**
 * '보는 사람'을 바꾸고, 그 사람의 가족 화면이 뜰 때까지 기다린다.
 * 비상연락처가 있는 사람은 '나' 줄의 이름으로 안다. 아직 없는 사람은 '나' 줄이 없으니 그 사람 화면에만 있는 글(only)로 안다.
 */
async function seeAs(page, key, name, only) {
  await page.selectOption('#demo-who', key);
  if (only) await page.getByText(only).first().waitFor();
  else await mine(page).locator('.row-title', { hasText: new RegExp(`^${name}$`) }).waitFor();
}
const toast = (page, text) => page.locator('.toast', { hasText: text });

test('미리 보기는 진짜 서버의 규칙(server/core.js)과 글꼴을 그대로 싣는다', () => {
  const dist = path.join(ROOT, 'demo/dist');
  const core = readFileSync(path.join(ROOT, 'server/core.js'), 'utf8');
  assert.ok(readFileSync(path.join(dist, 'js/core.js'), 'utf8').startsWith(core));
  const css = readFileSync(path.join(dist, 'css/app.css'), 'utf8');
  assert.equal(css.match(/url\('data:font\/woff2;base64,/g).length, 1, '글꼴(굵기가 모두 든 파일 하나)을 CSS 안에');
  assert.ok(!/url\('\.\.\/fonts\//.test(css));
  assert.deepEqual(readdirSync(path.join(dist, 'fonts')), ['OFL.txt']);
});

test('보는 사람을 바꾸면 그 사람과 연결된 가족만 보이고, 어두운 화면 기기에서는 어둡게 보인다', async () => {
  const page = await open();
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(17, 18, 20)');
  assert.deepEqual(await family(page), ['김영숙', '황철수', '이수진']);
  // 급할 때 여는 화면이라 가족이 '나'보다 위에 있다
  const y = async (loc) => (await loc.first().boundingBox()).y;
  assert.ok((await y(page.locator('[aria-label="연결된 가족"]'))) < (await y(mine(page))));
  assert.match(await page.locator('[aria-label="연결된 가족"] .row-sub .stale').textContent(), /확인한 지 오래됐어요/);
  await seeAs(page, 'u-mom', '김영숙');
  assert.deepEqual(await family(page), ['황예환'], '엄마에게 아빠와 아내는 보이지 않는다');
  await seeAs(page, 'u-wife', '이수진');
  assert.deepEqual(await family(page), ['황예환', '이장인', '박장모']);
  await seeAs(page, 'u-fil', '이장인');
  assert.deepEqual(await family(page), ['이수진', '박장모'], '장인어른에게 사위는 보이지 않는다');
  await page.context().close();
});

test('엄마가 넘긴 링크를 누른 외삼촌은 기다리고, 내가 함께 보기를 고르면 엄마와 외삼촌이 서로 본다', async () => {
  const page = await open();
  await seeAs(page, 'u-uncle', '김동수', '황예환님이 받아 주면 열려요');
  assert.deepEqual(await family(page), []);
  await seeAs(page, 'u-me', '황예환');
  await page.getByRole('button', { name: /김동수님이 들어오려고 해요/ }).click();
  const sheet = page.getByRole('dialog', { name: '김동수님이 들어오려고 해요' });
  await sheet.getByText('이 링크로 먼저 들어온 사람: 김영숙').waitFor();
  await sheet.getByRole('button', { name: /김영숙님과 함께 보기/ }).click();
  await toast(page, '김동수님을 받았어요').waitFor();
  await page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '김동수' }).waitFor();
  await seeAs(page, 'u-mom', '김영숙');
  assert.deepEqual(await family(page), ['황예환', '김동수']);
  await page.context().close();
});

test('전화는 걸지 않고, 넣기와 링크 보내기, 명절 점검은 눌러 볼 수 있다', async () => {
  const page = await open();
  await page.locator('[aria-label="연결된 가족"] a.row', { hasText: '김영숙' }).click();
  await page.getByRole('heading', { name: '김영숙', exact: true }).waitFor();
  assert.ok((await page.locator('.contact .row-title').count()) >= 2);
  // 줄 전체가 전화 링크다
  assert.match(await page.locator('.contact a.contact-main').first().getAttribute('href'), /^tel:010/);
  await page.locator('.contact a.contact-main').first().click();
  await toast(page, '미리 보기라서 전화를 걸지 않아요').waitFor();
  assert.match(page.url(), /#\/p\/[0-9a-f-]{36}$/, '전화 링크를 따라가지 않는다');

  // 내 목록: 가족이 본 기록이 있고, 폰 연락처에서 고른 세 명이 들어간다
  await page.getByRole('link', { name: '우리 가족' }).click();
  await mine(page).click();
  await page.locator('.me-tag').waitFor();
  assert.ok((await page.locator('.log .what').allTextContents()).includes('김영숙님이 봤어요'));
  const before = await page.locator('.contact').count();
  await page.getByRole('link', { name: '연락처 넣기' }).click();
  await page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await toast(page, '3명을 넣었어요').waitFor();
  await page.locator('.me-tag').waitFor();
  assert.equal(await page.locator('.contact').count(), before + 3);

  // 링크: 꾸며 낸 주소가 보이고, 보내기는 흉내만 낸다
  await page.getByRole('link', { name: '우리 가족' }).click();
  await page.getByRole('link', { name: '가족 연결하기' }).first().click();
  await page.getByRole('button', { name: '링크 보내기' }).click();
  const sheet = page.getByRole('dialog', { name: '링크가 준비됐어요' });
  assert.match(await sheet.locator('.linkbox').textContent(), /^https:\/\/famsos\.example\/#j=[A-Za-z0-9_-]{43}$/);
  await sheet.getByRole('button', { name: '카톡으로 보내기' }).click();
  await toast(page, '미리 보기라서 보내지 않아요').waitFor();
  await sheet.getByRole('button', { name: '닫기' }).click();

  // 명절 점검 화면
  await page.goto(url + '#/check');
  await page.getByRole('heading', { name: '이 분들 그대로인가요?' }).waitFor();
  await page.getByRole('button', { name: '그대로예요' }).click();
  await toast(page, '확인했어요').waitFor();
  await page.context().close();
});

test('처음 온 가족: 받은 링크로 들어와 이름을 정하면 기다리고, 내가 받아 주면 열린다', async () => {
  const page = await open();
  await page.selectOption('#demo-who', 'u-new');
  await page.getByText('황예환님이 보낸 링크예요').waitFor();
  await page.getByRole('button', { name: '카카오로 들어가기' }).click();
  assert.equal(await page.getByLabel('이름', { exact: true }).inputValue(), '박민수', '카카오 닉네임이 미리 채워진다');
  await page.getByLabel('전화번호', { exact: true }).fill('01000000008');
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.getByRole('heading', { name: '우리 가족', exact: true }).waitFor();
  await page.getByText('황예환님이 받아 주면 열려요').waitFor();
  assert.deepEqual(await family(page), []);
  // 기다리는 동안 할 일은 내 비상연락처 넣기 하나다
  assert.deepEqual(await page.locator('[aria-label="시작하기"] a.btn').allTextContents(), ['연락처 넣기']);

  await seeAs(page, 'u-me', '황예환');
  await page.getByRole('button', { name: /박민수님이 들어오려고 해요/ }).click();
  await page.getByRole('dialog', { name: '박민수님이 들어오려고 해요' }).getByRole('button', { name: '받기', exact: true }).click();
  await toast(page, '박민수님을 받았어요').waitFor();
  await page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '박민수' }).waitFor();
  // 다시 '처음 온 가족'을 고르면 이미 들어온 사람이라 가족 화면이 바로 열린다
  await seeAs(page, 'u-new', '박민수', '내 비상연락처 넣기');
  assert.deepEqual(await family(page), ['황예환']);
  await page.context().close();
});

test('미리 보기도 보는 기기의 밝기를 따르고, 담은 화면이 밝기를 넣어도 바뀌지 않는다', async () => {
  const page = await open('light');
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(await bg(), 'rgb(242, 243, 246)');
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.waitForTimeout(100);
  assert.equal(await bg(), 'rgb(242, 243, 246)');
  await page.goto(url + '#/manage');
  await page.locator('main h1', { hasText: '설정' }).waitFor();
  assert.equal(await page.getByText('밝게 보기').count(), 0);
  await page.context().close();
});

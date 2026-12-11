// 폰마다 다른 길과 가장자리 상황: 안드로이드 연락처 고르기, 20명 한도, 카카오톡 안 화면, 공유 창,
// 닫힌 링크, 폰의 뒤로 버튼, 느린 연결, 로그인 다녀오기, 로그인이 끝났을 때.
// 시뮬레이션(docs/SIMULATION.md)에서 찾은 문제마다 다시 생기지 않게 하는 테스트가 여기 있다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  setup, device, signUp, enter, home, settled, heading, dialog, toast, sendLink, answer, people, openMine, openPerson, openContact, meRow, contactNames, addOne, UA, uniq,
  tokenHash, isoAgo,
} from './helpers.mjs';

let env;
const opened = [];
const phone = async (login, opts) => {
  const p = await device(env, login, opts);
  opened.push(p);
  return p;
};

before(async () => {
  env = await setup();
});
after(async () => {
  try {
    for (const p of opened) assert.deepEqual(p.problems, [], `${p.login} 화면에 오류가 없어야 한다`);
  } finally {
    await env?.close();
  }
});

/** 넣기 화면으로. 처음(목록이 비었을 때)에는 우리 가족의 '시작하기'에서, 그 뒤에는 내 목록에서 간다. */
async function myAdd(p) {
  await home(p);
  if (await meRow(p).count()) {
    await meRow(p).click();
    await p.page.locator('.me-tag').waitFor();
  }
  await p.page.getByRole('link', { name: '연락처 넣기', exact: true }).click();
  await heading(p, '연락처 넣기').waitFor();
}

/** 넣기 화면의 '다 됐어요'를 누르고 내 목록으로. 시작하기에서 왔으면 우리 가족을 거친다. */
async function doneToMine(p) {
  await p.page.getByRole('button', { name: '다 됐어요' }).click();
  await p.page.locator('main h1', { hasNotText: '연락처 넣기' }).waitFor();
  if (!(await p.page.locator('.me-tag').count())) {
    await heading(p, '우리 가족').waitFor();
    await meRow(p).click();
  }
  await p.page.locator('.me-tag').waitFor();
}

/** 화면을 거치지 않고 서버 함수를 부른다(준비용). 앱처럼 text/plain 으로 보내고, 넘겨받은 답을 읽는다. */
const rpcAs = (p, fn, payload = {}) => p.page.evaluate(async ([fn, payload]) => {
  const s = JSON.parse(localStorage.getItem('famsos.session'));
  const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, p: payload, token: s.token }) });
  return r.json();
}, [fn, payload]);

test('안드로이드 크롬: 폰 연락처에서 여러 명을 고르고 완료를 누르면 바로 들어가고 내 목록이 열린다. 어디 분인지는 거기서 적는다', async () => {
  const picked = [
    { name: ['김순덕'], tel: ['010-1234-5678'] },
    { name: ['박영희'], tel: ['02-123-4567', '+82 10-2222-3333'] },
    { name: ['번호 없는 사람'], tel: [] },
    { name: [], tel: ['010-7777-8888'] },
  ];
  const p = await phone(uniq('android'), { userAgent: UA.androidChrome, contacts: picked });
  await signUp(p, '안드로이드');
  await myAdd(p);
  await p.page.getByText("넣을 분을 누르고 오른쪽 위 '완료'를 누르면 바로 들어가요.").waitFor();
  // 고를 수 있는 폰에서는 크롬으로 열라는 안내가 없다
  assert.equal(await p.page.getByRole('link', { name: '크롬에서 열기' }).count(), 0);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  // 한 번 더 묻지 않는다: 연락처 화면에서 완료를 누른 것으로 끝난다
  await toast(p, '3명을 넣었어요. 번호가 없는 1명은 뺐어요.').waitFor();
  // 시작하기에서 왔어도 내 목록이 열린다: 방금 들어간 분이 눈앞에 보인다
  await p.page.locator('.me-tag').waitFor();
  // 번호가 둘이면 휴대전화를 넣는다. 이름이 없는 연락처는 번호를 이름 자리에 둔다(줄을 눌러 고친다).
  assert.deepEqual((await contactNames(p)).sort(), ['010-7777-8888', '김순덕', '박영희']);
  assert.deepEqual((await p.page.locator('.contact .num').allTextContents()).sort(), ['010-1234-5678', '010-2222-3333', '010-7777-8888']);
  assert.doesNotMatch(await p.page.locator('main').innerText(), /\b(null|undefined)\b/);

  // 어디 분인지는 줄을 눌러 적는다. 안 적은 분이 있는 동안에는 그렇게 알려 준다.
  await p.page.getByText('줄을 누르면 어디 분인지').waitFor();
  const sheet = await openContact(p, '김순덕');
  await sheet.getByRole('radio', { name: '교회' }).check();
  await sheet.getByRole('button', { name: '저장' }).click();
  await sheet.waitFor({ state: 'detached' });
  await p.page.locator('.contact .tag', { hasText: '교회' }).waitFor();

  // 넣기 화면은 히스토리에 남지 않는다: 위의 '우리 가족'으로 돌아가면 다음 할 일(가족 연결하기)이 보인다
  await p.page.getByRole('link', { name: '우리 가족' }).click();
  await heading(p, '우리 가족').waitFor();
  await p.page.getByRole('region', { name: '시작하기' }).getByRole('link', { name: '가족 연결하기', exact: true }).waitFor();
  await meRow(p).click();
  await p.page.locator('.me-tag').waitFor();

  // 같은 사람을 또 고르면 건너뛰고, 넣은 것이 없으면 넣기 화면에 머문다
  await myAdd(p);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await toast(p, '고른 분은 모두 이미 넣었어요. 번호가 없는 1명은 뺐어요.').waitFor();
  await heading(p, '연락처 넣기').waitFor();
});

test('아무도 넘어오지 않으면(완료를 안 눌렀다, 번호가 없다, 연락처 화면이 안 열린다) 버튼 아래에 할 일을 남기고 직접 적는 칸을 펼친다', async () => {
  const p = await phone(uniq('nonum'), { userAgent: UA.androidChrome, contacts: [{ name: ['번호 없는 사람'], tel: [] }, { name: ['이상한 번호'], tel: ['12'] }] });
  await signUp(p, '번호없음');
  await myAdd(p);
  const note = p.page.locator('.pick-note');
  assert.equal(await p.page.getByLabel('전화번호').isVisible(), false);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await note.getByText('고른 분에게 저장된 전화번호가 없어요').waitFor();
  await heading(p, '연락처 넣기').waitFor();
  // 막히지 않게 직접 적는 칸이 함께 펼쳐진다. 안내를 읽어야 하니 키보드는 올리지 않는다
  await p.page.getByLabel('전화번호').waitFor();
  assert.notEqual(await p.page.evaluate(() => document.activeElement.id), 'add-name');

  // 이름만 누르고 '완료'를 누르지 않았거나 그냥 닫았다(크롬에 연락처 권한을 주지 않았을 때도 같다): 무엇을 누르면 되는지 남는다
  await p.page.reload();
  await heading(p, '연락처 넣기').waitFor();
  await p.page.evaluate(() => { navigator.contacts.select = async () => []; });
  assert.equal(await note.isVisible(), false);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await note.getByText("아직 들어간 분이 없어요. 넣을 분을 누른 다음 오른쪽 위의 '완료'를 눌러 주세요.").waitFor();
  await p.page.getByLabel('전화번호').waitFor();
  assert.equal(await p.page.locator('.toast').count(), 0);
  // 안내는 사라지지 않고, 다시 눌러 잘 고르면 들어간다
  await p.page.evaluate(() => { navigator.contacts.select = async () => [{ name: ['다시 고른 분'], tel: ['010-5555-0001'] }]; });
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await p.page.locator('.me-tag').waitFor();
  assert.deepEqual(await contactNames(p), ['다시 고른 분']);

  // 연락처 화면이 열리지 않는 브라우저(있다고 하지만 안 되는 곳): 직접 적는 칸이 바로 펼쳐지고 이름 칸으로 간다
  await myAdd(p);
  await p.page.evaluate(() => { navigator.contacts.select = async () => { throw new TypeError('Unable to open a contact selector'); }; });
  assert.equal(await p.page.getByLabel('전화번호').isVisible(), false);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await note.getByText('이 브라우저에서는 폰 연락처를 열지 못해요').waitFor();
  await p.page.getByLabel('전화번호').waitFor();
  assert.equal(await p.page.evaluate(() => document.activeElement.id), 'add-name');
});

// 크롬 149~158: 폰의 연락처 앱이 페이지를 덮으면 크롬이 고르기를 취소해 빈 답을 주고, 사람은 한참 뒤에 돌아온다(159에서 고쳐졌다)
const loseThePick = (p) => p.page.evaluate(() => {
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  const flip = (to) => { hidden = to; document.dispatchEvent(new Event('visibilitychange')); };
  navigator.contacts.select = async () => {
    flip(true);
    setTimeout(() => flip(false), 1200);
    return [];
  };
});
const chromeUA = (v) => `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Mobile Safari/537.36`;
const UPDATE_TEXT = '크롬을 업데이트하면 폰 연락처에서 골라 넣을 수 있어요.';
const LOST_TEXT = '이 폰의 크롬에서는 폰 연락처에서 고른 분이 넘어오지 않아요. 이름과 전화번호를 직접 적어 주세요.';

test('고른 분이 넘어오지 않는 옛 크롬: 직접 적으라고 하지 않고 크롬을 업데이트하라고 안내한다. 다음에 와도 그대로고, 직접 적는 칸은 아래에 있다', async () => {
  const p = await phone(uniq('lost'), { userAgent: chromeUA(153), contacts: [] });
  await signUp(p, '삼성폰');
  await myAdd(p);
  await loseThePick(p);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await p.page.getByText(UPDATE_TEXT).waitFor();
  // 다시 눌러도 같으니 고르기와 그 안내를 치운다. 노란 버튼은 '크롬 업데이트하기' 하나고, 플레이 스토어의 크롬 화면을 연다
  const update = p.page.getByRole('link', { name: '크롬 업데이트하기' });
  assert.equal(await update.getAttribute('href'), 'intent://details?id=com.android.chrome#Intent;scheme=market;package=com.android.vending;end');
  assert.equal(await update.getAttribute('class'), 'btn block');
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  assert.equal(await p.page.getByText("오른쪽 위 '완료'").count(), 0);
  assert.equal(await p.page.getByText(LOST_TEXT).count(), 0);
  assert.equal(await p.page.getByRole('link', { name: '크롬에서 열기' }).count(), 0);
  assert.equal(await p.page.getByRole('button', { name: '넣기', exact: true }).getAttribute('class'), 'btn soft block');
  assert.equal(await p.page.locator('.toast').count(), 0);
  assert.notEqual(await p.page.evaluate(() => document.activeElement.id), 'add-name', '안내를 읽어야 하니 키보드는 올리지 않는다');
  await p.page.waitForTimeout(1300);
  // 업데이트하지 않고 직접 적어도 된다
  await addOne(p, '김순덕', '010-1234-5678');

  // 다음에 와도 고르기를 내지 않는다(이 폰에 적어 뒀다). 이미 크롬이니 크롬에서 열라는 안내도 없다
  await p.page.reload();
  await heading(p, '연락처 넣기').waitFor();
  await p.page.getByText(UPDATE_TEXT).waitFor();
  await p.page.getByRole('link', { name: '크롬 업데이트하기' }).waitFor();
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  assert.equal(await p.page.getByRole('link', { name: '크롬에서 열기' }).count(), 0);
  await p.page.getByRole('heading', { name: '직접 적기' }).waitFor();
  assert.notEqual(await p.page.evaluate(() => document.activeElement.id), 'add-name');
  await addOne(p, '박영희', '010-2222-3333');

  // 크롬을 업데이트하면(판 번호가 바뀐다) 다시 고르기를 낸다
  await p.page.evaluate(() => localStorage.setItem('famsos.pick.lost', '1'));
  await p.page.reload();
  await heading(p, '연락처 넣기').waitFor();
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).waitFor();
  assert.equal(await p.page.getByText(UPDATE_TEXT).count(), 0);
});

test('안드로이드 17 + 크롬 149~158 은 해 보지 않아도 안다: 처음부터 크롬 업데이트를 안내한다. 그 밖에는 고르기를 낸다', async () => {
  const android = (v) => `Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { getHighEntropyValues: async () => ({ platformVersion: '${v}.0.0' }) } });`;
  const p = await phone(uniq('known'), { userAgent: chromeUA(158), contacts: [{ name: ['김순덕'], tel: ['010-1234-5678'] }] });
  await p.page.addInitScript(android(17));
  await signUp(p, '새삼성폰');
  await myAdd(p);
  await p.page.getByText(UPDATE_TEXT).waitFor();
  await p.page.getByRole('link', { name: '크롬 업데이트하기' }).waitFor();
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  await p.page.getByLabel('전화번호').waitFor();

  // 안드로이드 16 의 같은 크롬(크롬의 제 연락처 화면이 뜬다)과, 안드로이드 17 의 고쳐진 크롬은 고르기가 된다
  for (const [name, ua, os] of [['known-16', chromeUA(158), 16], ['known-159', chromeUA(159), 17]]) {
    const q = await phone(uniq(name), { userAgent: ua, contacts: [{ name: ['김순덕'], tel: ['010-1234-5678'] }] });
    await q.page.addInitScript(android(os));
    await signUp(q, name);
    await myAdd(q);
    assert.equal(await q.page.getByText(UPDATE_TEXT).count(), 0, name);
    await q.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
    await q.page.locator('.me-tag').waitFor();
    assert.deepEqual(await contactNames(q), ['김순덕'], name);
  }
});

test('새 크롬인데도 고른 분이 넘어오지 않으면: 고르기를 치우고 직접 적게 한다', async () => {
  const p = await phone(uniq('lost-new'), { userAgent: chromeUA(159), contacts: [] });
  await signUp(p, '새크롬');
  await myAdd(p);
  await loseThePick(p);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await p.page.locator('.pick-note').getByText(LOST_TEXT).waitFor();
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  assert.equal(await p.page.getByRole('link', { name: '크롬 업데이트하기' }).count(), 0);
  assert.equal(await p.page.getByRole('button', { name: '넣기', exact: true }).getAttribute('class'), 'btn block');
  await p.page.waitForTimeout(1300);
  await p.page.reload();
  await heading(p, '연락처 넣기').waitFor();
  await p.page.locator('.hint-box').getByText(LOST_TEXT).waitFor();
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  await addOne(p, '김순덕', '010-1234-5678');
});

test('적는 화면은 다른 앱에 오래 있다 돌아와도 다시 그리지 않는다(적던 이름과 번호가 남는다). 목록 화면은 다시 읽는다', async () => {
  const p = await phone(uniq('resume'), { userAgent: UA.iphoneSafari });
  await signUp(p, '돌아온사람');
  await myAdd(p);
  await addOne(p, '김순덕', '010-1234-5678');
  await p.page.getByLabel('이름', { exact: true }).fill('박영희');
  // 카톡에서 번호를 복사하느라 2분 동안 다른 앱에 있었다
  const away = () => p.page.evaluate(() => {
    const real = Date.now();
    let hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    Date.now = () => real + 120_000;
    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const calls = [];
  p.page.on('request', (r) => { if (r.url().endsWith('/api')) calls.push(JSON.parse(r.postData() || '{}').fn); });
  await away();
  await p.page.waitForTimeout(500);
  assert.equal(await p.page.getByLabel('이름', { exact: true }).inputValue(), '박영희', '적던 이름이 남아 있다');
  await p.page.locator('.added', { hasText: '김순덕' }).waitFor();

  // 목록을 보는 화면은 돌아오면 다시 읽는다
  await doneToMine(p);
  calls.length = 0;
  await away();
  await p.page.waitForFunction(() => !document.body.classList.contains('busy'));
  await p.page.waitForTimeout(300);
  assert.ok(calls.includes('person_get'), `목록을 다시 읽는다(${calls})`);
});

test('20명 한도: 남은 자리보다 많이 고르면 남은 만큼만 넣고, 다 차면 넣는 칸을 치운다', async () => {
  const many = Array.from({ length: 25 }, (_, i) => ({ name: [`연락처${i + 1}`], tel: [`010-3000-${String(i).padStart(4, '0')}`] }));
  const p = await phone(uniq('limit'), { userAgent: UA.androidChrome, contacts: many });
  await signUp(p, '한도');
  await rpcAs(p, 'contacts_add', { items: Array.from({ length: 16 }, (_, i) => ({ name: `먼저${i}`, phone: `0104000${String(i).padStart(4, '0')}` })) });

  await myAdd(p);
  await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).click();
  await toast(p, '4명을 넣었어요. 20명까지라서 21명은 못 넣었어요.').waitFor();
  await p.page.locator('.me-tag').waitFor();
  assert.equal(await p.page.locator('.contact').count(), 20);

  // 다 찬 목록: 넣기 줄 대신 안내가 있고, 넣기 화면에는 칸이 없다
  await p.page.getByText('20명이 다 찼어요. 새로 넣으려면 먼저 한 분을 빼 주세요.').waitFor();
  assert.equal(await p.page.getByRole('link', { name: '연락처 넣기' }).count(), 0);
  await p.page.goto(`${env.base}#/add`);
  await p.page.getByText('20명이 다 찼어요').waitFor();
  assert.equal(await p.page.getByLabel('전화번호').count(), 0);
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  await p.page.getByRole('button', { name: '목록으로' }).click();
  await p.page.locator('.me-tag').waitFor();
});

test('카카오톡 안 화면으로 열리면 묻지 않고 크롬(아이폰은 사파리)으로 넘어간다. 초대 링크도 그대로 가져가고, 넘어가지 못하면 여기서 쓸 수 있다', async () => {
  const site = env.base.replace(/^https?:\/\//, '');
  const token = 'A'.repeat(43);
  const open = async (who, userAgent, hash) => {
    const p = await phone(uniq(who), { userAgent, leave: true });
    await p.ctx.addInitScript(() => { window.__opened = []; window.FAMSOS_OPEN = (href) => window.__opened.push(href); });
    await p.page.goto(`${env.base}${hash}`);
    return p;
  };
  // 안드로이드 카카오톡: 크롬으로. 1.5초 뒤에도 이 화면이 보이면(크롬이 안 열렸으면) 기본 브라우저로.
  const a = await open('leave-android', UA.androidKakao, `#j=${token}`);
  await heading(a, '크롬에서 열어요').waitFor();
  await a.page.waitForFunction(() => window.__opened.length === 2);
  assert.deepEqual(await a.page.evaluate(() => window.__opened), [
    `intent://${site}#j=${token}#Intent;scheme=https;package=com.android.chrome;end`,
    `kakaotalk://web/openExternal?url=${encodeURIComponent(`${env.base}#j=${token}`)}`,
  ]);
  // 다시 그려도(돌아와서 새로 고쳐도) 저절로 또 넘어가지 않는다. 버튼으로는 넘어간다.
  await a.page.reload();
  await heading(a, '크롬에서 열어요').waitFor();
  await a.page.waitForTimeout(300);
  assert.equal(await a.page.evaluate(() => window.__opened.length), 0);
  await a.page.getByRole('button', { name: '크롬에서 열기' }).click();
  await a.page.waitForFunction(() => window.__opened.length >= 1);
  // 여기서 계속하기: 받은 링크가 그대로 살아 있다(없는 링크라 닫혔다고 나온다)
  await a.page.getByRole('button', { name: '여기서 계속하기' }).click();
  await a.page.getByRole('button', { name: '카카오로 들어가기' }).waitFor();
  assert.equal(await a.page.evaluate(() => localStorage.getItem('famsos.join')), token);

  // 아이폰 카카오톡: 사파리로
  const i = await open('leave-iphone', UA.iphoneKakao, '#/');
  await heading(i, '사파리에서 열어요').waitFor();
  await i.page.waitForFunction(() => window.__opened.length === 1);
  assert.deepEqual(await i.page.evaluate(() => window.__opened), [`kakaotalk://web/openExternal?url=${encodeURIComponent(`${env.base}#/`)}`]);

  // 폰의 브라우저에서는 그냥 열린다
  for (const [who, ua] of [['stay-chrome', UA.androidChrome], ['stay-samsung', UA.samsungInternet], ['stay-safari', UA.iphoneSafari]]) {
    const p = await open(who, ua, '#/');
    await p.page.getByRole('button', { name: '카카오로 들어가기' }).waitFor();
    assert.equal(await p.page.evaluate(() => window.__opened.length), 0, who);
  }
});

test('전화번호는 숫자만 눌러도 하이픈이 따라 들어간다. 넣을 때도, 고칠 때도', async () => {
  const p = await phone(uniq('hyphen'), { userAgent: UA.iphoneSafari });
  await signUp(p, '숫자만');
  await myAdd(p);
  const tel = p.page.getByLabel('전화번호');
  await tel.pressSequentially('0101234');
  assert.equal(await tel.inputValue(), '010-1234');
  await tel.pressSequentially('5678');
  assert.equal(await tel.inputValue(), '010-1234-5678');
  // 지울 때 하이픈에 걸리지 않는다
  for (let i = 0; i < 5; i++) await tel.press('Backspace');
  assert.equal(await tel.inputValue(), '010-123');
  await tel.fill('');
  await tel.pressSequentially('021234567');
  assert.equal(await tel.inputValue(), '02-123-4567');
  await tel.fill('');
  await tel.pressSequentially('15881234');
  assert.equal(await tel.inputValue(), '1588-1234');
  await tel.fill('');
  await p.page.getByLabel('이름', { exact: true }).fill('김순덕');
  await tel.pressSequentially('01012345678');
  await p.page.getByRole('button', { name: '넣기', exact: true }).click();
  await p.page.locator('.added', { hasText: '김순덕' }).waitFor();

  await doneToMine(p);
  const sheet = await openContact(p, '김순덕');
  const edit = sheet.getByLabel('전화번호');
  await edit.fill('');
  await edit.pressSequentially('01099998888');
  assert.equal(await edit.inputValue(), '010-9999-8888');
  await sheet.getByRole('button', { name: '저장' }).click();
  await sheet.waitFor({ state: 'detached' });
  await p.page.locator('.contact .num', { hasText: '010-9999-8888' }).waitFor();
});

test('고르기가 안 되는 안드로이드(카카오톡 안 화면, 삼성 인터넷): navigator.contacts 가 있어도 고르기 버튼을 내지 않고 크롬으로 여는 길과 직접 적는 칸을 준다', async () => {
  const fake = [{ name: ['김순덕'], tel: ['010-1234-5678'] }];
  for (const [who, userAgent] of [['kakao-android', UA.androidKakao], ['samsung', UA.samsungInternet]]) {
    const p = await phone(uniq(who), { userAgent, contacts: fake });
    await signUp(p, who === 'samsung' ? '삼성인터넷' : '카톡안드로이드');
    await myAdd(p);
    assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0, who);
    const href = await p.page.getByRole('link', { name: '크롬에서 열기' }).getAttribute('href');
    const site = env.base.replace(/^https?:\/\//, '');
    assert.ok(href.startsWith(`intent://${site}#/add#Intent;scheme=https;package=com.android.chrome;`), href);
    assert.ok(href.endsWith(';end'));
    // 직접 적는 칸이 처음부터 펼쳐져 있고, 아이폰 사파리용 안내는 없다
    await p.page.getByLabel('전화번호').waitFor();
    assert.equal(await p.page.locator('.hint-box').count(), 0);
    await addOne(p, '김순덕', '010-1234-5678');
  }
});

test('카카오톡 안 화면(아이폰): 연락처 고르기 대신 사파리에서 여는 버튼을 보여 준다. 자동 완성 안내는 그것이 되는 사파리에서만 보인다', async () => {
  const p = await phone(uniq('iphone-kakao'), { userAgent: UA.iphoneKakao });
  await signUp(p, '아이폰카톡');
  await myAdd(p);
  const ext = p.page.getByRole('link', { name: '사파리에서 열기' });
  const href = await ext.getAttribute('href');
  assert.ok(href.startsWith('kakaotalk://web/openExternal?url='));
  assert.match(decodeURIComponent(href.split('url=')[1]), /#\/add$/, '지금 보던 넣기 화면을 바깥 브라우저에서 연다');
  assert.equal(await p.page.getByRole('button', { name: '폰 연락처에서 고르기' }).count(), 0);
  // 앱 안 화면의 키보드에는 '연락처 자동 완성'이 없다: 없는 것을 누르라고 하지 않는다
  await p.page.getByLabel('전화번호').waitFor();
  assert.equal(await p.page.locator('.hint-box').count(), 0);

  const safari = await phone(uniq('iphone-safari'), { userAgent: UA.iphoneSafari });
  await signUp(safari, '아이폰사파리');
  await myAdd(safari);
  await safari.page.locator('.hint-box', { hasText: '연락처 자동 완성' }).waitFor();
  assert.equal(await safari.page.getByRole('link', { name: '사파리에서 열기' }).count(), 0);
});

test('공유 창이 있는 폰: 링크 창에서 카톡으로 보내기를 누르면 안내 글과 링크가 공유 창으로 간다', async () => {
  const p = await phone(uniq('share'));
  await p.ctx.addInitScript(() => {
    window.__shared = [];
    navigator.share = async (data) => { window.__shared.push(data); };
  });
  await signUp(p, '보내는사람');
  await p.page.goto(env.base + '#/connect');
  await p.page.getByRole('button', { name: '링크 보내기' }).click();
  const sheet = dialog(p, '링크가 준비됐어요');
  const url = await sheet.locator('.linkbox').textContent();
  await sheet.getByRole('button', { name: '카톡으로 보내기' }).click();
  await p.page.waitForFunction(() => window.__shared.length === 1);
  assert.deepEqual(await p.page.evaluate(() => window.__shared), [{ text: `[비상연락망] 보내는사람님이 보낸 링크예요. 연락이 안 될 때 서로 전화해 볼 사람들을 적어 두는 곳이에요. 눌러서 들어와 주세요.\n${url}` }]);
  await sheet.getByRole('button', { name: '링크만 복사' }).click();
  await sheet.getByRole('button', { name: '복사했어요' }).waitFor();
  assert.equal(await p.page.evaluate(() => navigator.clipboard.readText()), url);
});

test('링크를 다시 누른 사람: 기다리는 중이거나 이미 들어왔으면 곧장 가족 화면, 내가 만든 링크와 닫힌 링크는 그렇다고 알려 준다', async () => {
  const a = await phone(uniq('owner'));
  await signUp(a, '링크주인');
  const url = await sendLink(a);

  // 내가 보낸 링크를 눌러도 막지 않는다(대화방 공지의 링크는 보낸 사람에게도 들어오는 길이다)
  await a.page.goto(url);
  await heading(a, '우리 가족').waitFor();
  await toast(a, '내가 보낸 링크예요').waitFor();

  // 받은 사람이 누르고 기다리는 동안 다시 눌러도 다시 묻지 않는다
  const b = await phone(uniq('friend'));
  await signUp(b, '받은사람', { url });
  await b.page.goto('about:blank');
  await b.page.goto(url);
  await heading(b, '우리 가족').waitFor();
  await b.page.getByText('링크주인님이 받아 주면 열려요').waitFor();
  // 기다리는 사람에게 시키는 일이 없다(글을 복사해 대화방에 붙여 넣으라고 하지 않는다)
  await b.page.getByText('링크주인님이 비상연락망을 열면 받아 줘요. 더 할 일은 없어요.').waitFor();
  assert.equal(await b.page.locator('.waits button, .waits a').count(), 0);

  await answer(a, '받은사람', '받기');
  // 받아 준 뒤: 받은 사람도, 만든 사람도 그 링크를 다시 누르면 가족 화면이 열린다
  for (const who of [a, b]) {
    await who.page.goto('about:blank');
    await who.page.goto(url);
    await heading(who, '우리 가족').waitFor();
    assert.equal(await who.page.evaluate(() => localStorage.getItem('famsos.join')), null, '링크는 기기에서 지운다');
  }
  // 이미 서로 보는 사람에게 새 링크가 와도 묻지 않는다
  const again = await sendLink(a);
  await b.page.goto(again);
  await heading(b, '우리 가족').waitFor();
  assert.deepEqual(await people(b), ['링크주인']);
  await home(a);
  assert.equal(await a.page.getByText('들어오려고 해요').count(), 0);

  // 이미 쓰던 다른 사람이 열면 들어갈지 묻는다
  const d = await phone(uniq('other'));
  await signUp(d, '다른사람');
  await d.page.goto(url);
  await heading(d, '링크주인님이 보낸 링크예요').waitFor();
  await d.page.getByRole('button', { name: '들어가지 않기' }).click();
  await heading(d, '우리 가족').waitFor();
  assert.deepEqual(await people(d), []);

  // 7일이 지난 링크를 처음 보는 사람이 열면
  const old = await sendLink(a);
  env.edit((db) => {
    db.invites.find((v) => v.token_hash === tokenHash(old.split('#j=')[1])).expires_at = isoAgo(60_000);
  });
  const c = await phone(uniq('late'));
  await c.page.goto(old);
  await c.page.getByText('닫힌 링크예요').waitFor();
  // 그래도 들어올 수는 있고, 링크는 기기에서 지워진다
  await signUp(c, '늦은사람');
  assert.deepEqual(await people(c), []);
  assert.equal(await c.page.evaluate(() => localStorage.getItem('famsos.join')), null);
  // 이미 쓰던 사람이 닫힌 링크를 열면: 왜 안 되는지와 할 일을 알려 준다
  await d.page.goto(old);
  await d.page.getByText('7일이 지나 닫힌 링크예요. 들어가려면 보낸 분께 새 링크를 받아 주세요.').waitFor();
  await d.page.getByRole('button', { name: '확인' }).click();
  await heading(d, '우리 가족').waitFor();
});

test('폰의 뒤로 버튼: 창이 열려 있으면 창만 닫고, 가족 화면에서는 앱을 떠난다(히스토리를 쌓지 않는다)', async () => {
  const p = await phone(uniq('back'));
  await p.page.goto('data:text/html,<title>chat</title>'); // 카톡 대화방 자리
  await signUp(p, '뒤로');
  // 여기서부터는 주소를 직접 열지 않고 화면의 것만 누른다(히스토리가 실제와 같게)
  await p.page.getByRole('link', { name: '연락처 넣기', exact: true }).click();
  await heading(p, '연락처 넣기').waitFor();
  await addOne(p, '홍길동', '010-5555-0000', '친구');
  // '다 됐어요'와 위의 '‹' 링크는 히스토리를 쌓지 않고 되돌아간다(시작하기에서 왔으니 우리 가족으로)
  await p.page.getByRole('button', { name: '다 됐어요' }).click();
  await heading(p, '우리 가족').waitFor();
  await meRow(p).click();
  await p.page.locator('.me-tag').waitFor();
  // 내 목록 → 넣기 → '‹ 내 비상연락처': 온 곳으로 돌아간다
  await p.page.getByRole('link', { name: '연락처 넣기' }).click();
  await heading(p, '연락처 넣기').waitFor();
  await p.page.getByRole('link', { name: '내 비상연락처' }).click();
  await p.page.locator('.me-tag').waitFor();

  // 창 하나: 뒤로 → 창만 닫힌다
  await openContact(p, '홍길동');
  await p.page.goBack();
  await p.page.getByRole('dialog').waitFor({ state: 'detached' });
  await heading(p, '뒤로').waitFor();

  // 창 둘(고치기 → 빼기 확인): 뒤로 한 번에 하나씩
  await (await openContact(p, '홍길동')).getByRole('button', { name: '이 분 빼기' }).click();
  await dialog(p, '홍길동님을 뺄까요?').waitFor();
  await p.page.goBack();
  await dialog(p, '홍길동님을 뺄까요?').waitFor({ state: 'detached' });
  await dialog(p, '연락처 고치기').waitFor();
  await p.page.goBack();
  await p.page.getByRole('dialog').waitFor({ state: 'detached' });
  await heading(p, '뒤로').waitFor();
  assert.deepEqual(await contactNames(p), ['홍길동'], '뒤로는 아무것도 지우지 않는다');

  // 닫기 버튼으로 닫은 뒤에도 히스토리가 남지 않는다
  await (await openContact(p, '홍길동')).getByRole('button', { name: '닫기' }).click();
  await p.page.getByRole('dialog').waitFor({ state: 'detached' });

  await p.page.getByRole('link', { name: '우리 가족' }).click();
  await heading(p, '우리 가족').waitFor();
  await p.page.waitForTimeout(400);
  await p.page.goBack();
  await p.page.waitForURL(/^data:/); // 가족 화면에서 뒤로 → 카톡 대화방으로
});

test('느린 연결: 처음 여는 기기는 불러오는 중임을 보여 주고, 한 번 본 화면은 서버를 기다리지 않고 바로 뜬다. 두 번 눌러도 한 번만 저장한다', async () => {
  const p = await phone(uniq('slow'), { keepalive: false });
  await signUp(p, '느린사람');
  await rpcAs(p, 'contacts_add', { items: [{ name: '먼저넣음', phone: '01088880000' }] });

  // 처음 여는 기기(둔 사본이 없다): 서버를 기다리는 동안 불러오는 중임을 보여 준다
  await p.page.evaluate(() => localStorage.removeItem('famsos.cache'));
  await p.page.route('**/api', async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await p.page.goto('about:blank');
  await p.page.goto(env.base);
  await p.page.locator('.boot', { hasText: '비상연락망' }).waitFor(); // 스크립트가 그리기 전에도 보이는 화면
  await heading(p, '우리 가족').waitFor();
  await meRow(p).click();
  // 처음 보는 목록은 기다린다. 0.6초가 넘으면 글로도 알려 준다
  await p.page.waitForFunction(() => document.body.classList.contains('busy') && getComputedStyle(document.body, '::after').opacity === '1');
  await p.page.locator('.me-tag').waitFor();
  await settled(p);
  await p.page.unroute('**/api');

  // 한 번 본 화면: 서버가 아예 답하지 않아도 기기에 둔 것으로 바로 뜬다(급할 때 기다리지 않는다)
  let release;
  const gate = new Promise((r) => { release = r; });
  await p.page.route('**/api', async (route) => {
    await gate;
    await route.continue();
  });
  await p.page.goto('about:blank');
  await p.page.goto(env.base);
  await heading(p, '우리 가족').waitFor({ timeout: 3000 });
  await meRow(p).click();
  await p.page.locator('.contact', { hasText: '먼저넣음' }).waitFor({ timeout: 3000 });
  assert.equal(await p.page.evaluate(() => document.body.classList.contains('busy')), false, '기다리게 하지 않는다');

  // 넣기도 누르는 즉시 화면에 들어간다(서버에는 뒤에서 보낸다). 두 번 눌러도 한 번만 들어간다.
  await p.page.getByRole('link', { name: '연락처 넣기' }).click();
  await heading(p, '연락처 넣기').waitFor();
  await p.page.getByLabel('이름', { exact: true }).fill('두번누름');
  await p.page.getByLabel('전화번호').fill('01077770000');
  const add = p.page.getByRole('button', { name: /^넣(기|었어요)$/ });
  await add.click();
  await add.click({ force: true }).catch(() => {});
  await p.page.locator('.added', { hasText: '두번누름' }).waitFor({ timeout: 3000 });
  await doneToMine(p);
  await p.page.locator('.contact', { hasText: '두번누름' }).waitFor({ timeout: 3000 });
  assert.equal(env.read().contacts.filter((c) => c.name === '두번누름').length, 0, '서버에는 아직 닿지 않았다');
  release();
  await settled(p);
  assert.equal(env.read().contacts.filter((c) => c.name === '두번누름').length, 1);
  // 서버에서 id 를 받아 오면 방금 넣은 분도 고칠 수 있다
  await p.page.getByRole('button', { name: /^두번누름 고치기/ }).waitFor();
});

test('기기에 둔 사본: 인터넷이 끊겨도 마지막으로 본 가족의 번호가 보이고, 저장이 실패하면 되돌리고 알린다. 로그아웃하면 지운다', async () => {
  const me = await phone(uniq('copy-me'), { keepalive: false });
  await signUp(me, '사본주인');
  await rpcAs(me, 'contacts_add', { items: [{ name: '김순덕', phone: '01012345678', tag: '교회' }] });
  const mom = await phone(uniq('copy-mom'));
  const url = await sendLink(me);
  await signUp(mom, '사본엄마', { url });
  await rpcAs(mom, 'contacts_add', { items: [{ name: '최명자', phone: '01011112222', tag: '교회' }] });
  await answer(me, '사본엄마', '받기');
  await openPerson(me, '사본엄마');
  await me.page.locator('.contact', { hasText: '최명자' }).waitFor();
  await settled(me);

  const copy = () => me.page.evaluate(() => JSON.parse(localStorage.getItem('famsos.cache')));
  const kept = await copy();
  assert.equal(kept.home.me.name, '사본주인');
  assert.deepEqual(Object.keys(kept.docs).map((k) => kept.docs[k].data.name), ['사본엄마'], '본 적이 있는 목록만 둔다');

  // 인터넷이 끊겼다: 앱을 다시 열어도 가족과 번호가 보이고, 줄은 전화 링크다
  await me.page.route('**/api', (route) => route.abort());
  await me.page.goto('about:blank');
  await me.page.goto(env.base);
  await heading(me, '우리 가족').waitFor();
  await openPerson(me, '사본엄마');
  assert.equal(await me.page.locator('.contact a.contact-main').getAttribute('href'), 'tel:01011112222');
  assert.equal(await me.page.locator('.notice-page').count(), 0);

  // 저장이 실패하면: 먼저 바뀌었던 화면을 되돌리고 무엇이 안 됐는지 알린다
  await me.page.getByRole('link', { name: '우리 가족' }).click();
  await meRow(me).click();
  await heading(me, '잠시 문제가 생겼어요').waitFor(); // 내 목록은 본 적이 없어 서버를 기다린다. 닿지 않으면 그렇다고 알린다
  await me.page.unroute('**/api');
  await me.page.getByRole('button', { name: '다시 해 보기' }).click();
  await me.page.locator('.contact', { hasText: '김순덕' }).waitFor();
  await settled(me);
  await me.page.route('**/api', (route) => route.abort());
  const sheet = await openContact(me, '김순덕');
  await sheet.getByLabel('이름').fill('김순덕 권사');
  await sheet.getByRole('button', { name: '저장' }).click();
  await toast(me, '김순덕님을 고치지 못했어요').waitFor();
  await me.page.locator('.contact .row-title', { hasText: /^김순덕$/ }).waitFor();
  assert.equal(await me.page.locator('.contact .row-title', { hasText: '권사' }).count(), 0);
  assert.equal((await copy()).docs[`p:${kept.home.me.id}`].data.contacts[0].name, '김순덕', '사본도 되돌린다');
  await me.page.unroute('**/api');
  // 인터넷을 끊어서 난 오류(요청 실패, 처음 보는 목록을 못 읽음)는 이 테스트가 일부러 낸 것이다
  assert.ok(me.problems.every((x) => /ERR_FAILED|ApiError: network/.test(x)), me.problems.join('\n'));
  me.problems.length = 0;

  // 연결이 끊긴 사람의 목록은 기기에서도 지운다
  await mom.page.goto(`${env.base}#/manage`);
  await mom.page.getByRole('button', { name: /^사본주인/ }).click();
  await mom.page.getByRole('button', { name: '이 연결에서 나가기' }).click();
  await mom.page.getByRole('button', { name: '나가기', exact: true }).click();
  await toast(mom, '연결에서 나왔어요').waitFor();
  await home(me);
  assert.deepEqual(Object.keys((await copy()).docs).filter((k) => k !== `p:${kept.home.me.id}`), []);

  // 로그아웃하면 모두 지운다
  await me.page.goto(`${env.base}#/manage`);
  await me.page.getByRole('button', { name: '로그아웃' }).click();
  await me.page.getByRole('button', { name: '카카오로 들어가기' }).waitFor();
  assert.equal(await me.page.evaluate(() => localStorage.getItem('famsos.cache')), null);
});

test('화면을 옮길 때 첫 화면 정보를 다시 묻지 않는다: 넣기는 0번, 한 사람은 1번, 돌아오면 먼저 보여 주고 뒤에서 읽는다. 링크로 열면 둘을 함께 묻는다', async () => {
  // 다시 묻는 간격을 실제(15초)로 둔다. 테스트용 짧은 간격이면 그 호출이 수에 섞인다.
  const real = async (login) => {
    const p = await phone(login, { keepalive: false });
    await p.ctx.addInitScript(() => { window.FAMSOS_POLL_MS = 15000; });
    return p;
  };
  const a = await real(uniq('calls-a'));
  await signUp(a, '보낸사람');
  await rpcAs(a, 'contacts_add', { items: [{ name: '홍길동', phone: '01055550001' }] });
  const url = await sendLink(a);
  const b = await real(uniq('calls-b'));
  await signUp(b, '누른사람', { url });
  await answer(a, '누른사람', '받기');

  // 서버로 가는 요청을 문 앞에 세워 둘 수 있게 한다(서버가 느릴 때 화면이 무엇을 기다리는지 보려고)
  const watchCalls = async (p) => {
    const calls = [];
    let open = true;
    let waiting = [];
    await p.page.route('**/api', async (route) => {
      calls.push(JSON.parse(route.request().postData()).fn);
      if (!open) await new Promise((r) => waiting.push(r));
      await route.continue();
    });
    return {
      calls,
      take: () => calls.splice(0),
      hold: () => { open = false; },
      release: () => { open = true; for (const r of waiting) r(); waiting = []; },
      /** 요청이 n개 나갈 때까지(답은 아직 안 왔어도) */
      until: async (n) => {
        const end = Date.now() + 10_000;
        while (calls.length < n) {
          if (Date.now() > end) throw new Error(`서버 요청 ${n}개를 기다렸지만 ${calls.length}개만 나갔다: ${calls}`);
          await new Promise((r) => setTimeout(r, 20));
        }
      },
      settle: () => settled(p),
    };
  };

  const A = await watchCalls(a);
  // 앱을 다시 열기: 서버가 멈춰 있어도 기기에 둔 것으로 바로 그리고, 뒤에서 한 번 읽는다
  A.hold();
  await a.page.goto('about:blank');
  await a.page.goto(`${env.base}#/`);
  await heading(a, '우리 가족').waitFor();
  await a.page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '누른사람' }).waitFor();
  await A.until(1);
  A.release();
  await A.settle();
  assert.deepEqual(A.take(), ['home'], '우리 가족을 열 때 뒤에서 한 번');

  // 한 사람의 목록: 처음 보는 목록은 읽어서 그린다(첫 화면 정보는 들고 있는 것을 쓴다)
  await meRow(a).click();
  await a.page.locator('.me-tag').waitFor();
  await A.settle();
  assert.deepEqual(A.take(), ['person_get']);

  // 넣기: 서버에 묻지 않는다. 서버가 멈춰 있어도 바로 열린다.
  A.hold();
  await a.page.getByRole('link', { name: '연락처 넣기' }).click();
  await heading(a, '연락처 넣기').waitFor();
  assert.deepEqual(A.take(), []);
  // 본 적이 있는 목록: 서버가 멈춰 있어도 바로 뜨고, 뒤에서 한 번 읽는다
  await a.page.getByRole('link', { name: '내 비상연락처' }).click();
  await a.page.locator('.contact', { hasText: '홍길동' }).waitFor();
  await A.until(1);
  A.release();
  await A.settle();
  assert.deepEqual(A.take(), ['person_get']);

  // 우리 가족으로 돌아오기: 서버 답을 기다리지 않고 들고 있던 것으로 먼저 보여 준 다음, 뒤에서 한 번 읽는다
  A.hold();
  await a.page.getByRole('link', { name: '우리 가족' }).click();
  await heading(a, '우리 가족').waitFor();
  await a.page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '누른사람' }).waitFor();
  await A.until(1);
  A.release();
  await A.settle();
  assert.deepEqual(A.take(), ['home']);

  // 가족 연결하기와 급할 때 바로 찾게도 묻지 않고 열린다
  A.hold();
  await a.page.getByRole('link', { name: /^가족 연결하기/ }).first().click();
  await heading(a, '가족 연결하기').waitFor();
  await a.page.getByRole('link', { name: '우리 가족' }).click();
  await heading(a, '우리 가족').waitFor();
  await a.page.getByRole('link', { name: /급할 때 바로 찾게/ }).click();
  await heading(a, '급할 때 바로 찾게').waitFor();
  A.release();
  await A.settle();
  assert.ok(A.take().every((fn) => fn === 'home'), '뒤에서 새로 읽는 것 말고는 묻지 않는다');

  // 바꾸는 것도 기다리지 않는다: 화면이 먼저 바뀌고, 서버에는 뒤에서 보낸 다음 새로 읽는다
  A.hold();
  await a.page.getByRole('button', { name: '다 했어요' }).click();
  await heading(a, '우리 가족').waitFor();
  assert.equal(await a.page.getByRole('region', { name: /시작하기|남은 준비/ }).count(), 0, '서버 답을 기다리지 않고 준비 카드가 사라진다');
  A.release();
  await A.settle();
  assert.deepEqual(A.take(), ['me_update', 'home']);
  assert.equal(await a.page.getByRole('region', { name: /시작하기|남은 준비/ }).count(), 0, '세 가지를 다 했다');

  // 대화방의 링크를 다시 누른 가족: 첫 화면 정보와 링크 정보를 함께 묻는다(하나를 기다렸다가 다음을 묻지 않는다)
  const B = await watchCalls(b);
  await b.page.goto('about:blank');
  B.hold();
  await b.page.goto(url);
  await B.until(2);
  assert.deepEqual(B.take().sort(), ['home', 'invite_peek']);
  B.release();
  await heading(b, '우리 가족').waitFor();
  await b.page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '보낸사람' }).waitFor();
});

test('움직임 줄이기를 켠 기기에서도 같은 흐름이 된다(화면 전환 없이)', async () => {
  const p = await phone(uniq('calm'));
  await p.page.emulateMedia({ reducedMotion: 'reduce' });
  await signUp(p, '차분한사람');
  await myAdd(p);
  await addOne(p, '조용히', '010-4444-0000');
  await doneToMine(p);
  await openContact(p, '조용히');
  await p.page.keyboard.press('Escape');
  await p.page.getByRole('dialog').waitFor({ state: 'detached' });
  await p.page.getByRole('link', { name: '우리 가족' }).click();
  await heading(p, '우리 가족').waitFor();
});

test('로그인 전에 열었던 화면으로 로그인 뒤 돌아가고, 로그인이 끝나면 다시 들어와 보던 화면으로 간다', async () => {
  const p = await phone(uniq('return'));
  await signUp(p, '돌아가기');
  // 로그인이 풀린 상태로 '가족 연결하기' 화면 주소를 연다
  await p.page.evaluate(() => localStorage.removeItem('famsos.session'));
  await p.page.goto('about:blank');
  await p.page.goto(env.base + '#/connect');
  await p.page.getByRole('button', { name: '카카오로 들어가기' }).click();
  await heading(p, '가족 연결하기').waitFor();
  // 카카오에서 돌아온 주소(?code=…&state=…)는 지운다
  assert.equal(new URL(p.page.url()).search, '');
  // 다른 기기에서 로그인한 것은 그대로다: 이 기기에서 로그인이 두 번 생겼다
  const uid = env.person('돌아가기').user_id;
  assert.equal(env.read().sessions.filter((x) => x.user_id === uid).length, 2);

  // 1년 동안 쓰지 않아 로그인이 끝났다: 서버가 거절하면 첫 화면으로, 다시 들어오면 보던 화면으로
  env.edit((db) => {
    for (const x of db.sessions) if (x.user_id === uid) x.expires_at = isoAgo(1000);
  });
  await p.page.goto('about:blank');
  await p.page.goto(env.base + '#/manage');
  await p.page.getByRole('button', { name: '카카오로 들어가기' }).click();
  await heading(p, '설정').waitFor();
  // 끝난 로그인은 다음 로그인 때 치운다
  assert.equal(env.read().sessions.filter((x) => x.user_id === uid).length, 1);

  // 카카오 로그인 화면에서 취소하면 그렇다고 알려 준다
  await p.page.evaluate(() => localStorage.removeItem('famsos.session'));
  await p.ctx.clearCookies();
  await p.page.goto('about:blank');
  await p.page.goto(env.base);
  await p.page.getByRole('button', { name: '카카오로 들어가기' }).click();
  await p.page.getByRole('link', { name: /^취소/ }).click();
  await toast(p, '카카오 로그인을 마치지 않았어요').waitFor();
  await p.page.getByRole('button', { name: '카카오로 들어가기' }).waitFor();
});

test('다른 페이지의 틀(iframe) 안에서는 앱을 열지 않고 새 창으로 열게 한다', async () => {
  const p = await phone(uniq('frame'));
  await p.page.setContent(`<iframe title="틀" src="${env.base}" width="390" height="600"></iframe>`); // 다른 페이지가 틀에 넣었다
  const frame = p.page.frameLocator('iframe');
  await frame.getByRole('heading', { name: '새 창에서 열어 주세요' }).waitFor();
  assert.equal(await frame.getByRole('button', { name: '카카오로 들어가기' }).count(), 0);
});

test('이름 칸을 비우면 시작하지 않고, 같은 번호와 잘못된 번호를 막는다', async () => {
  const p = await phone(uniq('validate'));
  await enter(p);
  await p.page.getByLabel('이름', { exact: true }).fill('   ');
  await p.page.getByRole('button', { name: '시작하기' }).click();
  await p.page.getByRole('alert').filter({ hasText: '이름을 넣어 주세요.' }).waitFor();
  await p.page.getByLabel('이름', { exact: true }).fill('검사하는사람');
  await p.page.getByLabel('전화번호', { exact: true }).fill('01000009999');
  await p.page.getByRole('button', { name: '시작하기' }).click();
  await heading(p, '우리 가족').waitFor();

  await myAdd(p);
  await addOne(p, '홍길동', '010-5555-0000');
  // 같은 번호를 또 넣으면 알려 준다
  await p.page.getByLabel('이름', { exact: true }).fill('홍길동2');
  await p.page.getByLabel('전화번호').fill('01055550000');
  await p.page.getByRole('button', { name: '넣기', exact: true }).click();
  await p.page.getByRole('alert').filter({ hasText: '이미 넣은 번호예요.' }).waitFor();

  await doneToMine(p);
  const edit = await openContact(p, '홍길동');
  await edit.getByLabel('전화번호').fill('010');
  await edit.getByRole('button', { name: '저장' }).click();
  await edit.getByRole('alert').filter({ hasText: '전화번호를 확인해 주세요.' }).waitFor();
  await edit.getByRole('button', { name: '닫기' }).click();
});

// ── 디자인 점검(접근성)에서 고친 것 ──────────────────────────────────────────────────

/** 같은 사람의 폰을 하나 더 연다. font: 폰 글자 크기(기본 16px. 크롬이 text-scale 로 하는 일을 기본 글자 크기로 흉내 낸다) */
async function sameUser(p, { font = 16, width = 390, colorScheme = 'dark' } = {}) {
  const ctx = await env.browser.newContext({
    viewport: { width, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', colorScheme, deviceScaleFactor: 1,
    permissions: ['clipboard-read', 'clipboard-write'], storageState: await p.ctx.storageState(),
  });
  ctx.setDefaultTimeout(15000);
  await ctx.addInitScript(() => { window.FAMSOS_POLL_MS = 15000; });
  const page = await ctx.newPage();
  if (font !== 16) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Page.setFontSizes', { fontSizes: { standard: font, fixed: Math.round((font * 13) / 16) } });
  }
  const q = { env, login: `${p.login}+${font}/${width}/${colorScheme}`, ctx, page, problems: [] };
  page.on('pageerror', (e) => q.problems.push(`pageerror: ${e.message}`));
  opened.push(q);
  return q;
}

/** 지금 화면에서: 가로 넘침, 줄이 바뀐 번호, 가운데서 끊긴 이름(띄어쓰기 없는 이름), 44px 보다 작은 누름 영역 */
const layoutProblems = (p) => p.page.evaluate(() => {
  const lines = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    return new Set([...r.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top))).size;
  };
  const out = [];
  if (document.scrollingElement.scrollWidth > innerWidth) out.push(`가로 넘침 ${document.scrollingElement.scrollWidth - innerWidth}px`);
  for (const el of document.querySelectorAll('main .num, main .error .nowrap')) {
    if (el.checkVisibility() && lines(el) > 1) out.push(`번호가 끊김: ${el.textContent}`);
    if (el.checkVisibility() && el.getBoundingClientRect().right > innerWidth) out.push(`번호가 넘침: ${el.textContent}`);
  }
  for (const el of document.querySelectorAll('main .row-title, main h1')) {
    if (el.checkVisibility() && !/\s/.test(el.textContent.trim()) && lines(el) > 1) out.push(`이름이 끊김: ${el.textContent}`);
  }
  for (const el of document.querySelectorAll('main a[href], main button, main input:not([type=hidden]), main select')) {
    const box = el.matches('.chip input') ? el.closest('.chip') : el;
    const b = box.getBoundingClientRect();
    if (b.width && (b.width < 43.9 || b.height < 43.9) && getComputedStyle(el).display !== 'inline') out.push(`작은 누름 영역 ${el.className} ${Math.round(b.width)}×${Math.round(b.height)}`);
  }
  return out;
});

test('폰 글자를 키우면(150%, 200%) 화면 글자가 그만큼 커지고, 이름과 번호가 가운데서 끊기거나 옆으로 넘치지 않는다. 화면을 150% 확대해도(260px) 같다', async () => {
  const me = await phone(uniq('big-me'));
  await signUp(me, '황예환');
  await rpcAs(me, 'contacts_add', { items: [
    { name: '김순덕', phone: '01012345678', tag: '교회' },
    { name: '박지훈 과장', phone: '01023456789', tag: '운동·취미' },
    { name: '남궁민수', phone: '0212345678' },
  ] });
  const url = await sendLink(me);
  const mom = await phone(uniq('big-mom'));
  await signUp(mom, '김영숙', { url });
  await answer(me, '김영숙', '받기');
  const meId = env.person('황예환').id;

  for (const [what, opts, rem] of [['글자 150%', { font: 24 }, '24px'], ['글자 200%', { font: 32 }, '32px'], ['화면 150% 확대', { width: 260 }, '16px']]) {
    const p = await sameUser(mom, opts);
    for (const path of ['#/', `#/p/${meId}`, '#/add', '#/connect', '#/prepare', '#/manage']) {
      await p.page.goto('about:blank');
      await p.page.goto(env.base + path);
      await p.page.locator('main h1').first().waitFor();
      assert.equal(await p.page.evaluate(() => getComputedStyle(document.documentElement).fontSize), rem, `${what}: 1rem`);
      assert.deepEqual(await layoutProblems(p), [], `${what} ${path}`);
    }
    // 글자를 키우면 본문도 그만큼(18px 의 1.5배·2배)
    if (opts.font) assert.equal(await p.page.evaluate(() => getComputedStyle(document.body).fontSize), `${(17 * opts.font) / 16}px`);
    // 번호가 틀렸다는 문구 속 예시 번호도 끊기지 않는다
    await p.page.goto(env.base + '#/add');
    await heading(p, '연락처 넣기').waitFor();
    await p.page.getByLabel('이름', { exact: true }).fill('틀림');
    await p.page.getByLabel('전화번호').fill('12');
    await p.page.getByRole('button', { name: '넣기', exact: true }).click();
    await p.page.getByRole('alert').filter({ hasText: '전화번호를 확인해 주세요' }).waitFor();
    assert.deepEqual(await layoutProblems(p), [], `${what} 오류 문구`);
    await p.ctx.close();
  }
});

test('우리 가족 화면: 가족의 이름과 내 이름은 같은 크기다. 가족마다 이름 칸의 색이 다르고, 그 사람의 화면과 설정에서도 같은 색이다', async () => {
  const me = await phone(uniq('tone-me'));
  await signUp(me, '색주인');
  await rpcAs(me, 'contacts_add', { items: [{ name: '김순덕', phone: '01012345678' }] });
  const kin = [];
  for (const name of ['색엄마', '색아빠', '색동생']) {
    const k = await phone(uniq('tone-kin'));
    await signUp(k, name, { url: await sendLink(me) });
    await answer(me, name, '받기');
    kin.push(k);
  }
  await home(me);
  const rows = await me.page.evaluate(() => [...document.querySelectorAll('a.row.person')].map((a) => {
    const title = a.querySelector('.row-title');
    const face = a.querySelector('.avatar');
    return {
      name: title.textContent, size: getComputedStyle(title).fontSize, weight: getComputedStyle(title).fontWeight,
      height: Math.round(a.getBoundingClientRect().height), face: Math.round(face.getBoundingClientRect().width),
      tone: [...face.classList].find((c) => /^t\d$/.test(c)) || (face.classList.contains('me') ? 'me' : ''), bg: getComputedStyle(face).backgroundColor,
    };
  }));
  assert.deepEqual(rows.map((r) => r.name), ['색엄마', '색아빠', '색동생', '색주인']);
  // 같은 크기: 글자, 굵기, 줄 높이, 이름 칸
  for (const k of ['size', 'weight', 'height', 'face']) assert.equal(new Set(rows.map((r) => r[k])).size, 1, `${k}: ${rows.map((r) => r[k])}`);
  assert.equal(rows[0].size, '17px');
  // 가족마다 다른 색, 나는 색 없이 먹색
  assert.deepEqual(rows.map((r) => r.tone), ['t1', 't2', 't3', 'me']);
  assert.equal(new Set(rows.map((r) => r.bg)).size, 4);

  // 그 사람의 화면에서도 같은 색
  await me.page.locator('a.row.person', { hasText: '색아빠' }).click();
  await heading(me, '색아빠').waitFor();
  assert.equal(await me.page.evaluate(() => getComputedStyle(document.querySelector('.person-top .avatar')).backgroundColor), rows[1].bg);
  // 설정의 연결에서도
  await me.page.goto(`${env.base}#/manage`);
  await heading(me, '설정').waitFor();
  const inManage = await me.page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.row .avatar:not(.me)')].map((f) => [f.closest('.row').querySelector('.row-title').textContent, getComputedStyle(f).backgroundColor])));
  assert.deepEqual(inManage, Object.fromEntries(rows.slice(0, 3).map((r) => [r.name, r.bg])));
});

test('입력 칸과 고르지 않은 소속 칩의 둘레는 바탕과 3:1 이상이고, 면으로 그린 버튼(보조 버튼, 설정)은 글자가 그 면과 4.5:1 이상이다: 어두운 화면과 밝은 화면', async () => {
  const me = await phone(uniq('edge'), { userAgent: UA.iphoneSafari });
  await signUp(me, '둘레');
  for (const colorScheme of ['dark', 'light']) {
    const p = await sameUser(me, { colorScheme });
    for (const path of ['#/add', '#/']) {
      await p.page.goto('about:blank');
      await p.page.goto(env.base + path);
      await p.page.locator('main h1').first().waitFor();
      const low = await p.page.evaluate(() => {
        const parse = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s || ''); if (!m) return null; const q = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [q[0], q[1], q[2], q.length > 3 ? q[3] : 1]; };
        const over = (t, b) => { const a = t[3] + b[3] * (1 - t[3]); return [0, 1, 2].map((i) => (t[i] * t[3] + b[i] * b[3] * (1 - t[3])) / a).concat(a); };
        const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
        const bgOf = (el) => { const chain = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.push(n); let c = [255, 255, 255, 1]; for (const n of chain.reverse()) { const b = parse(getComputedStyle(n).backgroundColor); if (b && b[3] > 0) c = over(b, c); } return c; };
        const found = [];
        // 어디에 적고 무엇을 고르는지는 둘레로 안다
        for (const el of document.querySelectorAll('main .input, main .chip input:not(:checked) + span')) {
          if (!el.checkVisibility()) continue;
          const around = bgOf(el.parentElement);
          const edge = parse(/inset/.test(getComputedStyle(el).boxShadow) ? getComputedStyle(el).boxShadow : '');
          const r = edge ? ratio(over(edge, around), around) : 0;
          if (r < 3) found.push(`${el.className || el.tagName} 둘레 ${r.toFixed(2)}`);
        }
        // 버튼은 테두리 없이 면으로 그린다: 무엇인지는 글자로 안다
        for (const el of document.querySelectorAll('main .btn.soft, main .chip-btn')) {
          if (!el.checkVisibility()) continue;
          const r = ratio(parse(getComputedStyle(el).color), bgOf(el));
          if (r < 4.5) found.push(`${el.className} 글자 ${r.toFixed(2)}`);
        }
        return { found, n: document.querySelectorAll('main .input, main .chip span, main .btn.soft, main .chip-btn').length };
      });
      assert.ok(low.n > 0, `${colorScheme} ${path}: 잴 부품이 있어야 한다`);
      assert.deepEqual(low.found, [], `${colorScheme} ${path}`);
    }
    await p.ctx.close();
  }
});

test('화면이 바뀌면 초점이 그 화면의 제목으로 가고 탭 제목이 바뀐다(화면 읽기 프로그램이 새 화면을 읽는다)', async () => {
  const me = await phone(uniq('focus-me'));
  await signUp(me, '황예환');
  const url = await sendLink(me);
  const mom = await phone(uniq('focus-mom'));
  await signUp(mom, '김영숙', { url });
  await answer(me, '김영숙', '받기');
  const { page } = me;
  await home(me);
  assert.equal(await page.title(), '우리 가족 - 비상연락망');
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'H1', '처음 열 때는 옮기지 않는다');
  // 키보드로 가족 줄을 연다
  let found = false;
  for (let i = 0; i < 12 && !found; i += 1) {
    await page.keyboard.press('Tab');
    found = await page.evaluate(() => document.activeElement?.matches?.('[aria-label="연결된 가족"] a.row'));
  }
  assert.ok(found);
  await page.keyboard.press('Enter');
  await page.locator('main h1', { hasText: '김영숙' }).waitFor();
  assert.deepEqual(await page.evaluate(() => [document.activeElement.tagName, document.activeElement.textContent]), ['H1', '김영숙']);
  assert.equal(await page.title(), '김영숙 - 비상연락망');
  // 제목에는 초점 테두리를 그리지 않는다(누르는 것이 아니다)
  assert.equal(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
  // 돌아오면 우리 가족의 제목으로
  await page.keyboard.press('Shift+Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), '우리 가족', '제목 바로 앞이 ‹ 우리 가족');
  await page.keyboard.press('Enter');
  await page.locator('main h1', { hasText: '우리 가족' }).waitFor();
  assert.deepEqual(await page.evaluate(() => [document.activeElement.tagName, document.title]), ['H1', '우리 가족 - 비상연락망']);
});

test('알림은 아래쪽에 떠서 위의 ‹ 뒤로와 제목을 가리지 않는다. 창이 열려 있으면 위쪽에 뜬다', async () => {
  const me = await phone(uniq('toast-me'), { userAgent: UA.androidChrome });
  await signUp(me, '황예환');
  const url = await sendLink(me);
  const dad = await phone(uniq('toast-dad'));
  await signUp(dad, '황철수', { url });
  await answer(me, '황철수', '받기');
  const { page } = me;
  const box = (loc) => loc.first().boundingBox();
  const vh = 844;
  // 알림이 올라오는 움직임이 끝난 뒤의 자리
  const settled = async (loc) => {
    await loc.waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].every((t) => t.getAnimations().every((a) => a.playState === 'finished')));
    return box(loc);
  };

  // 창이 없을 때: 아래쪽. ‹ 우리 가족과 제목을 가리지 않는다.
  await page.goto(`${env.base}#/p/${env.person('황철수').id}`);
  await page.getByRole('button', { name: '황철수님에게 넣어 달라고 부탁하기' }).click();
  const t1 = await settled(toast(me, '글을 복사했어요'));
  assert.ok(t1.y > vh / 2, `아래쪽에 뜬다(${Math.round(t1.y)})`);
  assert.ok(t1.y + t1.height <= vh - 20 + 1);
  for (const what of [page.getByRole('link', { name: '우리 가족' }), page.locator('main h1')]) {
    const b = await box(what);
    assert.ok(b.y + b.height < t1.y, '‹ 우리 가족과 제목보다 아래');
  }
  await toast(me, '글을 복사했어요').waitFor({ state: 'detached' });

  // 창이 열려 있을 때: 위쪽(창을 가리지 않는다)
  await page.goto(env.base + '#/connect');
  await page.getByRole('button', { name: '링크 보내기' }).click();
  const sheet = dialog(me, '링크가 준비됐어요');
  await sheet.waitFor();
  // 앱이 쓰는 것과 같은 알림 모듈(같은 주소라 같은 것)으로 알림을 띄운다
  await page.evaluate(async () => (await import('./js/ui.js')).toast('창 위 알림'));
  const t2 = await settled(toast(me, '창 위 알림'));
  const s = await box(sheet);
  assert.ok(t2.y + t2.height <= s.y, '창 위에 뜬다');
  await sheet.getByRole('button', { name: '닫기' }).click();
  await sheet.waitFor({ state: 'detached' });
});

test('전화번호 칸이 생기기 전에 들어온 사람: 우리 가족 화면에서 한 번 적으면 카드가 사라지고, 설정에서 바꾼다', async () => {
  const p = await phone(uniq('nophone'));
  await signUp(p, '번호없던사람');
  env.edit((db) => {
    db.people.find((x) => x.name === '번호없던사람').phone = null;
  });
  await home(p);
  const card = p.page.getByRole('region', { name: '전화번호 적기' });
  await card.getByText('전화번호를 적어 주세요').waitFor();
  await card.getByRole('button', { name: '전화번호 적기' }).click();
  const sheet = dialog(p, '전화번호 적기');
  await sheet.getByRole('button', { name: '저장' }).click();
  await sheet.locator('.field .error', { hasText: '전화번호를 확인해 주세요' }).waitFor();
  await sheet.getByLabel('전화번호', { exact: true }).pressSequentially('01000007777');
  assert.equal(await sheet.getByLabel('전화번호', { exact: true }).inputValue(), '010-0000-7777');
  await sheet.getByRole('button', { name: '저장' }).click();
  await toast(p, '전화번호를 적었어요').waitFor();
  await card.waitFor({ state: 'detached' });
  assert.equal(env.person('번호없던사람').phone, '01000007777');

  await p.page.getByRole('link', { name: '설정' }).click();
  await heading(p, '설정').waitFor();
  // 설정: 이름 아래에 번호가 보이고, 한 창에서 이름과 번호를 함께 고친다
  const mine = p.page.getByRole('button', { name: /번호없던사람/ });
  assert.match(await mine.textContent(), /010-0000-7777/);
  await mine.click();
  const change = dialog(p, '내 정보 바꾸기');
  assert.equal(await change.getByLabel('이름', { exact: true }).inputValue(), '번호없던사람');
  assert.equal(await change.getByLabel('전화번호', { exact: true }).inputValue(), '010-0000-7777');
  await change.getByLabel('전화번호', { exact: true }).fill('123');
  await change.getByRole('button', { name: '저장' }).click();
  await change.locator('.field .error', { hasText: '전화번호를 확인해 주세요' }).waitFor();
  await change.getByLabel('이름', { exact: true }).fill('번호생긴사람');
  await change.getByLabel('전화번호', { exact: true }).fill('01000008888');
  await change.getByRole('button', { name: '저장' }).click();
  await p.page.getByRole('button', { name: /번호생긴사람/ }).getByText('010-0000-8888').waitFor();
  assert.equal(env.person('번호생긴사람').phone, '01000008888');
});

test('키보드가 올라와 보이는 영역이 줄면(아이폰 사파리, 삼성 인터넷) 아래에 붙은 창이 키보드 위로 올라온다', async () => {
  const p = await phone(uniq('keyboard'));
  await signUp(p, '키보드');
  await p.page.getByRole('link', { name: '설정' }).click();
  await heading(p, '설정').waitFor();
  await p.page.getByRole('button', { name: /키보드/ }).click();
  const sheet = dialog(p, '내 정보 바꾸기');
  await sheet.getByLabel('이름', { exact: true }).waitFor();
  const bottom = () => sheet.evaluate((el) => Math.round(window.innerHeight - el.getBoundingClientRect().bottom));
  await p.page.waitForFunction(() => !document.querySelector('.sheet').getAnimations().length);
  assert.equal(await bottom(), 0);
  // 키보드 300px: 화면 높이는 그대로이고 보이는 영역만 줄어든다
  await p.page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => window.innerHeight - 300 });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  assert.equal(await bottom(), 300);
  const box = await sheet.getByLabel('이름', { exact: true }).evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
  assert.ok(box < 844 - 300, `입력 칸이 키보드 위에 있다(${box})`);
  // 키보드가 내려가면 제자리로
  await p.page.evaluate(() => {
    delete visualViewport.height;
    visualViewport.dispatchEvent(new Event('resize'));
  });
  assert.equal(await bottom(), 0);
});

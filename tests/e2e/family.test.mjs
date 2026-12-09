// 가족 예시를 브라우저로 끝까지(기획서 v3):
//   나, 엄마와 아빠(서로 보면 안 된다), 엄마가 내 링크를 넘긴 외삼촌, 아내와 처가 단톡방.
// 링크는 한 가지다. 누른 사람은 링크를 만든 사람이 받아 줘야 들어온다.
// 한 파일 안의 테스트는 차례로 돌며 앞의 상태를 이어 쓴다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  setup, device, signUp, enter, home, heading, dialog, toast, sendLink, answer, people, peopleSub, shownPeople,
  openPerson, openMine, openContact, contactRow, meRow, contactNames, logLines, addOne, horizontalOverflow, UA, tokenHash, isoAgo, kstDay, DAY,
} from './helpers.mjs';

let env;
const P = {}; // 사람들
let momUrl; // 엄마에게 보낸 링크(엄마가 외삼촌에게 넘기고, 나중에 다시 눌러 본다)
let dadUrl;
let groupUrl; // 아내가 처가 단톡방에 올린 링크

before(async () => {
  env = await setup();
});
after(async () => {
  try {
    for (const p of Object.values(P)) assert.deepEqual(p.problems, [], `${p.name} 화면에 오류가 없어야 한다`);
  } finally {
    await env?.close(); // 실패해도 서버와 브라우저는 닫는다(안 닫으면 테스트가 끝나지 않는다)
  }
});

// 준비 카드: 가족이 없을 때는 '시작하기'(다음 할 일 하나에만 버튼), 있을 때는 가족 목록 아래의 '남은 준비'(줄만)
const checklist = (p) => p.page.getByRole('region', { name: /^(시작하기|남은 준비)$/ });
const count = async (p) => (await checklist(p).locator('.count').textContent()).trim();
/** 준비 카드에 줄로 남은 일 */
const todoRows = (p) => checklist(p).locator('.row.step .row-title').allTextContents();
/** 다음 할 일(노란 버튼) */
const nextAction = (p) => checklist(p).locator('a.btn').allTextContents();
const top = async (loc) => (await loc.first().boundingBox()).y;
const tokenOf = (url) => url.split('#j=')[1];
const expire = (url) => env.edit((db) => {
  db.invites.find((v) => v.token_hash === tokenHash(tokenOf(url))).expires_at = isoAgo(60_000);
});

test('처음 들어와 이름을 정하면 다음 할 일 하나에만 버튼이 있고, 내 비상연락처를 직접 적어 넣는다(붙여 넣기, 직접 쓴 소속 포함)', async () => {
  P.me = await device(env, 'kakao-yehwan', { userAgent: UA.iphoneSafari });
  const { page } = P.me;
  await page.goto(env.base);
  await page.getByRole('heading', { name: '비상연락망' }).waitFor();
  // 밝기는 폰 설정을 따른다(이 폰은 어두운 화면). 탭 제목은 화면 이름
  assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(17, 18, 20)');
  assert.equal(await page.title(), '비상연락망');
  await enter(P.me);
  // 카카오 닉네임이 이름 칸에 미리 채워진다
  assert.equal(await page.getByLabel('이름', { exact: true }).inputValue(), 'kakao-yehwan');
  await page.getByLabel('이름', { exact: true }).fill('황예환');
  // 번호는 숫자만 눌러도 하이픈이 따라 들어간다. 틀린 번호는 그 칸 아래에서 알린다
  await page.getByLabel('전화번호', { exact: true }).fill('0100000');
  await page.getByRole('button', { name: '시작하기' }).click();
  await page.locator('.field .error', { hasText: '전화번호를 확인해 주세요' }).waitFor();
  await page.getByLabel('전화번호', { exact: true }).fill('');
  await page.getByLabel('전화번호', { exact: true }).pressSequentially('01000000001');
  assert.equal(await page.getByLabel('전화번호', { exact: true }).inputValue(), '010-0000-0001');
  await page.getByRole('button', { name: '시작하기' }).click();
  await heading(P.me, '우리 가족').waitFor();

  // 시작하기: 남은 세 가지 가운데 다음 할 일 하나에만 버튼이 있다. 같은 일을 두 번 보여 주지 않는다(비어 있는 '나'와 '가족'은 없다).
  assert.equal(await count(P.me), '0 / 3');
  assert.deepEqual(await nextAction(P.me), ['연락처 넣기']);
  assert.deepEqual(await todoRows(P.me), ['가족 연결하기', '급할 때 바로 찾게 해 두기']);
  assert.equal(await meRow(P.me).count(), 0);
  assert.equal(await page.locator('[aria-label="연결된 가족"]').count(), 0);
  assert.equal(await page.getByText('아직 연결된 가족이 없어요').count(), 0);

  await checklist(P.me).getByRole('link', { name: '연락처 넣기', exact: true }).click();
  await heading(P.me, '연락처 넣기').waitFor();
  await page.locator('.hint-box', { hasText: '연락처 자동 완성' }).waitFor(); // 아이폰 안내
  await addOne(P.me, '김순덕', '010 1234 5678', '교회');

  // 카톡으로 받은 "이름 번호" 글을 이름 칸에 붙여 넣으면 둘로 나뉜다
  await page.getByLabel('이름', { exact: true }).focus();
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.setData('text/plain', '박영희\n휴대전화 02-123-4567');
    document.getElementById('add-name').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  assert.equal(await page.getByLabel('이름', { exact: true }).inputValue(), '박영희');
  assert.equal(await page.getByLabel('전화번호').inputValue(), '02-123-4567');
  await page.getByRole('radio', { name: '직접 쓰기' }).check();
  await page.getByLabel('소속 직접 쓰기').fill('아파트 반장');
  await page.getByRole('button', { name: '넣기', exact: true }).click();
  await page.getByRole('button', { name: '넣었어요' }).waitFor(); // 누른 버튼이 잠깐 바뀐다
  await page.locator('.added', { hasText: '김순덕, 박영희' }).waitFor();

  // 잘못된 번호는 넣지 않는다
  await page.getByRole('button', { name: '넣기', exact: true }).waitFor();
  await page.getByLabel('이름', { exact: true }).fill('번호틀림');
  await page.getByLabel('전화번호').fill('12345');
  await page.getByRole('button', { name: '넣기', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '전화번호를 확인해 주세요' }).waitFor();
  // 오류는 그 칸 바로 아래(소속 칩보다 위)에 나오고, 칸과 이어져 있다(화면 읽기 프로그램이 칸에서 오류를 읽는다)
  const phoneInput = page.getByLabel('전화번호');
  assert.equal(await phoneInput.getAttribute('aria-invalid'), 'true');
  const errBox = page.locator(`#${(await phoneInput.getAttribute('aria-describedby')).split(' ')[0]}`);
  assert.equal(await errBox.textContent(), '전화번호를 확인해 주세요. 예: 010-1234-5678');
  assert.ok((await top(errBox)) > (await top(phoneInput)));
  assert.ok((await top(errBox)) < (await top(page.getByRole('radio', { name: '회사' }))));
  assert.equal(await page.evaluate(() => document.activeElement.id), 'add-phone', '초점은 틀린 칸으로');

  // 시작하기에서 왔으니 다 넣으면 우리 가족으로 돌아가고(내 목록을 거치지 않는다), 다음 할 일이 바로 보인다
  await page.getByRole('link', { name: '우리 가족' }).waitFor();
  await page.getByRole('button', { name: '다 됐어요' }).click();
  await heading(P.me, '우리 가족').waitFor();
  assert.equal(await count(P.me), '1 / 3');
  assert.deepEqual(await nextAction(P.me), ['가족 연결하기']);
  assert.deepEqual(await todoRows(P.me), ['급할 때 바로 찾게 해 두기']);
  // 연락처를 넣으면 '나' 줄이 생긴다
  await meRow(P.me).locator('.row-trail', { hasText: '2명' }).waitFor();
  assert.equal(await meRow(P.me).locator('.avatar').textContent(), '예환', '동그라미에는 성이 아니라 이름을 넣는다');
  // 시작하기의 일에는 차례 번호가 붙는다
  assert.deepEqual(await checklist(P.me).locator('.tick').allTextContents(), ['2', '3']);

  await meRow(P.me).click();
  await heading(P.me, '황예환').waitFor();
  await page.locator('.me-tag').waitFor(); // 내 목록에는 '나' 표시가 붙는다
  assert.deepEqual(await contactNames(P.me), ['김순덕', '박영희']);
  assert.deepEqual(await page.locator('.contact .tag').allTextContents(), ['교회', '아파트 반장']);
  // 내 목록의 줄은 고치기 버튼이다. 전화 버튼은 가족에게만 보인다.
  await page.getByRole('button', { name: '김순덕 고치기' }).waitFor();
  // 화면 읽기 프로그램도 소속과 번호를 듣는다
  assert.equal(await page.getByRole('button', { name: /^김순덕 고치기/ }).getAttribute('aria-label'), '김순덕 고치기, 교회, 010-1234-5678');
  assert.equal(await page.locator('.contact a[href^="tel:"]').count(), 0);
  assert.equal(await page.locator('.contact .num').first().textContent(), '010-1234-5678');
  assert.match(await page.locator('.checked').textContent(), /에 확인$/, '넣은 날이 확인한 날이 된다');

  // 내 목록에서 넣기로 갔으면 내 목록으로 돌아온다
  await page.getByRole('link', { name: '연락처 넣기' }).click();
  await heading(P.me, '연락처 넣기').waitFor();
  await page.getByRole('link', { name: '내 비상연락처' }).waitFor();
  await page.getByRole('button', { name: '다 됐어요' }).click();
  await page.locator('.me-tag').waitFor();
});

test('엄마에게 링크를 보내면, 엄마가 누른 뒤 내가 받아 줘야 연결된다. 아빠는 새 링크로 따로 잇는다', async () => {
  momUrl = await sendLink(P.me);
  assert.match(momUrl, /#j=[A-Za-z0-9_-]{43}$/);
  // 링크를 만들고 나면 연결하기 화면과 첫 화면이 그렇다고 알려 준다(전에는 보내기 전과 똑같았다)
  await P.me.page.getByText('보낸 링크 1개가 열려 있어요. 가족이 누르면 우리 가족 화면 맨 위에 떠요.').waitFor();
  await home(P.me);
  await checklist(P.me).getByText('링크를 보냈어요. 가족이 누르면 여기에 떠요').waitFor();
  assert.deepEqual(await nextAction(P.me), ['해 두기'], '기다리는 동안의 다음 할 일');

  // 엄마: 링크를 열면 누가 보냈는지와, 받아 줘야 들어간다는 것이 먼저 보인다
  P.mom = await device(env, 'kakao-mom', { userAgent: UA.androidKakao });
  await P.mom.page.goto(momUrl);
  await P.mom.page.getByText('황예환님이 보낸 링크예요').waitFor();
  await P.mom.page.getByText('들어가면 황예환님에게 받아 달라고 물어봐요').waitFor();
  assert.equal(new URL(P.mom.page.url()).hash, '#/', '토큰은 주소에서 바로 지운다');
  await P.mom.page.getByRole('button', { name: '카카오로 들어가기' }).click();
  await P.mom.page.getByText('이 이름으로 황예환님에게 받아 달라고 물어봐요.').waitFor();
  assert.equal(await P.mom.page.locator('.invite-card').count(), 0, '앞 화면에서 본 링크 안내를 다시 보여 주지 않는다');
  await P.mom.page.getByLabel('이름', { exact: true }).fill('김영숙');
  await P.mom.page.getByLabel('전화번호', { exact: true }).fill('01000000002');
  await P.mom.page.getByRole('button', { name: '시작하기' }).click();
  await heading(P.mom, '우리 가족').waitFor();
  await toast(P.mom, '황예환님에게 물어봤어요. 받아 주면 열려요.').waitFor();
  await P.mom.page.getByText('황예환님이 받아 주면 열려요').waitFor();
  assert.deepEqual(await shownPeople(P.mom), [], '받아 주기 전에는 아무도 안 보인다');
  // 기다리는 동안 할 일은 내 비상연락처 넣기 하나다. 가족 연결은 기다리는 중이라고만 보인다.
  assert.deepEqual(await nextAction(P.mom), ['연락처 넣기']);
  await checklist(P.mom).getByText('받아 주길 기다리고 있어요').waitFor();

  // 나: 우리 가족 화면 맨 위에 '김영숙님이 들어오려고 해요'. 먼저 들어온 사람이 없으니 받기 / 안 받기 둘.
  const sheet = await answer(P.me, '김영숙');
  assert.deepEqual(await nextAction(P.me), [], '받아 줄 사람이 있는 동안에는 다른 노란 버튼을 두지 않는다');
  assert.equal(await checklist(P.me).locator('.step.waiting .row-sub').textContent(), '위에서 받아 주면 연결돼요');
  await sheet.getByText('받으면 나와 김영숙님이 서로의 비상연락처를 봐요').waitFor();
  assert.equal(await sheet.getByRole('button', { name: /나하고만 보기/ }).count(), 0);
  await sheet.getByRole('button', { name: '받기', exact: true }).click();
  await toast(P.me, '김영숙님을 받았어요').waitFor();
  await P.me.page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '김영숙' }).waitFor(); // 화면이 다시 그려진다
  await P.me.page.locator('.card.asks').waitFor({ state: 'detached' });

  // 엄마 화면은 다시 열지 않아도 바뀐다(기다리는 동안 서버에 묻는다)
  await P.mom.page.locator('[aria-label="연결된 가족"] .row-title', { hasText: '황예환' }).waitFor();
  assert.equal(await P.mom.page.locator('.card.waits').count(), 0, '기다리는 카드가 사라진다');
  // 가족이 생기면 가족 목록이 맨 위에 오고, 남은 준비는 그 아래에 줄로만 남는다
  assert.deepEqual(await todoRows(P.mom), ['내 비상연락처 넣기', '급할 때 바로 찾게 해 두기']);
  assert.deepEqual(await nextAction(P.mom), []);
  assert.ok((await top(P.mom.page.locator('[aria-label="연결된 가족"]'))) < (await top(checklist(P.mom))));

  // 아빠: 엄마와 서로 보면 안 되므로 새 링크
  dadUrl = await sendLink(P.me);
  assert.notEqual(dadUrl, momUrl);
  P.dad = await device(env, 'kakao-dad');
  await signUp(P.dad, '황철수', { url: dadUrl });
  await answer(P.me, '황철수', '받기');

  assert.deepEqual(await people(P.me), ['김영숙', '황철수']);
  assert.deepEqual(await P.me.page.locator('[aria-label="연결된 가족"] .avatar').allTextContents(), ['영숙', '철수'], '성이 같아도 구분된다');
  assert.equal(await checklist(P.me).locator('.tick').count(), 0, '남은 준비에는 번호가 없다');
  // 급할 때 여는 화면: 가족이 '나'와 남은 준비보다 위에 있다
  assert.deepEqual(await todoRows(P.me), ['급할 때 바로 찾게 해 두기']);
  assert.ok((await top(P.me.page.locator('[aria-label="연결된 가족"]'))) < (await top(meRow(P.me))));
  assert.ok((await top(meRow(P.me))) < (await top(checklist(P.me))));
  await P.me.page.getByText('보낸 링크 2개가 열려 있어요').waitFor();
  assert.deepEqual(await people(P.mom), ['황예환']);
  assert.deepEqual(await people(P.dad), ['황예환']);

  // 엄마는 내 목록을 보고 전화만 한다. 고치는 버튼과 넣기 줄이 없다.
  await openPerson(P.mom, '황예환');
  assert.deepEqual(await contactNames(P.mom), ['김순덕', '박영희']);
  await P.mom.page.getByText('내가 본 기록은 황예환님에게 남아요.').waitFor();
  assert.equal(await P.mom.page.locator('.log').count(), 0, '엄마에게는 기록이 보이지 않는다');
  assert.equal(await P.mom.page.getByRole('link', { name: '연락처 넣기' }).count(), 0);
  // 줄 전체가 전화 링크다(창을 한 번 더 거치지 않는다)
  const line = contactRow(P.mom, '김순덕');
  assert.equal(await line.getAttribute('href'), 'tel:01012345678');
  assert.equal(await line.getAttribute('aria-label'), '김순덕님께 전화, 교회, 010-1234-5678');
  assert.equal(await P.mom.page.getByRole('button', { name: /고치기/ }).count(), 0);
});

test('엄마가 내 링크를 외삼촌에게 넘겨도, 내가 받아 주지 않으면 외삼촌은 아무것도 못 보고 엄마도 대신 받아 줄 수 없다', async () => {
  P.uncle = await device(env, 'kakao-uncle');
  await signUp(P.uncle, '김동수', { url: momUrl });
  await P.uncle.page.getByText('황예환님이 받아 주면 열려요').waitFor();

  // 엄마 화면에는 받아 주는 곳이 없다
  await home(P.mom);
  assert.equal(await P.mom.page.getByText('들어오려고 해요').count(), 0);

  // 나: 이 링크로 엄마가 먼저 들어와 있으니 함께 보기 / 나하고만 보기 / 안 받기 셋. 미리 골라 둔 것은 없다.
  const sheet = await answer(P.me, '김동수');
  await sheet.getByText('이 링크로 먼저 들어온 사람: 김영숙').waitFor();
  assert.deepEqual(
    await sheet.locator('.choices .row-title').allTextContents(),
    ['김영숙님과 함께 보기', '나하고만 보기', '안 받기'],
  );
  await sheet.getByRole('button', { name: /^안 받기/ }).click();
  await toast(P.me, '받지 않았어요').waitFor();
  assert.deepEqual(await people(P.me), ['김영숙', '황철수']);

  await home(P.uncle);
  await P.uncle.page.getByText('황예환님이 받지 않았어요').waitFor();
  assert.deepEqual(await shownPeople(P.uncle), []);
  assert.deepEqual(await people(P.mom), ['황예환']);

  // 외삼촌이 그 링크를 다시 눌러도 다시 묻지 않는다
  await P.uncle.page.goto('about:blank');
  await P.uncle.page.goto(momUrl);
  await heading(P.uncle, '우리 가족').waitFor();
  await P.uncle.page.getByText('황예환님이 받지 않았어요').waitFor();
  await home(P.me);
  assert.equal(await P.me.page.getByText('들어오려고 해요').count(), 0);
});

test('엄마가 대화방의 그 링크를 다시 누르면 묻지 않고 가족 화면이 열린다(링크가 닫힌 뒤에도)', async () => {
  await P.mom.page.goto('about:blank');
  await P.mom.page.goto(momUrl);
  await heading(P.mom, '우리 가족').waitFor();
  assert.deepEqual(await shownPeople(P.mom), ['황예환']);
  assert.equal(await P.mom.page.getByText('링크예요').count(), 0);

  // 로그인이 풀린 뒤에 눌러도: 카카오로 들어가면 바로 가족 화면
  await P.mom.page.evaluate(() => localStorage.clear());
  await P.mom.page.goto('about:blank');
  await P.mom.page.goto(momUrl);
  await P.mom.page.getByText('황예환님이 보낸 링크예요').waitFor();
  await P.mom.page.getByRole('button', { name: '카카오로 들어가기' }).click();
  await heading(P.mom, '우리 가족').waitFor();
  assert.deepEqual(await shownPeople(P.mom), ['황예환']);

  // 7일이 지나 닫힌 링크: 누가 보냈는지 보여 주지 않고, 전에 연결했던 사람이면 들어가면 된다고 알려 준다
  await expire(momUrl);
  await P.mom.page.evaluate(() => localStorage.clear());
  await P.mom.page.goto('about:blank');
  await P.mom.page.goto(momUrl);
  await P.mom.page.getByText('전에 이 링크로 연결했다면 카카오로 들어가면 가족 목록이 바로 열려요').waitFor();
  assert.equal(await P.mom.page.getByText('황예환').count(), 0);
  await P.mom.page.getByRole('button', { name: '카카오로 들어가기' }).click();
  await heading(P.mom, '우리 가족').waitFor();
  assert.deepEqual(await shownPeople(P.mom), ['황예환']);
});

test('내가 본 기록은 목록 주인에게만 남고, 엄마는 내 목록에서 아빠의 이름과 번호만 본다(아빠가 넣은 목록은 못 본다)', async () => {
  await openPerson(P.dad, '황예환');
  await openMine(P.me);
  assert.deepEqual((await logLines(P.me)).slice(0, 2), ['황철수님이 봤어요', '김영숙님이 봤어요']);
  await P.me.page.getByText('이 기록은 나에게만 보여요.').waitFor();

  for (const path of ['#/', '#/connect', '#/manage', '#/prepare', '#/check']) {
    await P.mom.page.goto(env.base + path);
    await P.mom.page.locator('main h1').waitFor();
    assert.ok(!(await P.mom.page.locator('main').textContent()).includes('황철수'), path);
  }
  // 내 목록을 열면 나와 연결된 가족이 따로 넣지 않아도 보인다: 아빠의 이름과 아빠가 적은 번호. 엄마 자신은 없다
  await openPerson(P.mom, '황예환');
  const kin = P.mom.page.getByRole('list', { name: '황예환님과 연결된 가족' });
  assert.deepEqual(await kin.locator('.row-title').allTextContents(), ['황철수']);
  assert.equal(await kin.getByRole('link').getAttribute('href'), `tel:${P.dad.phone}`);
  // 내 화면에서는 둘 다 보이고, 누르는 줄이 아니다
  await openMine(P.me);
  const mine = P.me.page.getByRole('list', { name: '황예환님과 연결된 가족' });
  assert.deepEqual(await mine.locator('.row-title').allTextContents(), ['김영숙', '황철수']);
  assert.equal(await mine.getByRole('link').count(), 0);

  // 주소를 알아도 아빠의 목록은 열리지 않는다
  await P.mom.page.goto(`${env.base}#/p/${env.person('황철수').id}`);
  await heading(P.mom, '볼 수 없는 목록이에요').waitFor();
});

test('아내가 처가 단톡방에 링크 하나를 올리고, 들어온 사람을 받아 주면 처가 식구끼리 서로 본다', async () => {
  const wifeUrl = await sendLink(P.me);
  P.wife = await device(env, 'kakao-wife');
  await signUp(P.wife, '이수진', { url: wifeUrl });
  await answer(P.me, '이수진', '받기');

  // 공유 창이 없는 브라우저(카카오톡 안 화면 등)에서는 안내 글과 링크를 함께 복사한다
  await P.wife.page.goto(env.base + '#/connect');
  await P.wife.page.getByRole('button', { name: '링크 보내기' }).click();
  const sheet = dialog(P.wife, '링크가 준비됐어요');
  groupUrl = await sheet.locator('.linkbox').textContent();
  assert.equal(await sheet.getByRole('button', { name: '카톡으로 보내기' }).count(), 0);
  await sheet.getByRole('button', { name: '링크 복사하기' }).click();
  await sheet.getByRole('button', { name: '복사했어요' }).waitFor();
  assert.equal(
    await P.wife.page.evaluate(() => navigator.clipboard.readText()),
    `[비상연락망] 이수진님이 보낸 링크예요. 연락이 안 될 때 서로 전화해 볼 사람들을 적어 두는 곳이에요. 눌러서 들어와 주세요.\n${groupUrl}`,
  );
  await sheet.getByRole('button', { name: '닫기' }).click();

  // 장인어른이 먼저 누른다
  P.fil = await device(env, 'kakao-fil');
  await signUp(P.fil, '이장인', { url: groupUrl });
  await answer(P.wife, '이장인', '받기');

  // 장모님이 누를 때 아내는 설정 화면에 있다: 화면 위에 알림이 뜬다
  await P.wife.page.goto(env.base + '#/manage');
  await heading(P.wife, '설정').waitFor();
  P.mil = await device(env, 'kakao-mil');
  await signUp(P.mil, '박장모', { url: groupUrl });
  await toast(P.wife, '박장모님이 들어오려고 해요. 우리 가족 화면에서 받아 주세요.').waitFor();
  const ask = await answer(P.wife, '박장모');
  await ask.getByText('이 링크로 먼저 들어온 사람: 이장인').waitFor();
  await ask.getByRole('button', { name: /이장인님과 함께 보기/ }).click();
  await toast(P.wife, '박장모님을 받았어요').waitFor();

  assert.deepEqual(await people(P.fil), ['이수진', '박장모']);
  assert.deepEqual(await people(P.mil), ['이수진', '이장인']);
  assert.deepEqual(await people(P.wife), ['황예환', '이장인', '박장모']);
  assert.deepEqual(await people(P.me), ['김영숙', '황철수', '이수진'], '처가 식구는 나에게 보이지 않는다');
  assert.deepEqual(await people(P.mom), ['황예환']);

  // 이미 쓰던 사람이 남의 링크를 열면 들어갈지 묻는다. 엄마는 들어가지 않는다.
  await P.mom.page.goto(groupUrl);
  await heading(P.mom, '이수진님이 보낸 링크예요').waitFor();
  await P.mom.page.getByText('서로 보는 것은 비상연락처와 연결된 가족의 이름, 번호예요. 내 목록은 나만 고쳐요.').waitFor();
  await P.mom.page.getByRole('button', { name: '들어가지 않기' }).click();
  await heading(P.mom, '우리 가족').waitFor();
  assert.deepEqual(await people(P.mom), ['황예환']);
});

test('명절 점검: 첫 화면의 카드로 "그대로예요"를 누르면 가족에게 "2026년 추석에 확인"으로 보이고, 오래된 목록에는 확인 부탁하기가 있다', async () => {
  // 오늘이 추석 연휴 첫날이고, 내가 마지막으로 확인한 것은 한 달 전이라고 친다
  const chuseok = (db) => db.holidays.find((x) => x.year === 2026 && x.name === '추석');
  env.edit((db) => {
    Object.assign(chuseok(db), { starts: kstDay(0), ends: kstDay(2) });
    db.people.find((x) => x.name === '황예환').checked_at = isoAgo(30 * DAY);
  });
  try {
    await home(P.me);
    const card = P.me.page.locator('a.card.season');
    await card.getByText('추석이에요. 비상연락망 점검할 때예요').waitFor();
    await card.click();
    await heading(P.me, '이 분들 그대로인가요?').waitFor();
    assert.deepEqual(await P.me.page.locator('[aria-label="내 비상연락처"] .row-title').allTextContents(), ['김순덕', '박영희']);
    await P.me.page.getByRole('button', { name: '그대로예요' }).click();
    await toast(P.me, "확인했어요. 가족에게 '2026년 추석에 확인'으로 보여요.").waitFor();
    await heading(P.me, '우리 가족').waitFor();
    assert.equal(await P.me.page.locator('a.card.season').count(), 0, '확인하면 카드가 사라진다');
    assert.match(await meRow(P.me).locator('.row-sub').textContent(), /2026년 추석에 확인$/);

    await people(P.mom);
    assert.deepEqual(await peopleSub(P.mom), ['2026년 추석에 확인']);
  } finally {
    env.edit((db) => Object.assign(chuseok(db), { starts: '2026-09-24', ends: '2026-09-26' }));
  }

  // 아빠의 목록은 확인한 지 열 달이 넘었다
  await openMine(P.dad);
  await P.dad.page.getByRole('link', { name: '연락처 넣기' }).click();
  await addOne(P.dad, '최동창', '010-7777-1111', '친구');
  env.edit((db) => {
    db.people.find((x) => x.name === '황철수').checked_at = isoAgo(400 * DAY);
  });
  await people(P.me);
  assert.deepEqual(await peopleSub(P.me), ['아직 비어 있어요', '확인한 지 오래됐어요', '아직 비어 있어요']);
  assert.equal(await P.me.page.locator('[aria-label="연결된 가족"] .row-sub .stale').count(), 1);
  // 비어 있는 목록에서는 넣어 달라고 부탁할 수 있다
  await openPerson(P.me, '김영숙');
  await P.me.page.getByText('김영숙님이 비상연락처를 넣으면 여기에 보여요.').waitFor();
  await P.me.page.getByRole('button', { name: '김영숙님에게 넣어 달라고 부탁하기' }).click();
  await toast(P.me, '글을 복사했어요. 카톡 대화방에 붙여 넣어 주세요.').waitFor();
  const askAdd = await P.me.page.evaluate(() => navigator.clipboard.readText());
  assert.match(askAdd, /^\[비상연락망\] 김영숙님, 연락이 안 될 때 전화할 분들이 아직 비어 있어요/);
  await toast(P.me, '글을 복사했어요').waitFor({ state: 'detached' });
  // 부탁 글의 링크를 누르면 넣는 화면이 바로 열린다(첫 화면에서 찾지 않는다)
  assert.ok(askAdd.endsWith(`\n${env.base}#/add`), askAdd);
  await P.mom.page.goto('about:blank');
  await P.mom.page.goto(askAdd.split('\n').pop());
  await heading(P.mom, '연락처 넣기').waitFor();

  await openPerson(P.me, '황철수');
  await P.me.page.locator('.checked.stale', { hasText: '확인한 지 오래됐어요' }).waitFor();
  await P.me.page.getByRole('button', { name: '황철수님에게 확인 부탁하기' }).click();
  await toast(P.me, '글을 복사했어요. 카톡 대화방에 붙여 넣어 주세요.').waitFor();
  const askCheck = await P.me.page.evaluate(() => navigator.clipboard.readText());
  assert.match(askCheck, /^\[비상연락망\] 황철수님, 연락이 안 될 때 전화할 분들이 그대로인지/);
  // 확인 부탁 글의 링크는 점검 화면으로 간다
  assert.ok(askCheck.endsWith(`\n${env.base}#/check`), askCheck);
  await P.dad.page.goto('about:blank');
  await P.dad.page.goto(askCheck.split('\n').pop());
  await heading(P.dad, '이 분들 그대로인가요?').waitFor();
});

test('급할 때 바로 찾게: 전화 앱에 저장할 연락처를 받고, 다 하면 남은 준비가 사라진다', async () => {
  await home(P.me);
  await checklist(P.me).getByRole('link', { name: /급할 때 바로 찾게 해 두기/ }).click();
  await heading(P.me, '급할 때 바로 찾게').waitFor();
  assert.equal(await P.me.page.getByText('명절 알림').count(), 0, '베타에는 명절 알림이 없다');
  const [download] = await Promise.all([
    P.me.page.waitForEvent('download'),
    P.me.page.getByRole('button', { name: "연락처에 '비상연락망' 저장" }).click(),
  ]);
  assert.equal(download.suggestedFilename(), '비상연락망.vcf');
  const card = await (await download.createReadStream()).toArray().then((b) => Buffer.concat(b).toString('utf8'));
  assert.match(card, /^BEGIN:VCARD\r\n/);
  assert.match(card, /\r\nFN:비상연락망\r\n/);
  assert.ok(card.includes(`URL:${env.base}`), '이 서비스의 주소가 들어 있다');

  await P.me.page.getByRole('button', { name: '다 했어요' }).click();
  await toast(P.me, '준비됐어요').waitFor();
  await heading(P.me, '우리 가족').waitFor();
  assert.equal(await checklist(P.me).count(), 0, '세 가지를 다 하면 준비 카드가 사라진다');
});

test('설정: 보낸 링크 거두기, 연결에 더 초대하기, 내보낸 사람이 다시 누르면 다시 묻기, 연결에서 나가기', async () => {
  // 아무도 받아 주지 않은 링크를 거둔다
  const unused = await sendLink(P.me);
  await P.me.page.goto(env.base + '#/manage');
  await heading(P.me, '설정').waitFor();
  await P.me.page.getByRole('button', { name: /오늘 만든 링크/ }).click();
  await dialog(P.me, '보낸 링크').getByRole('button', { name: '링크 거두기' }).click();
  await toast(P.me, '링크를 거뒀어요').waitFor();
  const late = await device(env, 'kakao-late');
  await late.page.goto(unused);
  await late.page.getByText('닫힌 링크예요').waitFor();
  await late.ctx.close();

  // 아내(처가 연결을 받아 준 사람)가 더 초대하는 링크를 만들면 창이 그대로 열려 있고, 앞 링크는 닫힌다
  await P.wife.page.goto(env.base + '#/manage');
  await P.wife.page.getByRole('button', { name: /이장인, 박장모/ }).click();
  await dialog(P.wife, '이장인, 박장모').getByRole('button', { name: '이 연결에 더 초대하기' }).click();
  const fresh = dialog(P.wife, '링크가 준비됐어요');
  await fresh.getByText('누른 사람을 받아 주면 이장인, 박장모님과도 서로 봐요').waitFor();
  await P.wife.page.waitForTimeout(600); // 뒤에서 화면을 다시 그린 뒤에도
  const moreUrl = await fresh.locator('.linkbox').textContent();
  assert.match(moreUrl, /#j=[A-Za-z0-9_-]{43}$/);
  await fresh.getByRole('button', { name: '닫기' }).click();
  // 장인어른이 앞 링크를 다시 눌러도 가족 화면이 열린다
  await P.fil.page.goto('about:blank');
  await P.fil.page.goto(groupUrl);
  await heading(P.fil, '우리 가족').waitFor();

  // 장모님을 내보낸다
  await P.wife.page.getByRole('button', { name: /이장인, 박장모/ }).click();
  await dialog(P.wife, '이장인, 박장모').getByRole('button', { name: '내보내기' }).click();
  await dialog(P.wife, '내보내기').locator('li', { hasText: '박장모' }).getByRole('button', { name: '내보내기' }).click();
  await dialog(P.wife, '박장모님을 내보낼까요?').getByRole('button', { name: '내보내기' }).click();
  await toast(P.wife, '박장모님을 내보냈어요').waitFor();
  assert.deepEqual(await people(P.mil), []);
  assert.deepEqual(await people(P.fil), ['이수진']);

  // 내보낸 사람이 새 링크를 누르면 다시 받아 줘야 한다
  await P.mil.page.goto(moreUrl);
  await heading(P.mil, '이수진님이 보낸 링크예요').waitFor();
  await P.mil.page.getByRole('button', { name: '들어가기' }).click();
  await toast(P.mil, '이수진님에게 물어봤어요. 받아 주면 열려요.').waitFor();
  await answer(P.wife, '박장모', '안 받기');
  assert.deepEqual(await people(P.mil), []);

  // 받아 준 사람이 아니면 내보내기와 더 초대하기가 없다
  await P.fil.page.goto(env.base + '#/manage');
  await heading(P.fil, '설정').waitFor();
  await P.fil.page.getByRole('button', { name: /^이수진/ }).click();
  const filSheet = dialog(P.fil, '이수진');
  await filSheet.getByText('이수진님이 받아 준 연결이에요.').waitFor();
  assert.equal(await filSheet.getByRole('button', { name: '내보내기' }).count(), 0);
  assert.equal(await filSheet.getByRole('button', { name: /초대/ }).count(), 0);
  await filSheet.getByRole('button', { name: '닫기' }).click();

  // 내가 아빠와의 연결에서 나간다. 둘뿐인 연결이라 없어지고, 그 링크도 함께 닫힌다.
  await P.me.page.goto(env.base + '#/manage');
  await P.me.page.getByRole('button', { name: /^황철수/ }).click();
  await dialog(P.me, '황철수').getByRole('button', { name: '이 연결에서 나가기' }).click();
  await dialog(P.me, '이 연결에서 나갈까요?').getByText('나가면 황철수님과 서로의 목록이 안 보여요').waitFor();
  await dialog(P.me, '이 연결에서 나갈까요?').getByRole('button', { name: '나가기' }).click();
  await toast(P.me, '연결에서 나왔어요').waitFor();
  assert.deepEqual(await people(P.dad), []);
  assert.deepEqual(await people(P.me), ['김영숙', '이수진']);
  await P.dad.page.goto(dadUrl);
  await P.dad.page.getByText('닫힌 링크예요').waitFor();
  await P.dad.page.getByText('들어가려면 보낸 분께 새 링크를 받아 주세요').waitFor();
  await P.dad.page.getByRole('button', { name: '확인' }).click();
  await heading(P.dad, '우리 가족').waitFor();
});

test('좁은 폰(320px)에서 넘치는 곳 없이 그려지고, 누르는 곳은 모두 44px 이상이다. 밝기는 폰 설정을 따른다', async () => {
  const small = await device(env, 'kakao-yehwan', { viewport: { width: 320, height: 640 } });
  const check = async (where, p = small) => {
    assert.ok((await horizontalOverflow(p)) <= 0, `${where} 가로 넘침`);
    const tiny = await p.page.evaluate(() => [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select')].map((el) => {
      const box = el.matches('.chip input') ? el.closest('.chip') : el;
      const b = box.getBoundingClientRect();
      // 창이 올라오는 동안에는 위치가 소수점이라 44px 이 43.99…로 재어질 수 있다. 그만큼은 봐준다.
      return b.width && b.height && (b.width < 43.9 || b.height < 43.9) ? `${el.tagName.toLowerCase()}.${el.className} "${(box.textContent || '').trim().slice(0, 12)}" ${Math.round(b.width * 10) / 10}×${Math.round(b.height * 10) / 10}` : null;
    }).filter(Boolean));
    assert.deepEqual(tiny, [], `${where} 작은 누름 영역`);
    assert.doesNotMatch(await p.page.locator('main').innerText(), /\b(null|undefined)\b/, where);
  };
  await enter(small);
  await heading(small, '우리 가족').waitFor();
  for (const path of ['#/', '#/connect', '#/manage', '#/prepare', '#/check']) {
    await small.page.goto(env.base + path);
    await small.page.locator('main h1').waitFor();
    await check(path);
  }
  await openPerson(small, '김영숙');
  await check('가족 화면');
  await openMine(small);
  await check('내 목록');
  await openContact(small, '김순덕');
  await check('고치기 창');
  await small.page.keyboard.press('Escape');
  await small.page.getByRole('link', { name: '연락처 넣기' }).click();
  await heading(small, '연락처 넣기').waitFor();
  await check('넣기 화면');

  // 밝기는 폰 설정을 따른다: 같은 사람이라도 밝은 화면 폰에서는 흰 바탕, 어두운 화면 폰에서는 검정. 손으로 고르는 칸은 없다.
  const bg = (p) => p.page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const themeColor = (p) => p.page.evaluate(() => [...document.querySelectorAll('meta[name="theme-color"]')].find((m) => matchMedia(m.media).matches)?.content);
  assert.equal(await bg(small), 'rgb(17, 18, 20)');
  assert.equal(await themeColor(small), '#111214');
  const bright = await device(env, 'kakao-yehwan', { colorScheme: 'light', viewport: { width: 320, height: 640 } });
  // 3.2에서 '밝게 보기'를 켜 두었던 폰: 그때 남긴 값은 앱이 열릴 때 지운다
  await bright.ctx.addInitScript(() => localStorage.setItem('famsos.theme', 'light'));
  await enter(bright);
  await heading(bright, '우리 가족').waitFor();
  assert.equal(await bg(bright), 'rgb(242, 243, 246)');
  assert.equal(await themeColor(bright), '#f2f3f6');
  await check('밝은 화면 폰', bright);
  await bright.page.goto(env.base + '#/manage');
  await heading(bright, '설정').waitFor();
  await check('밝은 화면 폰의 설정', bright);
  assert.equal(await bright.page.getByText('밝게 보기').count(), 0, '설정에 밝기를 고르는 칸이 없다');
  // 기기에 두는 것은 로그인과, 마지막으로 본 화면의 사본뿐이다
  assert.equal(await bright.page.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'famsos.session' && k !== 'famsos.cache').join()), '', '밝기를 기기에 저장하지 않는다');
  assert.deepEqual(small.problems, []);
  assert.deepEqual(bright.problems, []);
  await small.ctx.close();
  await bright.ctx.close();
});

test('내 정보 모두 지우기: 나와 둘이던 연결은 없어지고, 처가 연결은 남은 사람끼리 이어진다', async () => {
  await P.me.page.goto(env.base + '#/manage');
  await P.me.page.getByRole('button', { name: '내 정보 모두 지우기' }).click();
  await dialog(P.me, '내 정보를 모두 지울까요?').getByRole('button', { name: '모두 지우기' }).click();
  await P.me.page.getByRole('button', { name: '카카오로 들어가기' }).waitFor();

  assert.deepEqual(await people(P.mom), []);
  assert.deepEqual(await people(P.wife), ['이장인']);
  assert.deepEqual(await people(P.fil), ['이수진']);
});

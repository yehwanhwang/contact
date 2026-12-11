// 화면의 말: 확인한 날, 보내는 글, 링크 주소, 연락처 저장, 기기 판별.
import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { checkedText, inviteUrl, inviteText, untilDay, TAGS, NAME, names, vcard, askCheckText } from '../../web/js/model.js';

describe('확인한 날', () => {
  const now = new Date('2026-11-17T12:00:00+09:00');
  it('명절 점검 기간에 확인했으면 명절로, 아니면 날짜로, 열 달이 넘었으면 오래됐다고 쓴다', () => {
    assert.equal(checkedText({ at: '2026-09-25T03:00:00Z', season: '2026년 추석', stale: false }, now), '2026년 추석에 확인');
    assert.equal(checkedText({ at: '2026-11-17T03:00:00Z', season: null, stale: false }, now), '11월 17일에 확인');
    assert.equal(checkedText({ at: '2025-12-20T03:00:00Z', season: null, stale: false }, now), '2025년 12월 20일에 확인');
    assert.equal(checkedText({ at: '2025-09-25T03:00:00Z', season: null, stale: true }, now), '확인한 지 오래됐어요');
    assert.equal(checkedText({ at: null, season: null, stale: true }, now), '확인한 적이 없어요');
  });
});

describe('보내는 글', () => {
  it('서비스 이름과 "연락이 안 될 때"가 들어 있어 카톡 검색에 걸린다', () => {
    assert.equal(NAME, '비상연락망');
    for (const text of [inviteText('황예환'), askCheckText('김영숙')]) {
      assert.match(text, /^\[비상연락망\] /);
      assert.match(text, /연락이 안 될 때/);
    }
  });
  it('이름 여러 개', () => {
    assert.equal(names(['김영숙']), '김영숙');
    assert.equal(names(['이장인', '박장모']), '이장인·박장모');
    assert.equal(names(['이장인', '박장모', '이수진', '이동생']), '이장인·박장모 외 2명');
  });
  it('저장하는 연락처: 이름은 비상연락망, 주소는 이 페이지', () => {
    const card = vcard('https://sos.example.com/');
    assert.match(card, /^BEGIN:VCARD\r\nVERSION:3\.0\r\n/);
    assert.match(card, /\r\nFN:비상연락망\r\n/);
    assert.match(card, /\r\nURL:https:\/\/sos\.example\.com\/\r\n/);
    assert.match(card, /END:VCARD\r\n$/);
  });
});

describe('링크', () => {
  before(() => {
    globalThis.location = { origin: 'https://sos.example.com', pathname: '/' };
  });
  it('토큰은 # 뒤에 둔다(서버 기록과 Referer 에 남지 않게)', () => {
    assert.equal(inviteUrl('A'.repeat(43)), `https://sos.example.com/#j=${'A'.repeat(43)}`);
  });
  it('닫히는 날', () => {
    assert.equal(untilDay('2026-11-22T09:00:00+09:00'), '11월 22일');
  });
  it('소속 버튼은 기획서의 일곱 가지', () => {
    assert.deepEqual(TAGS, ['회사', '교회', '동네', '친구', '동창', '운동·취미', '친척']);
  });
});

describe('사람의 색', () => {
  it('우리 가족 목록의 차례대로 여섯 가지를 돌아가며 준다. 목록에 없는 사람(나, 아직 연결되지 않은 사람)은 색이 없다', async () => {
    const { toneOf } = await import('../../web/js/model.js');
    const home = { me: { id: 'me' }, people: ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => ({ id })) };
    assert.deepEqual(home.people.map((p) => toneOf(home, p.id)), ['t1', 't2', 't3', 't4', 't5', 't6', 't1']);
    assert.equal(toneOf(home, 'me'), '');
    assert.equal(toneOf(home, null), '');
    assert.equal(toneOf(null, 'a'), '');
    // 방금 받아 주어 아직 id 가 없는 줄이 끼어 있어도 다른 사람의 색은 그대로다
    assert.equal(toneOf({ people: [{ id: 'a' }, { id: null }, { id: 'c' }] }, 'c'), 't3');
  });
});

describe('방금 확인했을 때', () => {
  it('서버의 checked_info 와 같은 모양을 만든다: 명절 기간이면 그 명절, 아니면 오늘', async () => {
    const { checkedNow, checkedText, touchHome } = await import('../../web/js/model.js');
    const now = new Date('2026-12-03T09:00:00+09:00');
    assert.deepEqual(checkedNow(null, now), { at: now.toISOString(), season: null, stale: false });
    assert.equal(checkedText(checkedNow(null, now), now), '12월 3일에 확인');
    assert.equal(checkedText(checkedNow({ year: 2027, name: '설' }, now), now), '2027년 설에 확인');
    const home = { me: { checked: { at: null, stale: true } }, season: { name: '설', year: 2027, checked: false } };
    touchHome(home, checkedNow(home.season, now));
    assert.equal(home.season.checked, true, '명절 점검 카드가 사라진다');
    assert.equal(home.me.checked.stale, false);
  });
});

describe('전화번호를 적는 동안', () => {
  it('숫자만 눌러도 하이픈이 따라 들어가고, 끝에 하이픈을 남기지 않는다', async () => {
    const { formatTyping } = await import('../../web/js/phone.js');
    const typed = (digits) => [...digits].reduce((seen, ch) => formatTyping(seen + ch), '');
    for (const [digits, shown] of [
      ['010', '010'], ['0101', '010-1'], ['010123', '010-123'], ['0101234', '010-1234'], ['01012345', '010-1234-5'],
      ['0101234567', '010-1234-567'], ['01012345678', '010-1234-5678'], ['0111234567', '011-123-4567'],
      ['02', '02'], ['021234567', '02-123-4567'], ['0212345678', '02-1234-5678'],
      ['0311234567', '031-123-4567'], ['03112345678', '031-1234-5678'], ['07012345678', '070-1234-5678'],
      ['050712345678', '0507-1234-5678'], ['15881234', '1588-1234'], ['1588', '1588'],
    ]) {
      assert.equal(typed(digits), shown, digits);
    }
    // 이미 하이픈을 넣어 적어도, 띄어 적어도 같은 모양
    assert.equal(formatTyping('010-1234-5678'), '010-1234-5678');
    assert.equal(formatTyping('010 1234 5678'), '010-1234-5678');
    // 해외 번호와 글자가 섞인 것은 손대지 않는다
    assert.equal(formatTyping('+82 10-1234-5678'), '+82 10-1234-5678');
    assert.equal(formatTyping('홍길동 01012345678'), '홍길동 01012345678');
    assert.equal(formatTyping(''), '');
  });
});

describe('기기 판별', () => {
  it('카카오톡 안 화면을 알아보고, 바깥 브라우저로 여는 주소를 만든다', async () => {
    // Node 에도 읽기 전용 navigator 가 있어서 덮어쓴다
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true, writable: true,
      value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Mobile/15E148 KAKAOTALK 10.8.5', platform: 'iPhone', maxTouchPoints: 5 },
    });
    const d = await import('../../web/js/device.js');
    assert.equal(d.isKakaoInApp(), true);
    assert.equal(d.isIOS(), true);
    assert.equal(d.isAndroid(), false);
    assert.equal(d.canPickContacts(), false);
    assert.equal(d.openExternalHref('https://sos.example.com/#/p/x/add'), 'kakaotalk://web/openExternal?url=https%3A%2F%2Fsos.example.com%2F%23%2Fp%2Fx%2Fadd');
  });
  it('폰 연락처에서 고른 사람: 번호를 정리하고, 휴대전화를 앞에 둔다. 번호가 없는 사람은 번호를 비워 돌려준다(화면이 뺐다고 알려 준다)', async () => {
    const d = await import('../../web/js/device.js');
    const select = async () => [
      { name: ['박영희'], tel: ['02-123-4567', '+82 10-2222-3333', '010-2222-3333'] },
      { name: [], tel: ['010 9999 8888'] },
      { name: ['번호 없음'], tel: ['없음'] },
    ];
    const UA = {
      chrome: 'Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      samsung: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
      kakao: 'Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 KAKAOTALK 10.8.5',
      webview: 'Mozilla/5.0 (Linux; Android 14; SM-S921N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36',
      iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      iphoneKakao: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5',
      iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1',
    };
    const as = (userAgent, contacts = { select }) => {
      globalThis.navigator = { userAgent, platform: /iPhone/.test(userAgent) ? 'iPhone' : 'Linux armv81', maxTouchPoints: 5, contacts };
    };
    // 고르기는 안드로이드 크롬에서만 낸다. 삼성 인터넷과 앱 안 화면은 navigator.contacts 가 있어도 열리지 않는다.
    as(UA.chrome);
    assert.equal(d.canPickContacts(), true);
    assert.equal(d.isInApp(), false);
    for (const k of ['samsung', 'kakao', 'webview', 'iphoneKakao']) {
      as(UA[k]);
      assert.equal(d.canPickContacts(), false, k);
    }
    as(UA.chrome, null);
    assert.equal(d.canPickContacts(), false, '기능이 없는 크롬');
    for (const [k, inApp] of [['samsung', false], ['kakao', true], ['webview', true], ['iphone', false], ['iphoneKakao', true], ['iphoneChrome', false]]) {
      as(UA[k]);
      assert.equal(d.isInApp(), inApp, k);
    }
    // 아이폰의 '연락처 자동 완성'은 사파리에만 있다
    for (const [k, has] of [['iphone', true], ['iphoneKakao', false], ['iphoneChrome', false], ['chrome', false]]) {
      as(UA[k]);
      assert.equal(d.hasContactAutofill(), has, k);
    }
    // 크롬으로 여는 주소: 보던 화면(# 뒤)까지 그대로, 크롬이 없으면 지금 화면에 머문다
    assert.equal(d.openInChromeHref('https://sos.example.com/#/add'),
      'intent://sos.example.com/#/add#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=https%3A%2F%2Fsos.example.com%2F%23%2Fadd;end');

    as(UA.chrome);
    assert.deepEqual(await d.pickContacts(), [
      { name: '박영희', phones: ['01022223333', '021234567'] },
      { name: '', phones: ['01099998888'] },
      { name: '번호 없음', phones: [] },
    ]);
    // 앱 안 화면에서 나가는 길: 안드로이드는 크롬(카카오톡은 안 되면 기본 브라우저), 아이폰 카카오톡은 사파리, 폰의 브라우저에서는 없음
    const at = 'https://sos.example.com/#j=abc';
    const chromeWay = 'intent://sos.example.com/#j=abc#Intent;scheme=https;package=com.android.chrome;end';
    const defaultWay = 'kakaotalk://web/openExternal?url=https%3A%2F%2Fsos.example.com%2F%23j%3Dabc';
    for (const [k, ways] of [['kakao', [chromeWay, defaultWay]], ['webview', [chromeWay]], ['iphoneKakao', [defaultWay]], ['chrome', []], ['samsung', []], ['iphone', []], ['iphoneChrome', []]]) {
      as(UA[k]);
      assert.deepEqual(d.waysOut(at), ways, k);
    }

    // 고르지 않고 닫으면(빈 목록, 또는 브라우저에 따라 값이 없음) 빈 목록
    as(UA.chrome, { select: async () => undefined });
    assert.deepEqual(await d.pickContacts(), []);
  });
  it('고르는 동안 페이지가 가려진 채로 빈 답이 오면(크롬이 고르기를 취소했다) 이 폰에 적어 두고 알린다. 크롬이 새 판이 되면 다시 고르기를 낸다', async () => {
    const d = await import('../../web/js/device.js');
    const chrome = (v) => `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${v}.0.0.0 Mobile Safari/537.36`;
    const kept = {};
    const before = { localStorage: globalThis.localStorage, document: globalThis.document };
    globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = String(v); }, removeItem: (k) => { delete kept[k]; } };
    try {
      // 사람이 닫았다: 페이지가 보이는 동안 빈 답이 온다
      globalThis.document = { hidden: false };
      globalThis.navigator = { userAgent: chrome(153), contacts: { select: async () => [] } };
      assert.deepEqual(await d.pickContacts(), []);
      assert.equal(d.pickLost(), false);
      // 폰의 연락처 앱이 페이지를 덮자마자 빈 답이 왔다(가려졌다는 소식이 조금 늦게 와도 알아본다)
      globalThis.navigator.contacts.select = async () => {
        setTimeout(() => { globalThis.document.hidden = true; }, 50);
        return [];
      };
      await assert.rejects(d.pickContacts(), { code: 'pick_lost' });
      assert.equal(d.pickLost(), true);
      assert.deepEqual(Object.values(kept), ['153'], '크롬의 판 번호만 적는다');
      // 가려진 동안에도 고른 사람이 오면(고쳐진 크롬) 그대로 받는다
      globalThis.navigator.contacts.select = async () => [{ name: ['김순덕'], tel: ['010-1234-5678'] }];
      assert.deepEqual(await d.pickContacts(), [{ name: '김순덕', phones: ['01012345678'] }]);
      // 크롬이 새 판이 되면 다시 해 본다
      globalThis.navigator = { userAgent: chrome(154), contacts: { select: async () => [] } };
      assert.equal(d.pickLost(), false);
      // 이 오류는 크롬 159에서 고쳐졌다: 그 앞의 판이면 크롬을 업데이트하라고 안내한다(플레이 스토어의 크롬 화면)
      assert.equal(d.chromeIsOld(), true);
      assert.equal(d.chromeUpdateHref(), 'intent://details?id=com.android.chrome#Intent;scheme=market;package=com.android.vending;end');
      // 안드로이드 17 이상의 크롬 149~158 은 해 보지 않아도 안다. 안드로이드의 판을 못 물으면 모르는 것으로 둔다
      const on = (v, os) => { globalThis.navigator = { userAgent: chrome(v), userAgentData: os && { getHighEntropyValues: async () => ({ platformVersion: `${os}.0.0` }) } }; };
      for (const [v, os, known] of [[153, 17, true], [158, 18, true], [149, 17, true], [148, 17, false], [153, 16, false], [153, null, false], [159, 17, false]]) {
        on(v, os);
        assert.equal(await d.pickKnownLost(), known, `크롬 ${v}, 안드로이드 ${os}`);
      }
      assert.equal(d.chromeIsOld(), false, '159');
    } finally {
      globalThis.localStorage = before.localStorage;
      globalThis.document = before.document;
    }
  });
});

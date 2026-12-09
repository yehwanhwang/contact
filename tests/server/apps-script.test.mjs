// 구글 Apps Script 쪽(apps-script/Code.gs): 시트 저장, 캐시, 잠금, 카카오 로그인, 웹 앱 입구.
// 진짜 Apps Script 대신 tests/harness/gas.mjs 의 흉내 안에서 Code.gs 를 그대로 돌린다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGas } from '../harness/gas.mjs';
import { bundle } from '../../server/build.mjs';

const SITE = 'https://family.example/sos/';

/** 카카오 흉내: code → 사용자 */
function kakao() {
  const codes = new Map();
  const calls = [];
  const fetch = (url, opts) => {
    calls.push(url);
    if (url === 'https://kauth.kakao.com/oauth/token') {
      const p = opts.payload;
      const user = codes.get(p.code);
      if (p.client_secret !== 'secret') return { code: 401, body: { error: 'invalid_client', error_code: 'KOE010' } };
      if (opts.method !== 'post' || !user || p.client_id !== 'rest-key' || p.redirect_uri !== SITE) return { code: 400, body: { error: 'invalid_grant', error_code: 'KOE320' } };
      codes.delete(p.code); // 카카오의 code 는 한 번만 쓴다
      return { code: 200, body: { access_token: `at-${user.id}`, token_type: 'bearer' } };
    }
    if (url === 'https://kapi.kakao.com/v2/user/me') {
      const id = /^Bearer at-(\d+)$/.exec(opts.headers?.Authorization || '')?.[1];
      if (!id) return { code: 401, body: {} };
      const user = [...users.values()].find((u) => String(u.id) === id);
      return { code: 200, body: { id: Number(id), kakao_account: { profile: { nickname: user.nickname } } } };
    }
    return { code: 404, body: '' };
  };
  const users = new Map();
  let n = 0;
  return {
    fetch, calls,
    /** 카카오 로그인 화면을 지나 돌아온 code */
    code(nickname) {
      if (!users.has(nickname)) users.set(nickname, { id: 9000 + ++n, nickname });
      const code = `code_${n}_${Math.random().toString(36).slice(2, 10)}`;
      codes.set(code, users.get(nickname));
      return code;
    },
  };
}

function setup() {
  const k = kakao();
  const gas = createGas({ props: { KAKAO_REST_KEY: 'rest-key', KAKAO_CLIENT_SECRET: 'secret', SITE_URL: SITE }, fetch: k.fetch });
  gas.run('setup');
  const ok = (body) => {
    const r = gas.post(body);
    assert.equal(r.ok, true, `${body.fn}: ${r.error}`);
    return r.data;
  };
  const err = (body) => {
    const r = gas.post(body);
    assert.equal(r.ok, false, `${body.fn} 이 실패해야 한다`);
    return r.error;
  };
  const login = (nickname) => ok({ fn: 'login', p: { code: k.code(nickname), redirect_uri: SITE } }).token;
  const person = (name) => {
    const token = login(name);
    ok({ fn: 'account_create', p: { name }, token });
    return token;
  };
  return { gas, k, ok, err, login, person };
}

test('붙여 넣을 Code.gs 는 server/ 의 원본과 같다(node server/build.mjs 로 다시 만든다)', () => {
  assert.equal(readFileSync(new URL('../../apps-script/Code.gs', import.meta.url), 'utf8'), bundle());
  assert.deepEqual(
    JSON.parse(readFileSync(new URL('../../apps-script/appsscript.json', import.meta.url), 'utf8')),
    JSON.parse(readFileSync(new URL('../../server/appsscript.json', import.meta.url), 'utf8')),
  );
  const manifest = JSON.parse(readFileSync(new URL('../../server/appsscript.json', import.meta.url), 'utf8'));
  assert.equal(manifest.timeZone, 'Asia/Seoul');
  assert.deepEqual(manifest.webapp, { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });
  assert.equal(manifest.dependencies.enabledAdvancedServices[0].serviceId, 'sheets');
});

test('처음 설정: 탭과 칸 이름을 만들고, 모든 칸을 글자 서식으로, 명절 날짜를 넣고, 시트 id 를 속성에 적는다', () => {
  const { gas } = setup();
  const names = ['users', 'sessions', 'people', 'contacts', 'circles', 'members', 'invites', 'requests', 'events', 'holidays', 'meta'];
  for (const name of names) {
    const sheet = gas.book.getSheetByName(name);
    assert.ok(sheet, name);
    assert.deepEqual(sheet.getDataRange().getValues()[0].slice(0, 2), sheet.cells[0].slice(0, 2));
    assert.ok(sheet.formats.some((f) => f.f === '@' && f.row === 1 && f.col === 1), `${name} 글자 서식`);
    assert.equal(sheet.frozen, 1);
  }
  assert.deepEqual(gas.book.getSheetByName('people').cells[0], ['id', 'user_id', 'name', 'checked_at', 'prepared_at', 'created_at', 'updated_at', 'phone']);
  assert.equal(gas.read().holidays.length, 12);
  assert.equal(gas.properties.getProperty('SHEET_ID'), gas.book.getId());
  assert.match(gas.book.toasts.at(-1), /탭 준비 완료/);
  // 두 번 실행해도 그대로
  gas.run('setup');
  assert.equal(gas.read().holidays.length, 12);
  gas.run('onOpen');
  assert.deepEqual(gas.menus[0].items.map((x) => x[1]), ['setup', 'checkSetup', 'clearCache']);
});

test('카카오 로그인: code 를 카카오에 확인해 로그인 토큰을 주고, 카카오 토큰과 로그인 토큰은 시트에 남지 않는다', () => {
  const { gas, k, ok, err, login } = setup();
  const token = login('김영숙');
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(ok({ fn: 'home', token }), { exists: false, suggested_name: '김영숙' });
  assert.deepEqual(k.calls, ['https://kauth.kakao.com/oauth/token', 'https://kapi.kakao.com/v2/user/me']);
  const sheet = JSON.stringify(gas.book.sheets.map((s) => s.cells));
  assert.equal(sheet.includes(token), false);
  assert.equal(sheet.includes('at-'), false);
  assert.match(sheet, /kakao:9001/);

  // 틀린 code, 다른 주소, 이미 쓴 code
  assert.equal(err({ fn: 'login', p: { code: 'wrong-code-123', redirect_uri: SITE } }), 'login_failed');
  assert.equal(err({ fn: 'login', p: { code: k.code('김영숙'), redirect_uri: 'https://evil.example/' } }), 'login_failed');
  assert.equal(err({ fn: 'login', p: { code: '<script>', redirect_uri: SITE } }), 'login_failed');
  const code = k.code('김영숙');
  ok({ fn: 'login', p: { code, redirect_uri: SITE } });
  assert.equal(err({ fn: 'login', p: { code, redirect_uri: SITE } }), 'login_failed');

  // 로그아웃은 그 기기만
  const other = login('김영숙');
  ok({ fn: 'logout', token: other });
  assert.equal(err({ fn: 'home', token: other }), 'not_authenticated');
  assert.equal(ok({ fn: 'home', token }).exists, false);

  // 카카오가 거절한 까닭(KOE 코드)은 운영자가 실행 기록에서 본다. code 와 사용자 정보는 남기지 않는다.
  const warned = gas.logs.filter((l) => l[0] === 'warn').map((l) => l[1]);
  assert.equal(warned.length, 3, warned.join('\n'));
  assert.ok(warned.filter((l) => l.startsWith('카카오')).every((l) => /^카카오 토큰 받기 실패: HTTP 400 KOE320/.test(l)));
  assert.ok(warned.some((l) => l === `앱이 보낸 주소(https://evil.example/)가 스크립트 속성 SITE_URL(${SITE})과 달라요`));
  gas.properties.setProperty('KAKAO_CLIENT_SECRET', 'wrong');
  assert.equal(err({ fn: 'login', p: { code: k.code('김영숙'), redirect_uri: SITE } }), 'login_failed');
  assert.match(gas.logs.at(-1)[1], /^카카오 토큰 받기 실패: HTTP 401 KOE010 invalid_client$/);
  assert.equal(JSON.stringify(gas.logs).includes('code_'), false);
  gas.properties.setProperty('KAKAO_CLIENT_SECRET', 'secret');

  // 카카오 키가 없으면 설정이 덜 됐다고 알린다
  gas.properties.deleteProperty('KAKAO_REST_KEY');
  assert.equal(err({ fn: 'login', p: { code: k.code('김영숙'), redirect_uri: SITE } }), 'not_configured');
});

test('시트에는 받은 글자 그대로 들어간다: 0으로 시작하는 번호, =로 시작하는 이름, 줄어든 표', () => {
  const { gas, ok, person } = setup();
  const me = person('=HYPERLINK("x")');
  ok({ fn: 'contacts_add', p: { items: [{ name: '+82 삼촌', phone: '01012345678', tag: '=1+1' }, { name: '대표', phone: '0212345678' }] }, token: me });
  const rows = gas.book.getSheetByName('contacts').cells.slice(1).filter((r) => r.some(Boolean));
  assert.deepEqual(rows.map((r) => [r[2], r[3], r[4]]), [['+82 삼촌', '01012345678', '=1+1'], ['대표', '0212345678', '']]);
  assert.equal(gas.book.getSheetByName('people').cells[1][2], '=HYPERLINK("x")');
  const home = ok({ fn: 'home', token: me });
  assert.equal(home.me.name, '=HYPERLINK("x")');

  // 하나 빼면 시트에서도 그 줄이 사라진다(옛 줄이 남지 않는다)
  const list = ok({ fn: 'person_get', p: { id: home.me.id }, token: me }).contacts;
  ok({ fn: 'contact_remove', p: { id: list[0].id }, token: me });
  assert.deepEqual(gas.read().contacts.map((x) => x.name), ['대표']);
  assert.equal(gas.book.getSheetByName('contacts').getDataRange().getValues().length, 2);
});

test('읽기만 하는 요청은 잠그지 않고 캐시에서 읽고, 바꾸는 요청은 잠근 채로 시트에서 새로 읽어 바뀐 탭만 쓴다', () => {
  const { gas, ok, person } = setup();
  const me = person('나');
  const reads = gas.stats.reads;
  const locks = gas.stats.locks;
  const writes = gas.stats.writes;
  for (let i = 0; i < 5; i++) ok({ fn: 'home', token: me });
  assert.equal(gas.stats.reads, reads, '첫 화면은 캐시에서');
  assert.equal(gas.stats.locks, locks, '첫 화면은 잠그지 않는다');
  assert.equal(gas.stats.writes, writes, '첫 화면은 쓰지 않는다');

  const inv = ok({ fn: 'invite_create', token: me });
  assert.equal(gas.stats.writes, writes + 1, '쓰기는 API 한 번');
  assert.equal(gas.stats.locks, locks + 1);
  // 링크 미리 보기(로그인 없이)도 캐시에서
  const r2 = gas.stats.reads;
  assert.equal(ok({ fn: 'invite_peek', p: { token: inv.token } }).from, '나');
  assert.equal(gas.stats.reads, r2);

  // 캐시가 사라지면 잠근 채로 시트에서 읽어 다시 채운다
  gas.cache.evict();
  assert.equal(ok({ fn: 'home', token: me }).me.name, '나');
  assert.ok(gas.stats.reads > r2);
  const r3 = gas.stats.reads;
  ok({ fn: 'home', token: me });
  assert.equal(gas.stats.reads, r3);
});

test('주인이 시트를 손으로 고치면 캐시가 비워져 앱이 고친 내용을 본다', () => {
  const { gas, ok, person } = setup();
  const me = person('손');
  assert.equal(ok({ fn: 'home', token: me }).me.name, '손');
  // 시트에서 이름 칸을 직접 고치고(onEdit 단순 트리거가 돈다)
  const sheet = gas.book.getSheetByName('people');
  sheet.cells[1][2] = '손으로 고침';
  gas.run('onEdit', { range: null });
  assert.equal(ok({ fn: 'home', token: me }).me.name, '손으로 고침');
  // 메뉴의 캐시 비우기도 같다
  sheet.cells[1][2] = '또 고침';
  gas.run('clearCache');
  assert.equal(ok({ fn: 'home', token: me }).me.name, '또 고침');
});

test('표가 커져도(100KB 넘는 캐시, 1,000줄 넘는 탭) 나눠 담고 시트를 늘려 쓴다', () => {
  const { gas, ok, person } = setup();
  for (let p = 0; p < 52; p++) {
    const t = person(`사람${p}`);
    const items = Array.from({ length: 20 }, (_, i) => ({ name: `연락처 ${p}-${i} 아주 긴 이름을 가진 분`, phone: `010${String(p * 100 + i).padStart(8, '0')}`, tag: '교회' }));
    ok({ fn: 'contacts_add', p: { items }, token: t });
  }
  assert.equal(gas.read().contacts.length, 1040);
  assert.ok(gas.book.getSheetByName('contacts').getMaxRows() >= 1041);
  const meta = JSON.parse(gas.cache.get('famsos:db'));
  assert.ok(meta.n >= 2, `캐시 조각 ${meta.n}개`);
  const t = person('마지막');
  const reads = gas.stats.reads;
  assert.equal(ok({ fn: 'home', token: t }).me.name, '마지막');
  assert.equal(gas.stats.reads, reads, '마지막 사람의 첫 화면은 캐시에서');
});

test('실패한 요청은 시트를 바꾸지 않고, 모르는 요청과 깨진 본문은 거절한다. 오류 기록에 요청 내용을 남기지 않는다', () => {
  const { gas, ok, err, person } = setup();
  const me = person('실패');
  const before = gas.read();
  assert.equal(err({ fn: 'contacts_add', p: { items: [{ name: '맞음', phone: '01011112222' }, { name: '틀림', phone: '1' }] }, token: me }), 'bad_phone');
  assert.deepEqual(gas.read(), before);
  assert.equal(err({ fn: 'nope', token: me }), 'bad_request:fn');
  assert.equal(gas.post('{ 깨진').error, 'bad_request:json');
  assert.equal(err({ fn: 'home' }), 'not_authenticated');
  assert.deepEqual(ok({ fn: 'ping' }), { ok: true });

  // 예상하지 못한 오류: 'server_error' 만 돌려주고, 기록에는 오류만(요청 내용 없이)
  gas.context.FamsosStore.read = () => {
    throw new Error('시트를 읽지 못함');
  };
  assert.equal(err({ fn: 'home', token: me, p: { secret: '010-9999-0000' } }), 'server_error');
  const logged = gas.logs.filter((l) => l[0] === 'error').map((l) => l[1]).join('\n');
  assert.match(logged, /시트를 읽지 못함/);
  assert.equal(logged.includes('010-9999-0000'), false);
  assert.equal(logged.includes(me), false);
});

test('가족 예시를 웹 앱 입구로 끝까지: 받아 준 사람끼리만 보이고 시트의 표가 그대로 맞는다', () => {
  const { gas, ok, err, person } = setup();
  const me = person('황예환');
  const mom = person('김영숙');
  const uncle = person('김동수');
  const inv = ok({ fn: 'invite_create', token: me });
  assert.deepEqual(ok({ fn: 'invite_knock', p: { token: inv.token }, token: mom }), { status: 'pending' });
  const r = ok({ fn: 'home', token: me }).requests[0];
  ok({ fn: 'request_answer', p: { id: r.id, answer: 'together' }, token: me });
  // 엄마가 넘긴 링크를 외삼촌이 누른다. 엄마는 받아 줄 수 없다
  ok({ fn: 'invite_knock', p: { token: inv.token }, token: uncle });
  const ask = ok({ fn: 'home', token: me }).requests[0];
  assert.deepEqual(ask.with, ['김영숙']);
  assert.equal(err({ fn: 'request_answer', p: { id: ask.id, answer: 'together' }, token: mom }), 'not_found');
  ok({ fn: 'request_answer', p: { id: ask.id, answer: 'no' }, token: me });
  assert.deepEqual(ok({ fn: 'home', token: mom }).people.map((p) => p.name), ['황예환']);
  assert.deepEqual(ok({ fn: 'home', token: uncle }).people, []);
  const db = gas.read();
  assert.equal(db.circles.length, 1);
  assert.equal(db.members.length, 2);
  assert.deepEqual(db.requests.map((x) => x.answer).sort(), ['no', 'together']);
  // 캐시를 비우고 시트만으로 읽어도 같다
  gas.cache.evict();
  assert.deepEqual(ok({ fn: 'home', token: mom }).people.map((p) => p.name), ['황예환']);
});

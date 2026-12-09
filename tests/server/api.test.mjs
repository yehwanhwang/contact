// 서버 규칙(server/core.js). 사람마다 다른 로그인으로 부른다.
// 가장 중요한 것: 연결되지 않은 사람의 목록은 어떤 함수로도 보이지 않고,
// 링크가 다른 사람에게 넘어가도 링크를 만든 사람이 받아 주지 않으면 아무것도 볼 수 없다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { w, rpc, rpcFail, person, link, knock, requestOf, join, pair, group, sees, add, get, c } from './helpers.mjs';

const kstToday = (plus = 0) => new Date(Date.now() + 9 * w.HOUR + plus * w.DAY).toISOString().slice(0, 10);
const userOf = (token) => w.db.sessions.find((s) => s.token_hash === w.tokenHash(token))?.user_id;

test('이름을 정하기 전에는 카카오 닉네임을 제안하고, account_create 는 두 번 불려도 하나만 만든다', () => {
  const uid = w.createUser('김영숙');
  assert.deepEqual(rpc(uid, 'home'), { exists: false, suggested_name: '김영숙' });
  assert.equal(rpcFail(uid, 'person_get', { id: uid }), 'no_account');

  const first = rpc(uid, 'account_create', { name: '  김영숙\t ' });
  const again = rpc(uid, 'account_create', { name: '다른 이름' });
  assert.equal(first.id, again.id);
  const home = rpc(uid, 'home');
  assert.equal(home.exists, true);
  assert.deepEqual(home.me, {
    id: first.id, name: '김영숙', phone: null, count: 0, prepared: false,
    checked: { at: null, season: null, stale: true },
  });
  assert.deepEqual([home.people, home.requests, home.waiting, home.open_links], [[], [], [], 0]);
  // 닉네임은 다듬어서 20자까지만 제안한다
  assert.equal(rpc(w.createUser('‮긴​닉네임'.padEnd(30, '가')), 'home').suggested_name, '긴 닉네임가가가가가가가가가가가가가가가');
});

test('이름 검사: 비었거나 길면 거절하고, 제어 문자와 보이지 않는 방향 문자는 지운다', () => {
  const uid = w.createUser('이름검사');
  assert.equal(rpcFail(uid, 'account_create', { name: '   ' }), 'name_required');
  assert.equal(rpcFail(uid, 'account_create', {}), 'name_required');
  assert.equal(rpcFail(uid, 'account_create', { name: '가'.repeat(21) }), 'name_too_long');
  rpc(uid, 'account_create', { name: '‮황​예환\n' });
  assert.equal(rpc(uid, 'home').me.name, '황 예환');
  rpc(uid, 'me_update', { name: '황예환' });
  assert.equal(rpc(uid, 'home').me.name, '황예환');
  assert.equal(rpcFail(uid, 'me_update', { name: '' }), 'name_required');
});

test('가족 예시: 엄마와 아빠는 서로 못 보고, 처가는 아내의 링크 하나로 셋이 서로 본다(기획서의 표 그대로)', () => {
  const me = person('나');
  const mom = person('엄마');
  const dad = person('아빠');
  const wife = person('아내');
  const fil = person('장인어른');
  const mil = person('장모님');

  pair(me, mom); // 엄마에게 링크 하나
  pair(me, dad); // 아빠에게는 새 링크
  pair(me, wife);
  group(wife, [fil, mil]); // 아내가 처가 단톡방에 링크 하나

  assert.deepEqual(sees(me), ['아내', '아빠', '엄마']);
  assert.deepEqual(sees(mom), ['나']);
  assert.deepEqual(sees(dad), ['나']);
  assert.deepEqual(sees(wife), ['나', '장모님', '장인어른']);
  assert.deepEqual(sees(fil), ['아내', '장모님']);
  assert.deepEqual(sees(mil), ['아내', '장인어른']);

  // 연결의 연결은 어떤 함수로도 닿지 않는다
  add(dad, [c('박철수', '01011112222', '회사')]);
  assert.equal(rpcFail(mom.uid, 'person_get', { id: dad.id }), 'not_found');
  assert.equal(rpcFail(fil.uid, 'person_get', { id: me.id }), 'not_found');
  assert.equal(rpcFail(me.uid, 'person_get', { id: mil.id }), 'not_found');
});

test('엄마가 내 링크를 외삼촌에게 넘겨도, 내가 받아 주지 않으면 외삼촌은 아무것도 못 보고 엄마도 대신 받아 줄 수 없다', () => {
  const me = person('예환');
  const mom = person('영숙');
  const uncle = person('동수');
  const inv = link(me);
  join(mom, inv);

  // 같은 링크를 외삼촌이 누른다
  assert.deepEqual(knock(uncle, inv), { status: 'pending' });
  assert.deepEqual(sees(uncle), []);
  const r = requestOf(inv, uncle);
  assert.deepEqual(r.with, ['영숙'], '받으면 누구와 서로 보게 되는지 알려 준다');
  assert.equal(r.connected, false);
  // 엄마에게는 요청이 보이지 않고, 답할 수도 없다
  assert.deepEqual(rpc(mom.uid, 'home').requests, []);
  assert.equal(rpcFail(mom.uid, 'request_answer', { id: r.id, answer: 'together' }), 'not_found');
  // 외삼촌 화면에는 기다리는 중이 보인다
  assert.deepEqual(rpc(uncle.uid, 'home').waiting.map((x) => [x.from, x.status]), [['예환', 'pending']]);

  rpc(me.uid, 'request_answer', { id: r.id, answer: 'no' });
  assert.deepEqual(sees(uncle), []);
  assert.deepEqual(sees(mom), ['예환']);
  assert.deepEqual(rpc(uncle.uid, 'home').waiting.map((x) => x.status), ['no']);
  // 다시 눌러도 받지 않은 그대로다
  assert.deepEqual(knock(uncle, inv), { status: 'no' });
  assert.equal(rpc(uncle.uid, 'invite_peek', { token: inv.token }).request, 'no');
  // 이미 답한 요청에는 다시 답할 수 없다
  assert.equal(rpcFail(me.uid, 'request_answer', { id: r.id, answer: 'together' }), 'request_gone');
});

test('받아 주기: 함께 보기는 같은 링크로 들어온 사람끼리, 나하고만 보기는 둘이서. 이미 서로 보면 나하고만 보기는 그대로 둔다', () => {
  const me = person('나2');
  const mom = person('엄마2');
  const dad = person('아빠2');
  const wife = person('아내2');
  const inv = link(me);

  // 처음 받아 줄 때는 함께 볼 사람이 없다
  knock(mom, inv);
  assert.deepEqual(requestOf(inv, mom).with, []);
  join(mom, inv, 'together');

  // 실수로 같은 링크를 아빠에게도 보냈다: 나하고만 보기
  join(dad, inv, 'alone');
  assert.deepEqual(sees(mom), ['나2']);
  assert.deepEqual(sees(dad), ['나2']);
  assert.deepEqual(sees(me), ['아빠2', '엄마2']);

  // 이미 나와 연결된 아내가 이 링크를 눌렀다: 나하고만 보기는 할 일이 없다
  pair(me, wife);
  knock(wife, inv);
  const r = requestOf(inv, wife);
  assert.equal(r.connected, true);
  rpc(me.uid, 'request_answer', { id: r.id, answer: 'alone' });
  assert.deepEqual(sees(wife), ['나2']);

  // 이미 같은 연결에 있는 사람이 링크를 다시 누르면 기다리지 않고 바로 들어온다
  assert.deepEqual(knock(mom, inv), { status: 'already' });
  assert.equal(rpc(mom.uid, 'invite_peek', { token: inv.token }).already, true);
  // 아빠는 '나하고만'으로 들어왔지만, 이미 답을 받은 링크라 다시 누르면 바로 들어온다
  assert.deepEqual(knock(dad, inv), { status: 'already' });
});

test('내 목록은 나만 고치고, 가족은 본다. 본 기록은 한 시간에 한 번 남고 목록 주인만 읽는다', () => {
  const me = person('주인');
  const mom = person('본사람');
  pair(me, mom);
  add(me, [c('김순덕', '01012345678', '교회')]);
  const contact = get(me, me).contacts[0];
  assert.deepEqual(contact, { id: contact.id, name: '김순덕', phone: '01012345678', tag: '교회' });

  // 가족은 넣거나 고치거나 뺄 수 없다(남의 목록을 가리킬 방법도 없다)
  add(mom, [c('엄마 친구', '01055556666')]);
  assert.deepEqual(get(mom, me).contacts.map((x) => x.name), ['김순덕']);
  assert.equal(rpcFail(mom.uid, 'contact_update', { id: contact.id, name: '바꿈', phone: '01012345678' }), 'not_found');
  assert.equal(rpcFail(mom.uid, 'contact_remove', { id: contact.id }), 'not_found');

  // 본 기록: 가족이 보면 남고, 한 시간 안에 다시 보면 하나만, 주인에게만 보인다
  const seen = get(mom, me);
  get(mom, me);
  assert.equal(seen.log, null);
  assert.equal(seen.is_me, false);
  assert.deepEqual(get(me, me).log.map((e) => e.actor), ['본사람']);
  w.edit((db) => db.events.forEach((e) => (e.created_at = w.ago(2 * w.HOUR))));
  get(mom, me);
  assert.equal(get(me, me).log.length, 2);
  // 내가 내 목록을 본 것은 남지 않는다
  assert.equal(get(me, me).log.length, 2);
});

test('본 기록은 목록마다 마지막 30개만 남는다', () => {
  const me = person('기록많음');
  const mom = person('기록가족');
  pair(me, mom);
  for (let i = 0; i < 33; i++) {
    w.edit((db) => db.events.forEach((e) => (e.created_at = w.ago(2 * w.HOUR))));
    get(mom, me);
  }
  assert.equal(get(me, me).log.length, 30);
  assert.equal(w.db.events.filter((e) => e.person_id === me.id).length, 30);
});

test('확인한 날: 넣고 고치고 빼거나 "그대로예요"를 누르면 오늘이 되고, 명절 점검 기간이면 "2026년 추석"으로 보인다', () => {
  const me = person('확인');
  const mom = person('확인가족');
  pair(me, mom);
  assert.equal(get(mom, me).checked.at, null);
  add(me, [c('김순덕', '01012345678')]);
  const after = get(mom, me).checked;
  assert.ok(after.at && !after.stale);

  // 2026년 추석(9월 24~26일) 앞뒤 일주일 안에 확인했다면
  const set = (at) => w.edit((db) => (db.people.find((p) => p.id === me.id).checked_at = at));
  set('2026-10-02T11:00:00.000Z'); // 한국 시각 10월 2일 저녁 8시
  assert.deepEqual(get(mom, me).checked, { at: '2026-10-02T11:00:00.000Z', season: '2026년 추석', stale: false });
  set('2026-10-04T00:00:00.000Z'); // 한국 시각 10월 4일 아침 9시
  assert.equal(get(mom, me).checked.season, null, '연휴 끝 + 7일을 넘으면 명절로 치지 않는다');
  // 300일이 지나면 오래됐다
  set(w.ago(301 * w.DAY));
  assert.equal(rpc(mom.uid, 'home').people[0].checked.stale, true);
  // 그대로예요
  assert.equal(rpc(me.uid, 'check_done').checked.stale, false);
  assert.equal(rpc(mom.uid, 'home').people[0].checked.stale, false);
});

test('링크: 7일이 지나거나 거두면 닫히고, 내 링크는 내가 못 누르고, 거두면 기다리던 사람도 지워진다', () => {
  const me = person('링크');
  const other = person('누른사람');
  const late = person('늦은사람');
  const inv = link(me);
  assert.deepEqual(rpc(null, 'invite_peek', { token: inv.token }), { status: 'open', from: '링크', expires_at: inv.expires_at });
  assert.equal(rpcFail(me.uid, 'invite_knock', { token: inv.token }), 'own_invite');
  assert.equal(rpc(me.uid, 'invite_peek', { token: inv.token }).mine, true);

  knock(other, inv);
  assert.equal(rpc(me.uid, 'connections').links[0].waiting, 1);
  rpc(me.uid, 'invite_revoke', { id: inv.id });
  assert.deepEqual(rpc(me.uid, 'home').requests, []);
  assert.deepEqual(rpc(other.uid, 'home').waiting, []);
  assert.equal(rpcFail(late.uid, 'invite_knock', { token: inv.token }), 'invite_gone');
  assert.equal(rpc(null, 'invite_peek', { token: inv.token }).status, 'gone');

  const inv2 = link(me);
  w.edit((db) => (db.invites.find((v) => v.id === inv2.id).expires_at = w.ago(60_000)));
  assert.equal(rpcFail(late.uid, 'invite_knock', { token: inv2.token }), 'invite_expired');
  assert.deepEqual(rpc(null, 'invite_peek', { token: inv2.token }), { status: 'expired' });
  assert.equal(rpc(null, 'invite_peek', { token: 'x' }).status, 'gone');
  assert.equal(rpcFail(late.uid, 'invite_knock', { token: 'x' }), 'bad_request:token');
});

test('기다림은 7일: 지나면 답할 수 없고, 링크가 아직 열려 있으면 다시 누를 수 있다', () => {
  const me = person('칠일');
  const mom = person('칠일가족');
  const inv = link(me);
  knock(mom, inv);
  const r = requestOf(inv, mom);
  w.edit((db) => db.requests.forEach((x) => (x.created_at = w.ago(8 * w.DAY))));
  assert.deepEqual(rpc(me.uid, 'home').requests, []);
  assert.deepEqual(rpc(mom.uid, 'home').waiting, []);
  assert.equal(rpc(mom.uid, 'invite_peek', { token: inv.token }).request, 'expired');
  assert.equal(rpcFail(me.uid, 'request_answer', { id: r.id, answer: 'together' }), 'request_gone');
  assert.deepEqual(knock(mom, inv), { status: 'pending' });
  join(mom, inv);
  assert.deepEqual(sees(mom), ['칠일']);
});

test('닫힌 링크를 다시 누른 사람: 이미 들어와 있으면 already, 내가 만든 링크면 mine 을 알려 준다', () => {
  const me = person('다시');
  const mom = person('다시엄마');
  const stranger = person('모르는사람');
  const inv = link(me);
  join(mom, inv);
  w.edit((db) => (db.invites.find((v) => v.id === inv.id).expires_at = w.ago(w.DAY)));
  assert.deepEqual(rpc(mom.uid, 'invite_peek', { token: inv.token }), { status: 'expired', mine: false, already: true, request: null });
  assert.deepEqual(rpc(me.uid, 'invite_peek', { token: inv.token }), { status: 'expired', mine: true, already: false, request: null });
  assert.deepEqual(rpc(stranger.uid, 'invite_peek', { token: inv.token }), { status: 'expired', mine: false, already: false, request: null });
});

test('연결: 받아 준 사람은 더 초대하고 내보낼 수 있고, 나가면 다음 사람이 이어받고, 두 사람보다 적으면 없어진다', () => {
  const wife = person('아내3');
  const fil = person('장인3');
  const mil = person('장모3');
  const sis = person('처제3');
  const inv = group(wife, [fil, mil]);
  const circle = rpc(wife.uid, 'connections').circles[0];
  assert.equal(circle.owner, true);
  assert.deepEqual(circle.members.map((m) => m.name), ['아내3', '장인3', '장모3']);
  assert.equal(circle.link.id, inv.id, '이 연결로 들어오는 링크');

  // 더 초대하기: 새 링크를 내면 앞 링크는 닫힌다. 다른 사람은 낼 수 없다
  assert.equal(rpcFail(fil.uid, 'invite_create', { circle_id: circle.id }), 'not_owner');
  const more = link(wife, circle.id);
  assert.equal(rpc(null, 'invite_peek', { token: inv.token }).status, 'gone');
  knock(sis, more);
  assert.deepEqual(requestOf(more, sis).with, ['장인3', '장모3']);
  join(sis, more);
  assert.deepEqual(sees(fil), ['아내3', '장모3', '처제3']);

  // 내보내기
  assert.equal(rpcFail(fil.uid, 'circle_remove', { id: circle.id, person_id: sis.id }), 'not_owner');
  assert.equal(rpcFail(wife.uid, 'circle_remove', { id: circle.id, person_id: wife.id }), 'use_leave');
  rpc(wife.uid, 'circle_remove', { id: circle.id, person_id: sis.id });
  assert.deepEqual(sees(sis), []);

  // 받아 준 사람이 나가면 먼저 들어온 사람이 이어받는다
  rpc(wife.uid, 'circle_leave', { id: circle.id });
  const left = rpc(fil.uid, 'connections').circles[0];
  assert.equal(left.owner, true);
  assert.deepEqual(sees(fil), ['장모3']);
  // 둘만 남았다가 하나가 나가면 연결이 없어진다
  rpc(mil.uid, 'circle_leave', { id: circle.id });
  assert.deepEqual(rpc(fil.uid, 'connections').circles, []);
  assert.equal(w.db.circles.some((x) => x.id === circle.id), false);
  assert.equal(w.db.members.some((x) => x.circle_id === circle.id), false);
});

test('연결이 없어진 뒤 같은 링크로 받아 주면 새 연결이 생긴다', () => {
  const me = person('새연결');
  const a = person('새연결가');
  const b = person('새연결나');
  const inv = link(me);
  join(a, inv);
  const circleId = rpc(me.uid, 'connections').circles[0].id;
  rpc(a.uid, 'circle_leave', { id: circleId });
  knock(b, inv);
  assert.deepEqual(requestOf(inv, b).with, []);
  join(b, inv);
  assert.deepEqual(sees(b), ['새연결']);
  assert.deepEqual(sees(a), []);
});

test('연락처 검사: 번호 형식, 같은 번호는 건너뛰기, 20명 한도, 고칠 때 번호 겹침, 실패하면 하나도 넣지 않는다', () => {
  const a = person('검사');
  const bad = [c('', '01012345678'), c('이름', '010-1234-5678'), c('이름', '12345'), c('이름', 1012345678), c('가'.repeat(31), '01012345678')];
  assert.deepEqual(bad.map((item) => rpcFail(a.uid, 'contacts_add', { items: [item] })), ['name_required', 'bad_phone', 'bad_phone', 'bad_phone', 'name_too_long']);
  assert.equal(rpcFail(a.uid, 'contacts_add', { items: [] }), 'bad_request:items');
  assert.equal(rpcFail(a.uid, 'contacts_add', { items: [c('이름', '01012345678', '가'.repeat(21))] }), 'bad_request:tag');
  // 둘째가 틀리면 첫째도 넣지 않는다(한 번에 넣거나, 하나도 넣지 않거나)
  assert.equal(rpcFail(a.uid, 'contacts_add', { items: [c('맞음', '01077778888'), c('틀림', '1')] }), 'bad_phone');
  assert.equal(get(a, a).contacts.length, 0);

  assert.deepEqual(add(a, [c('해외', '+14155550100'), c('대표', '15881234'), c('인터넷', '07012345678')]), { added: 3, skipped: 0 });
  assert.deepEqual(add(a, [c('해외 다시', '+14155550100'), c('새사람', '01011110000')]), { added: 1, skipped: 1 });
  assert.deepEqual(get(a, a).contacts.map((x) => x.name), ['해외', '대표', '인터넷', '새사람'], '넣은 순서대로');

  const list = get(a, a).contacts;
  assert.equal(rpcFail(a.uid, 'contact_update', { id: list[0].id, name: '해외', phone: list[1].phone }), 'duplicate_phone');
  rpc(a.uid, 'contact_update', { id: list[0].id, name: '미국 삼촌', phone: '+14155550100', tag: '친척' });
  assert.deepEqual(get(a, a).contacts[0], { id: list[0].id, name: '미국 삼촌', phone: '+14155550100', tag: '친척' });
  assert.equal(rpcFail(a.uid, 'contact_update', { id: 'x', name: '이름', phone: '01012345678' }), 'bad_request:id');

  const more = Array.from({ length: 16 }, (_, i) => c(`사람${i}`, `0101234${String(i).padStart(4, '0')}`));
  assert.deepEqual(add(a, more), { added: 16, skipped: 0 });
  assert.equal(get(a, a).contacts.length, 20);
  assert.equal(rpcFail(a.uid, 'contacts_add', { items: [c('하나 더', '01099990000')] }), 'too_many_contacts');
  rpc(a.uid, 'contact_remove', { id: list[1].id });
  assert.equal(get(a, a).contacts.length, 19);
  assert.equal(rpcFail(a.uid, 'contact_remove', { id: list[1].id }), 'not_found');
});

test('로그인하지 않으면 링크 미리 보기만 부를 수 있고, 모르는 함수와 끝난 로그인은 거절한다', () => {
  const a = person('직접접근');
  for (const fn of ['home', 'person_get', 'contacts_add', 'invite_knock', 'request_answer', 'connections', 'account_delete']) {
    assert.equal(rpcFail(null, fn, {}), 'not_authenticated', fn);
    assert.equal(rpcFail('A'.repeat(43), fn, {}), 'not_authenticated', fn);
  }
  assert.equal(rpc(null, 'invite_peek', { token: 'A'.repeat(43) }).status, 'gone');
  for (const fn of ['login', 'emptyDb', 'constructor', '__proto__', 'toString', '']) assert.equal(rpcFail(a.uid, fn, {}), 'bad_request:fn', fn);
  const fresh = w.createUser('아직');
  assert.equal(rpcFail(fresh, 'invite_create', {}), 'no_account');

  // 로그인은 1년. 끝나면 다시 카카오로 들어와야 한다
  w.edit((db) => (db.sessions.find((s) => s.token_hash === w.tokenHash(a.uid)).expires_at = w.ago(1000)));
  assert.equal(rpcFail(a.uid, 'home'), 'not_authenticated');
});

test('로그인: 토큰은 해시로만 남고, 쓰는 동안 1년씩 늘고, 로그아웃하면 그 기기만 끝난다', () => {
  const uid = w.createUser('로그인');
  rpc(uid, 'account_create', { name: '로그인' });
  const row = () => w.db.sessions.find((s) => s.token_hash === w.tokenHash(uid));
  assert.ok(row());
  assert.equal(JSON.stringify(w.db).includes(uid), false, '토큰 자체는 어디에도 남지 않는다');
  // 남은 기간이 335일보다 짧으면 쓰는 순간 다시 1년이 된다
  w.edit(() => (row().expires_at = new Date(Date.now() + 100 * w.DAY).toISOString()));
  rpc(uid, 'home');
  assert.ok(Date.parse(row().expires_at) > Date.now() + 360 * w.DAY);

  // 같은 카카오 계정의 다른 기기
  const kakaoId = row().user_id.slice('kakao:'.length);
  const other = w.core.login(w.db, { id: kakaoId, nickname: '로그인' }).token;
  assert.equal(rpc(other, 'home').me.name, '로그인');
  w.core.logout(w.db, other);
  assert.equal(rpcFail(other, 'home'), 'not_authenticated');
  assert.equal(rpc(uid, 'home').me.name, '로그인');
});

test('첫 화면의 점검 카드: 명절 앞뒤 일주일 동안 보이고, 그 기간에 확인했으면 checked', () => {
  const a = person('점검카드');
  // 오늘(테스트를 돌리는 날)은 명절 기간이 아닐 수 있어서, 명절 날짜를 오늘 둘레로 옮겨 본다
  w.edit((db) => db.holidays.push({ year: 2099, name: '설', starts: kstToday(3), ends: kstToday(5) }));
  const s = rpc(a.uid, 'home').season;
  assert.equal(s.name, '설');
  assert.equal(s.checked, false);
  rpc(a.uid, 'check_done');
  assert.equal(rpc(a.uid, 'home').season.checked, true);
  w.edit((db) => (db.holidays = db.holidays.filter((h) => h.year !== 2099)));
});

test('설정 화면은 내 연결과 아직 아무도 받아 주지 않은 링크만 돌려준다', () => {
  const me = person('설정');
  const mom = person('설정엄마');
  const other = person('남');
  pair(me, mom);
  pair(other, mom);
  const open = link(me);
  const conn = rpc(me.uid, 'connections');
  assert.deepEqual(conn.circles.map((x) => x.members.map((m) => m.name)), [['설정', '설정엄마']]);
  assert.deepEqual(conn.links.map((l) => l.id), [open.id]);
  assert.equal(conn.me.prepared, false);
  rpc(me.uid, 'me_update', { prepared: true });
  assert.equal(rpc(me.uid, 'connections').me.prepared, true);
  assert.equal(rpc(me.uid, 'home').me.prepared, true);
});

test('탈퇴: 내 것은 모두 지워지고, 연결은 남은 사람끼리 이어지거나 없어진다', () => {
  const me = person('탈퇴');
  const mom = person('탈퇴엄마');
  const a = person('탈퇴가');
  const b = person('탈퇴나');
  pair(me, mom);
  const inv = group(me, [a, b]);
  add(me, [c('김순덕', '01012345678')]);
  get(mom, me);
  get(me, mom); // 내가 엄마 목록을 본 기록은 엄마에게 '탈퇴'라는 이름으로 남는다
  const waiter = person('기다림');
  knock(waiter, link(me));
  const user = userOf(me.uid);

  assert.deepEqual(rpc(me.uid, 'account_delete', { confirm: 'delete' }), { ok: true, auth_deleted: true });
  assert.deepEqual(sees(mom), []);
  assert.deepEqual(sees(a), ['탈퇴나'], '남은 두 사람은 그대로 서로 본다');
  assert.equal(rpc(a.uid, 'connections').circles[0].owner || rpc(b.uid, 'connections').circles[0].owner, true, '먼저 들어온 사람이 이어받는다');
  assert.deepEqual(rpc(waiter.uid, 'home').waiting, []);
  assert.equal(rpc(null, 'invite_peek', { token: inv.token }).status, 'gone');
  const db = w.db;
  assert.equal(db.people.some((p) => p.id === me.id), false);
  assert.equal(db.contacts.some((k) => k.person_id === me.id), false);
  assert.equal(db.events.some((e) => e.person_id === me.id || e.actor_id === me.id), false);
  assert.equal(db.invites.some((v) => v.from_person === me.id), false);
  assert.equal(db.requests.some((r) => r.person_id === me.id), false);
  assert.equal(db.users.some((u) => u.id === user), false);
  assert.equal(db.sessions.some((s) => s.user_id === user), false);
  assert.deepEqual(rpc(mom.uid, 'person_get', { id: mom.id }).log.map((e) => e.actor), ['탈퇴']);
  assert.equal(rpcFail(me.uid, 'home'), 'not_authenticated');
});

test('한도: 열린 링크 10개, 링크 하나에 기다리는 사람 20명, 연결 하나에 20명', () => {
  const me = person('한도');
  for (let i = 0; i < 10; i++) link(me);
  assert.equal(rpcFail(me.uid, 'invite_create', {}), 'too_many_links');
  w.edit((db) => db.invites.forEach((v) => v.from_person === me.id && (v.revoked_at = new Date().toISOString())));

  const inv = link(me);
  const people = [];
  for (let i = 0; i < 21; i++) people.push(person(`문${i}`));
  for (const p of people.slice(0, 20)) knock(p, inv);
  assert.equal(rpcFail(people[20].uid, 'invite_knock', { token: inv.token }), 'too_many_knocks');

  // 연결 하나에 20명: 19명을 받아 주면 나까지 20명
  const reqs = rpc(me.uid, 'home').requests;
  for (const r of reqs.slice(0, 19)) rpc(me.uid, 'request_answer', { id: r.id, answer: 'together' });
  assert.equal(rpcFail(me.uid, 'request_answer', { id: reqs[19].id, answer: 'together' }), 'circle_full');
  rpc(me.uid, 'request_answer', { id: reqs[19].id, answer: 'alone' });
  assert.equal(sees(me).length, 20);
  assert.equal(rpcFail(me.uid, 'request_answer', { id: reqs[19].id, answer: 'maybe' }), 'bad_request:answer');
});

test('한도: 한 사람이 볼 수 있는 사람은 50명까지', () => {
  const hub = person('허브');
  let n = 0;
  for (const size of [19, 19, 12]) {
    const inv = link(hub);
    for (let i = 0; i < size; i++) join(person(`벗${n++}`), inv);
  }
  assert.equal(sees(hub).length, 50);
  const late = person('쉰한번째');
  const inv = link(hub);
  knock(late, inv);
  assert.equal(rpcFail(hub.uid, 'request_answer', { id: requestOf(inv, late).id, answer: 'together' }), 'too_many_people');
  assert.equal(rpcFail(hub.uid, 'request_answer', { id: requestOf(inv, late).id, answer: 'alone' }), 'too_many_people');
});

test('들어왔다가 나간 사람이 같은 링크를 다시 누르면 다시 물어보고, 나하고만 보기로 들어온 사람은 바로 들어온다', () => {
  const me = person('다시물음');
  const mom = person('다시물음엄마');
  const dad = person('다시물음아빠');
  const inv = link(me);
  join(mom, inv);
  join(dad, inv, 'alone');
  assert.equal(rpc(dad.uid, 'invite_peek', { token: inv.token }).already, true);
  assert.deepEqual(knock(dad, inv), { status: 'already' });

  const circleId = rpc(mom.uid, 'connections').circles[0].id;
  rpc(mom.uid, 'circle_leave', { id: circleId });
  assert.deepEqual(sees(mom), []);
  assert.equal(rpc(mom.uid, 'invite_peek', { token: inv.token }).already, false);
  assert.deepEqual(knock(mom, inv), { status: 'pending' });
  assert.equal(requestOf(inv, mom).name, '다시물음엄마');
});

test('링크 토큰은 해시로만 남는다', () => {
  const me = person('해시');
  const inv = link(me);
  assert.equal(JSON.stringify(w.db).includes(inv.token), false);
  assert.equal(w.db.invites.find((v) => v.id === inv.id).token_hash, w.tokenHash(inv.token));
});

test('연결된 가족은 따로 넣지 않아도 목록에 이름과 번호가 보인다. 보는 사람과 이미 넣은 번호는 빼고, 가족의 목록은 여전히 못 연다', () => {
  const me = person('가족나', '01055550001');
  const mom = person('가족엄마', '01055550002');
  const dad = person('가족아빠', '01055550003');
  const wife = person('가족아내'); // 번호를 아직 안 적었다
  pair(me, mom);
  pair(me, dad);
  pair(me, wife);

  const kin = (viewer, owner) => rpc(viewer.uid, 'person_get', { id: owner.id }).family.map((f) => [f.name, f.phone]);
  // 아내가 내 목록을 열면 엄마와 아빠가 보인다(아내 자신은 빠진다)
  assert.deepEqual(kin(wife, me), [['가족아빠', '01055550003'], ['가족엄마', '01055550002']]);
  // 엄마가 열면 아빠의 이름과 번호, 번호를 안 적은 아내는 이름만
  assert.deepEqual(kin(mom, me), [['가족아내', null], ['가족아빠', '01055550003']]);
  // 내 화면에서는 모두
  assert.deepEqual(kin(me, me).map((f) => f[0]), ['가족아내', '가족아빠', '가족엄마']);
  // 엄마의 목록을 내가 열면: 엄마와 연결된 사람은 나뿐이라 비어 있다
  assert.deepEqual(kin(me, mom), []);
  // 가족의 '목록'은 여전히 연결된 사람만 연다: 엄마는 아빠가 넣은 비상연락처를 못 본다
  add(dad, [c('아빠친구', '01055559999', '동창')]);
  assert.equal(rpcFail(mom.uid, 'person_get', { id: dad.id }), 'not_found');
  assert.equal(JSON.stringify(rpc(mom.uid, 'person_get', { id: me.id })).includes('아빠친구'), false);
  assert.equal(JSON.stringify(rpc(mom.uid, 'home')).includes('가족아빠'), false);

  // 내가 엄마 번호를 비상연락처에 이미 넣었으면 두 번 보이지 않는다
  add(me, [c('우리 엄마', '01055550002', '')]);
  assert.deepEqual(kin(wife, me), [['가족아빠', '01055550003']]);

  // 번호는 나중에 적거나 바꾼다. 틀린 번호는 받지 않는다
  assert.equal(rpc(wife.uid, 'home').me.phone, null);
  assert.equal(rpcFail(wife.uid, 'me_update', { phone: '12' }), 'bad_phone');
  rpc(wife.uid, 'me_update', { phone: '01055550004' });
  assert.equal(rpc(wife.uid, 'home').me.phone, '01055550004');
  assert.equal(rpc(wife.uid, 'connections').me.phone, '01055550004');
  assert.deepEqual(kin(mom, me), [['가족아내', '01055550004'], ['가족아빠', '01055550003']]);
  assert.equal(rpcFail(w.createUser('번호틀림'), 'account_create', { name: '번호틀림', phone: 'abc' }), 'bad_phone');
});

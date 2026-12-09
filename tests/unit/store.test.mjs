// 기기에 두는 사본(web/js/store.js): 무엇을 두고 언제 지우는지.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const disk = new Map();
globalThis.localStorage = {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => disk.set(k, String(v)),
  removeItem: (k) => disk.delete(k),
};
const api = await import('../../web/js/api.js');
const store = await import('../../web/js/store.js');

const ME = '11111111-1111-4111-8111-111111111111';
const MOM = '22222222-2222-4222-8222-222222222222';
const DAD = '33333333-3333-4333-8333-333333333333';
const home = (people) => ({ exists: true, me: { id: ME, name: '나', count: 1 }, people: people.map((id) => ({ id, name: id.slice(0, 2) })), requests: [], waiting: [] });
const list = (id, ...names) => ({ id, name: id.slice(0, 2), contacts: names.map((name, i) => ({ id: `c${i}`, name, phone: `0101111000${i}` })) });
const saved = () => JSON.parse(disk.get('famsos.cache') || 'null');

beforeEach(() => {
  delete globalThis.FAMSOS_CONFIG;
  store.wipe();
  disk.clear();
});

test('둔 것은 앱을 다시 열면 그대로 나온다. 본 적이 있는 목록만 둔다', () => {
  assert.equal(store.open(), null, '처음에는 아무것도 없다');
  store.putHome(home([MOM, DAD]));
  store.putDoc(`p:${MOM}`, list(MOM, '최명자'));
  assert.equal(store.fresh(`p:${MOM}`), true);
  assert.equal(store.fresh(`p:${DAD}`), false, '본 적이 없는 목록은 서버에서 읽는다');

  // 새로 연 탭
  const again = store.open();
  assert.deepEqual(again.people.map((p) => p.id), [MOM, DAD]);
  assert.equal(store.doc(`p:${MOM}`).contacts[0].name, '최명자');
  assert.equal(store.fresh(`p:${MOM}`), true, '기기에서 꺼낸 것은 바로 보여 줘도 된다(뒤에서 새로 읽는다)');
});

test('연결이 끊긴 사람의 목록은 첫 화면 정보에서 빠질 때 지운다. 설정의 사본은 그대로 둔다', () => {
  store.putHome(home([MOM, DAD]));
  store.putDoc(`p:${MOM}`, list(MOM, '최명자'));
  store.putDoc(`p:${DAD}`, list(DAD, '박사장'));
  store.putDoc(`p:${ME}`, list(ME, '김순덕'));
  store.putDoc('connections', { me: { id: ME } });
  store.putHome(home([MOM])); // 아빠와의 연결이 끊겼다
  assert.deepEqual(Object.keys(saved().docs).sort(), ['connections', `p:${ME}`, `p:${MOM}`].sort());
  assert.equal(store.doc(`p:${DAD}`), null);
});

test('30일 동안 다시 읽지 못한 목록은 꺼낼 때 버린다. 깨졌거나 판이 다른 사본도 버린다', () => {
  store.putHome(home([MOM, DAD]));
  store.putDoc(`p:${MOM}`, list(MOM, '최명자'));
  store.putDoc(`p:${DAD}`, list(DAD, '박사장'));
  const raw = saved();
  raw.docs[`p:${DAD}`].at = Date.now() - 31 * 24 * 60 * 60 * 1000;
  disk.set('famsos.cache', JSON.stringify(raw));
  store.open();
  assert.ok(store.doc(`p:${MOM}`));
  assert.equal(store.doc(`p:${DAD}`), null);

  disk.set('famsos.cache', '{"v":0,"home":{"exists":true},"docs":{}}');
  assert.equal(store.open(), null);
  disk.set('famsos.cache', '{깨진');
  assert.equal(store.open(), null);
});

test('사본을 직접 고치면(뒤에서 보낼 저장) 고친 횟수가 올라가고 기기에도 적힌다. 사본이 없어도 횟수는 올라간다', () => {
  store.putHome(home([MOM]));
  store.putDoc(`p:${ME}`, list(ME, '김순덕'));
  const before = store.revision();
  assert.equal(store.patchDoc(`p:${ME}`, (doc) => {
    doc.contacts.push({ id: null, name: '박영희', phone: '01022223333' });
  }), true);
  assert.deepEqual(saved().docs[`p:${ME}`].data.contacts.map((c) => c.name), ['김순덕', '박영희']);
  assert.equal(store.fresh(`p:${ME}`), true, '부른 쪽이 고쳐 둔 사본은 낡은 것이 아니다');
  assert.equal(store.patchDoc(`p:${MOM}`, () => {}), false);
  assert.equal(store.revision(), before + 2, '읽는 중이던 답이 이 고침을 모른 채 사본이 되지 않게');
});

test('사본이 모르는 저장을 한 뒤에는 낡은 것으로 친다(서버에서 새로 읽는다). 로그아웃하면 모두 지운다', async () => {
  store.putHome(home([MOM]));
  store.putDoc(`p:${MOM}`, list(MOM, '최명자'));
  // 로그인이 없으면 rpc 는 서버에 가지 않고 실패하지만, 쓰기 횟수는 그 전에 오르지 않는다
  await assert.rejects(api.rpc('me_update', { name: '새이름' }), /not_authenticated/);
  assert.equal(store.fresh(`p:${MOM}`), true);
  store.wipe();
  assert.equal(saved(), null);
  assert.equal(store.doc(`p:${MOM}`), null);
  assert.equal(store.open(), null);
});

test('미리 보기(DEMO)에서는 기기에 남기지 않는다', () => {
  globalThis.FAMSOS_CONFIG = { DEMO: true };
  store.putHome(home([MOM]));
  store.putDoc(`p:${MOM}`, list(MOM, '최명자'));
  assert.equal(saved(), null);
  assert.equal(store.doc(`p:${MOM}`).contacts[0].name, '최명자', '보는 동안에는 들고 있는다');
  assert.equal(store.open(), null);
});

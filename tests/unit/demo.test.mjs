// 미리 보기(demo/api.js)가 진짜 서버 규칙(server/core.js)으로 기획서의 가족을 만들고 같은 답을 내는지.
// 화면 없이 함수만 부른다. 서버 규칙 자체는 tests/server 가 확인한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { build, dist } from '../../demo/build.mjs';

build();
globalThis.document ??= { addEventListener() {} };
globalThis.location ??= { hash: '#/' };
const api = await import(pathToFileURL(`${dist}/js/api.js`).href);

const as = (key) => api.demo.switchTo(key);
const home = () => api.rpc('home');
const names = async () => (await home()).people.map((p) => p.name);
const idOf = async (name) => (await home()).people.find((p) => p.name === name).id;
const code = (fn, payload) => api.rpc(fn, payload).then(() => 'ok', (e) => e.code);

test('꾸며 낸 가족: 연결된 사람끼리만 보이고, 연결의 연결은 보이지 않는다', async () => {
  as('u-me');
  assert.deepEqual(await names(), ['김영숙', '황철수', '이수진']);
  const dad = await idOf('황철수');
  as('u-mom');
  assert.deepEqual(await names(), ['황예환']);
  assert.equal(await code('person_get', { id: dad }), 'not_found', '엄마는 아빠의 목록을 열 수 없다');
  as('u-wife');
  assert.deepEqual(await names(), ['황예환', '이장인', '박장모']);
  as('u-fil');
  assert.deepEqual(await names(), ['이수진', '박장모']);
});

test('꾸며 낸 가족: 엄마가 넘긴 링크를 외삼촌이 눌렀고, 내가 받아 줘야 들어온다', async () => {
  as('u-uncle');
  assert.deepEqual(await names(), []);
  assert.deepEqual((await home()).waiting.map((w) => [w.from, w.status]), [['황예환', 'pending']]);
  as('u-me');
  const [r] = (await home()).requests;
  assert.deepEqual([r.name, r.with, r.connected], ['김동수', ['김영숙'], false]);
  as('u-mom');
  assert.equal(await code('request_answer', { id: r.id, answer: 'together' }), 'not_found', '엄마는 대신 받아 줄 수 없다');
  as('u-me');
  await api.rpc('request_answer', { id: r.id, answer: 'together' });
  as('u-uncle');
  assert.deepEqual(await names(), ['김영숙', '황예환']);
  as('u-mom');
  assert.deepEqual(await names(), ['황예환', '김동수']);
});

test('꾸며 낸 가족: 가족의 목록은 보고 전화만 하고, 확인한 지 오래된 목록은 그렇다고 보인다', async () => {
  as('u-me');
  const people = (await home()).people;
  assert.equal(people.find((p) => p.name === '황철수').checked.stale, true);
  assert.equal(people.find((p) => p.name === '김영숙').checked.season, '2026년 추석');
  const mom = people.find((p) => p.name === '김영숙').id;
  const contact = (await api.rpc('person_get', { id: mom })).contacts[0];
  assert.equal(await code('contact_update', { id: contact.id, name: 'x', phone: '01000002001' }), 'not_found');
  assert.equal(await code('contact_remove', { id: contact.id }), 'not_found');
  // 내가 본 기록은 엄마에게만 보인다
  as('u-mom');
  const mine = await api.rpc('person_get', { id: (await home()).me.id });
  assert.ok(mine.log.some((e) => e.actor === '황예환'));
});

test('꾸며 낸 가족: 처음 온 가족이 링크로 들어와 이름을 정하면 받아 주기를 기다린다', async () => {
  as('u-new');
  api.demo.switchTo('u-me');
  api.demo.switchTo('u-new'); // 로그인 전으로
  await api.startLogin();
  await api.rpc('account_create', { name: '박민수' });
  const peek = await api.rpc('invite_peek', { token: 'DEMO'.padEnd(43, 'x') });
  assert.deepEqual([peek.status, peek.from, peek.already, peek.request], ['open', '황예환', false, null]);
  assert.deepEqual(await api.rpc('invite_knock', { token: 'DEMO'.padEnd(43, 'x') }), { status: 'pending' });
  assert.deepEqual(await names(), []);
  as('u-me');
  const r = (await home()).requests.find((x) => x.name === '박민수');
  assert.deepEqual(r.with, []);
  await api.rpc('request_answer', { id: r.id, answer: 'together' });
  as('u-new');
  assert.deepEqual(await names(), ['황예환']);
});

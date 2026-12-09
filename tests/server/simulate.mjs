// 무작위 시뮬레이션: 가족 여러 명이 링크를 보내고, 누르고, 받아 주고(함께·나하고만·안 받기), 나가고, 내보내고,
// 링크를 거두고, 탈퇴하는 일을 아무 순서로 수백 번 한다. 링크는 아무에게나 넘어간다(엄마가 외삼촌에게 넘기듯).
// 한 걸음마다 "누가 누구를 보는가"를 서버의 표에서 읽어, 같은 일을 따로 계산한 작은 모델(아래 Model)과 맞춰 본다.
//
// 모델의 규칙은 기획서의 문장들이다.
//  1. 같은 연결에 든 사람끼리만 서로 본다. 연결의 연결은 안 보인다.
//  2. 링크를 누른 사람은 링크를 만든 사람이 받아 줘야 들어온다. 함께 보기는 그 링크의 연결로, 나하고만 보기는 둘이서.
//  3. 연결을 만든 사람이 나가면 먼저 들어온 사람이 이어받고, 두 사람보다 적게 남으면 연결이 없어진다.
//
// 씨앗(seed)이 같으면 같은 순서로 돈다. 어긋나면 마지막 몇 걸음과 함께 실패한다.
import assert from 'node:assert/strict';
import { world } from './world.mjs';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 기획서의 규칙만으로 계산하는 모델. 서버 코드(server/core.js)와 따로 쓴다. */
class Model {
  people = new Map(); // id → { id, uid, name }
  circles = new Map(); // id → { id, owner, members: [들어온 순서] }
  invites = new Map(); // id → { id, token, owner, circle: id|null, open }
  requests = new Map(); // `${invite}|${person}` → { invite, person, answer: null|'together'|'alone'|'no' }
  contacts = new Map(); // id → 연락처 수
  seq = 0;

  together = (a, b) => [...this.circles.values()].some((c) => c.members.includes(a) && c.members.includes(b));
  canSee = (a, b) => a === b || this.together(a, b);
  visible = (a) => [...this.people.keys()].filter((b) => b !== a && this.canSee(a, b));
  circlesOf = (a) => [...this.circles.values()].filter((c) => c.members.includes(a));
  circleOf = (inv) => (inv.circle && this.circles.has(inv.circle) ? this.circles.get(inv.circle) : null);

  joined(inv, p) {
    const c = this.circleOf(inv);
    const base = c ? c.members.includes(p) : this.canSee(p, inv.owner);
    return base || (this.requests.get(`${inv.id}|${p}`)?.answer === 'alone' && this.canSee(p, inv.owner));
  }

  newCircle(id, owner, others) {
    this.circles.set(id, { id, owner, members: [owner, ...others] });
  }

  dropInvite(id) {
    this.invites.delete(id);
    for (const k of [...this.requests.keys()]) if (k.startsWith(`${id}|`)) this.requests.delete(k);
  }

  leave(c, p) {
    c.members = c.members.filter((x) => x !== p);
    for (const inv of [...this.invites.values()]) if (inv.circle === c.id && inv.owner === p) this.dropInvite(inv.id);
    if (c.members.length < 2) {
      this.circles.delete(c.id);
      for (const inv of this.invites.values()) if (inv.circle === c.id) inv.circle = null;
    } else if (c.owner === p) c.owner = c.members[0];
  }

  removePerson(p) {
    for (const c of this.circlesOf(p)) this.leave(c, p);
    for (const inv of [...this.invites.values()]) if (inv.owner === p) this.dropInvite(inv.id);
    for (const [k, r] of [...this.requests]) if (r.person === p) this.requests.delete(k);
    this.people.delete(p);
    this.contacts.delete(p);
  }
}

const NAMES = ['가람', '나래', '다온', '라온', '마루', '바다', '새벽', '아름', '자람', '차오', '하늘', '한결', '보람', '슬기', '이슬', '소망'];

export async function simulate({ seed = 1, steps = 200, users = 9, log = () => {} } = {}) {
  const w = world();
  const { rpc, rpcFail } = w;
  const createUser = (name) => w.createUser(name);
  const rand = rng(seed);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const chance = (p) => rand() < p;
  const m = new Model();
  const trace = [];
  const stats = {};
  let serial = 0;

  const addUser = async () => {
    const name = `${NAMES[serial % NAMES.length]}${++serial}`;
    const uid = await createUser(name);
    const { id } = await rpc(uid, 'account_create', { name });
    m.people.set(id, { id, uid, name });
    m.contacts.set(id, 0);
    return m.people.get(id);
  };
  const nm = (id) => m.people.get(id)?.name ?? id.slice(0, 6);
  const uidOf = (id) => m.people.get(id).uid;
  const all = () => [...m.people.values()];
  const pendingOf = (owner) => [...m.requests.values()].filter((r) => r.answer === null && m.invites.get(r.invite)?.owner === owner);

  // ── 할 수 있는 일들. 각 함수는 일을 하고, 연결이 바뀌었으면 한 일을 한 줄로 돌려준다(아니면 null). ──
  const ops = {
    /** 새 링크. 가끔은 내가 만든 연결에 더 초대하는 링크 */
    async makeLink() {
      const a = pick(all());
      const mine = m.circlesOf(a.id).filter((c) => c.owner === a.id);
      const openCount = [...m.invites.values()].filter((i) => i.owner === a.id && i.open).length;
      if (openCount >= 10) return null;
      const c = mine.length && chance(0.4) ? pick(mine) : null;
      if (c) {
        const other = c.members.find((x) => x !== a.id);
        assert.equal(await rpcFail(uidOf(other), 'invite_create', { circle_id: c.id }), 'not_owner');
      }
      const inv = await rpc(a.uid, 'invite_create', c ? { circle_id: c.id } : {});
      if (c) for (const i of m.invites.values()) if (i.circle === c.id && i.open) i.open = false; // 연결마다 링크 하나만 열어 둔다
      m.invites.set(inv.id, { id: inv.id, token: inv.token, owner: a.id, circle: c?.id ?? null, open: true });
      stats.links = (stats.links || 0) + 1;
      return null;
    },
    /** 아무나 아무 링크를 누른다(넘겨받은 링크, 닫힌 링크, 내 링크 모두) */
    async knock() {
      const inv = pick([...m.invites.values()]);
      if (!inv) return null;
      const p = pick(all());
      if (!inv.open) {
        assert.match(await rpcFail(p.uid, 'invite_knock', { token: inv.token }), /^invite_(gone|expired)$/);
        return null;
      }
      if (p.id === inv.owner) {
        assert.equal(await rpcFail(p.uid, 'invite_knock', { token: inv.token }), 'own_invite');
        return null;
      }
      const key = `${inv.id}|${p.id}`;
      const r = m.requests.get(key);
      let want;
      if (m.joined(inv, p.id)) want = 'already';
      else if (r?.answer === 'no') want = 'no';
      else if ([...m.requests.values()].filter((x) => x.invite === inv.id && x.answer === null).length >= 20 && !r) want = 'too_many_knocks';
      else want = 'pending';
      if (want === 'too_many_knocks') {
        assert.equal(await rpcFail(p.uid, 'invite_knock', { token: inv.token }), want);
        return null;
      }
      const got = await rpc(p.uid, 'invite_knock', { token: inv.token });
      assert.equal(got.status, want, `${p.name}이 ${nm(inv.owner)}의 링크를 누름`);
      if (want === 'pending') m.requests.set(key, { invite: inv.id, person: p.id, answer: null });
      stats.knocks = (stats.knocks || 0) + 1;
      return null;
    },
    /** 링크를 만든 사람이 답한다. 다른 사람은 답할 수 없다. */
    async answer() {
      const r = pick([...m.requests.values()].filter((x) => x.answer === null));
      if (!r) return null;
      const inv = m.invites.get(r.invite);
      const owner = m.people.get(inv.owner);
      const home = await rpc(owner.uid, 'home');
      // 같은 사람이 같은 주인의 링크 둘을 눌렀을 수 있어서, 이름이 아니라 요청 id 로 찾는다
      const reqId = w.db.requests.find((x) => x.invite_id === inv.id && x.person_id === r.person)?.id;
      const req = home.requests.find((x) => x.id === reqId);
      assert.ok(req, `${owner.name}에게 ${nm(r.person)}의 요청이 보여야 한다`);
      const c = m.circleOf(inv);
      assert.deepEqual(req.with, c ? c.members.filter((x) => x !== owner.id).map(nm) : [], '함께 보기를 고르면 서로 보게 될 사람');
      assert.equal(req.connected, m.canSee(owner.id, r.person));
      const stranger = pick(all().filter((x) => x.id !== owner.id));
      if (stranger) assert.equal(await rpcFail(stranger.uid, 'request_answer', { id: req.id, answer: 'together' }), 'not_found');

      const answer = pick(['together', 'together', 'alone', 'no']);
      if (answer === 'together' && c && c.members.length >= 20) return null;
      await rpc(owner.uid, 'request_answer', { id: req.id, answer });
      r.answer = answer;
      if (answer === 'together') {
        if (c) {
          if (!c.members.includes(r.person)) c.members.push(r.person);
        } else {
          const circleId = w.db.invites.find((x) => x.id === inv.id)?.circle_id;
          assert.ok(circleId, `${owner.name}의 링크로 처음 받아 주면 연결이 생겨야 한다`);
          m.newCircle(circleId, owner.id, [r.person]);
          inv.circle = circleId;
        }
      } else if (answer === 'alone' && !m.canSee(owner.id, r.person)) {
        const two = w.db.circles.filter((x) => {
          const ms = w.db.members.filter((y) => y.circle_id === x.id).map((y) => y.person_id);
          return ms.length === 2 && ms.includes(owner.id) && ms.includes(r.person);
        }).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
        const circleId = two[0]?.id;
        assert.ok(circleId, `${owner.name}과 ${nm(r.person)}의 둘만의 연결이 생겨야 한다`);
        m.newCircle(circleId, owner.id, [r.person]);
      }
      return `${owner.name} → ${nm(r.person)} ${{ together: '함께 보기', alone: '나하고만 보기', no: '안 받기' }[answer]}`;
    },
    async leave() {
      const c = pick([...m.circles.values()]);
      if (!c) return null;
      const who = pick(c.members);
      await rpc(uidOf(who), 'circle_leave', { id: c.id });
      const line = `${nm(who)} 연결에서 나감${c.owner === who ? '(받아 준 사람)' : ''}`;
      m.leave(c, who);
      return line;
    },
    async kick() {
      const c = pick([...m.circles.values()].filter((x) => x.members.length > 2));
      if (!c) return null;
      const target = pick(c.members.filter((x) => x !== c.owner));
      assert.equal(await rpcFail(uidOf(target), 'circle_remove', { id: c.id, person_id: c.owner }), 'not_owner');
      await rpc(uidOf(c.owner), 'circle_remove', { id: c.id, person_id: target });
      m.leave(c, target);
      return `${nm(c.owner)} → ${nm(target)} 내보냄`;
    },
    async revoke() {
      const inv = pick([...m.invites.values()].filter((i) => i.open));
      if (!inv || chance(0.5)) return null;
      await rpc(uidOf(inv.owner), 'invite_revoke', { id: inv.id });
      inv.open = false;
      for (const [k, r] of [...m.requests]) if (r.invite === inv.id && r.answer === null) m.requests.delete(k);
      return null;
    },
    async quit() {
      if (chance(0.6)) return null;
      const a = pick(all());
      await rpc(a.uid, 'account_delete', { confirm: 'delete' });
      m.removePerson(a.id);
      await addUser();
      return `${a.name} 탈퇴`;
    },
    /** 보기와 고치기: 볼 수 있는 사람의 목록만 보이고, 고치는 것은 내 목록뿐이다 */
    async touch() {
      const viewer = pick(all());
      const target = pick(all());
      if (!m.canSee(viewer.id, target.id)) {
        assert.equal(await rpcFail(viewer.uid, 'person_get', { id: target.id }), 'not_found', `${viewer.name} → ${target.name} 보기`);
        return null;
      }
      const got = await rpc(viewer.uid, 'person_get', { id: target.id });
      assert.equal(got.contacts.length, m.contacts.get(target.id), `${target.name}의 연락처 수`);
      assert.equal(got.log !== null, viewer.id === target.id, `${viewer.name}에게 ${target.name}의 기록`);
      if (viewer.id !== target.id && got.contacts.length) {
        assert.equal(await rpcFail(viewer.uid, 'contact_remove', { id: got.contacts[0].id }), 'not_found');
      }
      if (m.contacts.get(viewer.id) < 20) {
        const phone = `010${String(10000000 + Math.floor(rand() * 89999999))}`;
        const res = await rpc(viewer.uid, 'contacts_add', { items: [{ name: `지인${++serial}`, phone }] });
        m.contacts.set(viewer.id, m.contacts.get(viewer.id) + res.added);
      }
      return null;
    },
  };

  // ── 맞춰 보기 ──
  const together = (a, b) => w.db.members.some((x) => x.person_id === a && w.db.members.some((y) => y.circle_id === x.circle_id && y.person_id === b));
  const checkMatrix = async (after) => {
    const rows = [];
    for (const a of w.db.people) for (const b of w.db.people) if (a.id !== b.id && together(a.id, b.id)) rows.push(`${a.id}>${b.id}`);
    const want = [];
    for (const a of m.people.keys()) for (const b of m.visible(a)) want.push(`${a}>${b}`);
    const show = (list) => list.map((k) => k.split('>').map(nm).join('→')).sort();
    assert.deepEqual(show(rows), show(want), `누가 누구를 보나 (${after})`);
    assert.equal(w.db.people.length, m.people.size, `사람 수 (${after})`);
  };

  const checkStructure = async () => {
    const db = w.db;
    const count = (cid) => db.members.filter((x) => x.circle_id === cid).length;
    const isMember = (cid, pid) => db.members.some((x) => x.circle_id === cid && x.person_id === pid);
    const broken = [
      ...db.circles.filter((c) => count(c.id) < 2).map((c) => ['두 사람보다 적은 연결', c.id]),
      ...db.circles.filter((c) => !isMember(c.id, c.owner_id)).map((c) => ['연결을 만든 사람이 없거나 구성원이 아님', c.id]),
      ...db.invites.filter((v) => v.circle_id && !isMember(v.circle_id, v.from_person)).map((v) => ['연결에 없는 사람이 낸 그 연결의 링크', v.id]),
      ...db.invites.filter((v) => v.circle_id && !db.circles.some((c) => c.id === v.circle_id)).map((v) => ['없어진 연결을 가리키는 링크', v.id]),
      ...db.members.filter((x) => !db.circles.some((c) => c.id === x.circle_id)).map((x) => ['없어진 연결의 구성원', x.circle_id]),
      ...db.members.filter((x) => !db.people.some((p) => p.id === x.person_id)).map((x) => ['없는 사람이 든 연결', x.circle_id]),
      ...db.requests.filter((r) => !db.invites.some((v) => v.id === r.invite_id)).map((r) => ['없어진 링크의 요청', r.id]),
      ...db.requests.filter((r) => !db.people.some((p) => p.id === r.person_id)).map((r) => ['없는 사람의 요청', r.id]),
    ];
    // 기다리는 사람이 나중에 다른 길로 그 연결에 들어온 경우는 있을 수 있다(받아 주면 그대로 둔다). 그래서 보지 않는다.
    assert.deepEqual(broken, [], '구조가 어긋남');
  };

  /** 화면이 받는 값(첫 화면, 설정)이 모델과 같은지 */
  const checkScreens = async () => {
    const v = pick(all());
    const home = await rpc(v.uid, 'home');
    assert.deepEqual(home.people.map((p) => p.name).sort(), m.visible(v.id).map(nm).sort(), `${v.name}의 첫 화면`);
    assert.equal(home.me.count, m.contacts.get(v.id));
    assert.deepEqual(home.requests.map((r) => r.name).sort(), pendingOf(v.id).map((r) => nm(r.person)).sort(), `${v.name}이 받아 줄 사람`);
    assert.deepEqual(
      home.waiting.map((w) => `${w.from}:${w.status}`).sort(),
      [...m.requests.values()].filter((r) => r.person === v.id && (r.answer === null || r.answer === 'no'))
        .map((r) => `${nm(m.invites.get(r.invite).owner)}:${r.answer === 'no' ? 'no' : 'pending'}`).sort(),
      `${v.name}이 기다리는 링크`);
    const c = await rpc(v.uid, 'connections');
    assert.deepEqual(
      c.circles.map((x) => [x.owner, x.members.map((y) => y.name)]).sort(),
      m.circlesOf(v.id).map((x) => [x.owner === v.id, x.members.map(nm)]).sort(), `${v.name}의 연결`);
  };

  // ── 돌리기 ──
  for (let i = 0; i < users; i++) await addUser();
  const weighted = [['makeLink', 4], ['knock', 9], ['answer', 7], ['leave', 2], ['kick', 1], ['revoke', 1], ['quit', 1], ['touch', 4]];
  const bag = weighted.flatMap(([name, w]) => Array(w).fill(name));
  let changes = 0;
  for (let step = 1; step <= steps; step++) {
    const name = pick(bag);
    let line;
    try {
      line = await ops[name]();
      if (line) {
        changes += 1;
        stats[name] = (stats[name] || 0) + 1;
        trace.push(`${step}. ${line}`);
        log(`${step}. ${line}`);
        await checkMatrix(line);
      }
      if (step % 10 === 0) {
        await checkStructure();
        await checkScreens();
      }
    } catch (e) {
      e.message = `seed ${seed}, ${step}번째 걸음(${name}) 뒤에 어긋났다: ${e.message}\n마지막 걸음들:\n  ${trace.slice(-12).join('\n  ')}`;
      throw e;
    }
  }
  await checkStructure();
  await checkScreens();
  return { seed, steps, changes, people: m.people.size, circles: m.circles.size, stats };
}

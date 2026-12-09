// 서버 테스트 도우미: 사람 만들기, 링크 보내고 받아 주기, "누가 누구를 보나" 읽기.
// 테스트 파일마다 따로 돌므로(파일마다 프로세스 하나) 세계도 파일마다 하나다.
import { world } from './world.mjs';

export const w = world();
export const { rpc, rpcFail } = w;

/** 카카오로 들어와 이름까지 정한 사람 */
export function person(name, phone) {
  const uid = w.createUser(name);
  const { id } = rpc(uid, 'account_create', phone ? { name, phone } : { name });
  return { uid, id, name, phone };
}

/** owner 가 새 링크를 만든다 */
export const link = (owner, circleId = null) => ({ ...rpc(owner.uid, 'invite_create', circleId ? { circle_id: circleId } : {}), owner });

/** who 가 링크를 누른다(문을 두드린다) */
export const knock = (who, inv) => rpc(who.uid, 'invite_knock', { token: inv.token });

/** 링크를 만든 사람에게 와 있는, who 의 요청 */
export function requestOf(inv, who) {
  const r = rpc(inv.owner.uid, 'home').requests.find((x) => x.name === who.name);
  if (!r) throw new Error(`${who.name}의 요청이 없다`);
  return r;
}

/** who 가 링크를 누르고, 링크를 만든 사람이 answer 로 답한다 */
export function join(who, inv, answer = 'together') {
  knock(who, inv);
  const r = requestOf(inv, who);
  return rpc(inv.owner.uid, 'request_answer', { id: r.id, answer });
}

/** a 와 b 를 새 링크로 둘이서 잇는다 */
export const pair = (a, b) => join(b, link(a));

/** owner 가 링크 하나를 단톡방에 올리고 members 가 차례로 들어온다(모두 함께 보기) */
export function group(owner, members) {
  const inv = link(owner);
  for (const m of members) join(m, inv, 'together');
  return inv;
}

/** viewer 의 첫 화면에 보이는 사람 이름(가나다순) */
export const sees = (viewer) => rpc(viewer.uid, 'home').people.map((p) => p.name).sort();

export const add = (who, items) => rpc(who.uid, 'contacts_add', { items });
export const get = (who, target) => rpc(who.uid, 'person_get', { id: target.id });

/** 연락처 한 명 */
export const c = (name, phone, tag = '') => ({ name, phone, tag });

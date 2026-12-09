// 미리 보기용 서버. 서버와 카카오 없이 화면을 눌러 볼 수 있게 한다.
//
// web/js/api.js 와 같은 이름을 내보낸다(미리 보기를 만들 때 이 파일이 js/api.js 자리에 들어간다).
// 규칙은 진짜 서버와 같은 server/core.js 를 브라우저 메모리 안에서 그대로 돌린다(미리 보기를 만들 때 js/core.js 로 들어간다).
// 진짜와 다른 것: 시트 대신 메모리에 두어 새로 고치면 처음으로 돌아가고, 카카오 로그인 대신 '보는 사람'으로 바로 들어온다.
import FamsosCore from './core.js';
import { toast } from './ui.js';

export class ApiError extends Error {
  constructor(code, detail = '', status = 0) {
    super(code);
    this.code = code;
    this.detail = detail;
    this.status = status;
  }
}

// ── 서버(core.js)를 메모리에서 ──────────────────────────────────────────────────────

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MIN = 60_000;
let offset = 0; // 처음 가족을 만들 때만 시계를 앞으로 돌려 둔다
let nextToken = null; // 정해 둔 링크 토큰(처음 온 가족이 받은 링크)
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const uuid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));

const core = FamsosCore.create({
  now: () => Date.now() + offset,
  uuid,
  token: () => {
    const t = nextToken || b64u(crypto.getRandomValues(new Uint8Array(32)));
    nextToken = null;
    return t;
  },
  hash: (s) => `demo:${s}`, // 메모리 안에서만 쓰므로 해시 대신 그대로 둔다
});
let db = FamsosCore.emptyDb();

/** 서버 한 번. 진짜처럼 실패하면 아무것도 바뀌지 않는다. */
function serve(run) {
  const draft = JSON.parse(JSON.stringify(db));
  try {
    const out = run(draft);
    db = draft;
    return JSON.parse(JSON.stringify(out));
  } catch (e) {
    if (e instanceof FamsosCore.CoreError) {
      const [code, detail = ''] = e.code.split(':');
      throw new ApiError(code, detail, 200);
    }
    throw e;
  }
}

// ── 로그인 흉내 ──────────────────────────────────────────────────────────────────

/** 카카오 계정에 해당하는 것. nickname 은 처음 들어온 사람의 이름 칸에 미리 채워진다. */
const USERS = {
  'u-me': { id: 1001, nickname: '황예환', phone: '01000000001' },
  'u-mom': { id: 1002, nickname: '김영숙', phone: '01000000002' },
  'u-dad': { id: 1003, nickname: '황철수', phone: '01000000003' },
  'u-wife': { id: 1004, nickname: '이수진', phone: '01000000004' },
  'u-fil': { id: 1005, nickname: '이장인', phone: '01000000005' },
  'u-mil': { id: 1006, nickname: '박장모', phone: '01000000006' },
  'u-uncle': { id: 1007, nickname: '김동수' },
  'u-new': { id: 1008, nickname: '박민수' },
};
const tokens = {}; // 보는 사람 → 로그인 토큰
let session = null;
let current = 'u-me'; // 미리 보기에서 지금 '보는 사람'
const listeners = new Set();
const notify = () => {
  for (const fn of listeners) fn();
};

const loginAs = (key) => {
  tokens[key] = serve((d) => core.login(d, USERS[key])).token;
  return tokens[key];
};
const hasName = (key) => db.people.some((p) => p.user_id === `kakao:${USERS[key].id}`);

export const onSignedOut = (fn) => listeners.add(fn);
export const loadSession = () => session;
export const getSession = () => session;
export const configured = () => true;
export const finishLoginIfRedirected = async () => 'none';

/** 진짜에서는 카카오를 다녀온다. 여기서는 지금 '보는 사람'으로 바로 들어온다. */
export async function startLogin() {
  session = { token: tokens[current] || loginAs(current) };
  writes += 1;
  notify();
}

export async function signOut() {
  session = null;
  notify();
}

const READS = new Set(['home', 'person_get', 'invite_peek', 'connections']);
let writes = 0;
/** 바꾸는 함수를 부른 횟수(진짜 api.js 와 같다). 보는 사람을 바꿔도 올린다: 화면이 들고 있던 첫 화면 정보를 버리게 */
export const writeCount = () => writes;

export async function rpc(fn, payload = {}, opts = {}) {
  await new Promise((r) => setTimeout(r, 90)); // 서버를 다녀오는 시간
  if (!opts.anon && !session) throw new ApiError('not_authenticated');
  if (!READS.has(fn) && !opts.patched) writes += 1;
  try {
    return serve((d) => core.call(d, { fn, p: payload, token: opts.anon ? undefined : session.token }));
  } catch (e) {
    if (e.code === 'not_authenticated' && !opts.anon) session = null;
    throw e;
  }
}

// ── 처음 상태: 기획서의 가족 ──────────────────────────────────────────────────────
// 진짜 서버 함수로 차례대로 만든다(일주일 전부터 지금까지). 번호는 모두 꾸며 낸 것이다(010-0000-…).

const NEW_FAMILY_TOKEN = 'DEMO'.padEnd(43, 'x'); // '처음 온 가족'이 카톡으로 받은 링크

function seed() {
  const as = (key, fn, p = {}) => serve((d) => core.call(d, { fn, p, token: tokens[key] }));
  const ago = (ms) => {
    offset = -ms;
  };
  const accept = (owner, name, answer = 'together') => {
    const r = as(owner, 'home').requests.find((x) => x.name === name);
    as(owner, 'request_answer', { id: r.id, answer });
  };
  const idOf = (name) => db.people.find((p) => p.name === name).id;
  const contacts = (key, list) => as(key, 'contacts_add', { items: list.map(([name, phone, tag]) => ({ name, phone, tag })) });

  ago(7 * DAY);
  for (const key of ['u-me', 'u-mom', 'u-dad', 'u-wife', 'u-fil', 'u-mil', 'u-uncle']) {
    loginAs(key);
    as(key, 'account_create', { name: USERS[key].nickname, phone: USERS[key].phone });
  }
  contacts('u-me', [['김순덕', '01000001001', '교회'], ['박지훈 과장', '01000001002', '회사'], ['이정숙', '01000001003', '동네']]);
  contacts('u-mom', [['최명자', '01000002001', '교회'], ['정순이', '01000002002', '동네']]);
  contacts('u-dad', [['오동수', '01000003001', '동창']]);
  contacts('u-wife', [['한지민', '01000004001', '회사'], ['윤서영', '01000004002', '친구']]);
  contacts('u-fil', [['조기택', '01000005001', '동창']]);
  contacts('u-mil', [['송미경', '01000006001', '운동·취미'], ['박영자', '01000006002', '친척']]);

  // 엄마에게 보낸 링크(5일 전, 이틀 뒤 닫힌다): 엄마가 눌렀고 내가 받아 줬다
  ago(5 * DAY);
  const toMom = as('u-me', 'invite_create');
  ago(5 * DAY - 10 * MIN);
  as('u-mom', 'invite_knock', { token: toMom.token });
  ago(5 * DAY - 30 * MIN);
  accept('u-me', '김영숙');
  // 아빠와 아내는 따로 새 링크로(받아 준 뒤 링크는 거뒀다)
  for (const [key, name, days] of [['u-dad', '황철수', 4], ['u-wife', '이수진', 3]]) {
    ago(days * DAY);
    const link = as('u-me', 'invite_create');
    as(key, 'invite_knock', { token: link.token });
    accept('u-me', name);
    as('u-me', 'invite_revoke', { id: link.id });
  }
  // 아내가 처가 단톡방에 링크 하나
  ago(2 * DAY);
  const inLaws = as('u-wife', 'invite_create');
  for (const [key, name] of [['u-fil', '이장인'], ['u-mil', '박장모']]) {
    as(key, 'invite_knock', { token: inLaws.token });
    accept('u-wife', name);
  }
  as('u-wife', 'invite_revoke', { id: inLaws.id });

  // 본 기록: 내가 엄마의 목록을(이틀 전), 엄마와 아내가 내 목록을
  ago(2 * DAY - HOUR);
  as('u-me', 'person_get', { id: idOf('김영숙') });
  ago(26 * MIN);
  as('u-mom', 'person_get', { id: idOf('황예환') });
  // 엄마가 내 링크를 외삼촌에게 넘겼다: 외삼촌이 눌렀고, 내가 받아 줄지 정해야 한다
  ago(25 * MIN);
  as('u-uncle', 'invite_knock', { token: toMom.token });
  ago(3 * MIN);
  as('u-wife', 'person_get', { id: idOf('황예환') });
  // 처음 온 가족에게 카톡으로 보낸 링크
  ago(MIN);
  nextToken = NEW_FAMILY_TOKEN;
  as('u-me', 'invite_create');
  offset = 0;

  // 언제 확인했는지: 나는 두 시간 전, 엄마와 아내와 처가는 2026년 추석, 아빠는 오래됐다
  const checked = { 황예환: new Date(Date.now() - 2 * HOUR).toISOString(), 황철수: '2025-08-02T03:00:00.000Z' };
  for (const p of db.people) p.checked_at = checked[p.name] || (p.name === '김동수' ? null : '2026-09-25T03:00:00.000Z');
}

// ── 미리 보기 조작(demo.js 가 쓴다) ────────────────────────────────────────────────

export const demo = {
  people: [
    { key: 'u-me', label: '황예환 (나)' },
    { key: 'u-mom', label: '김영숙 (엄마)' },
    { key: 'u-wife', label: '이수진 (아내)' },
    { key: 'u-fil', label: '이장인 (장인어른)' },
    { key: 'u-uncle', label: '김동수 (엄마가 링크를 넘긴 외삼촌)' },
    { key: 'u-new', label: '처음 온 가족 (링크를 받음)' },
  ],
  current: () => current,
  /** '보는 사람'을 바꾼다. 처음 온 가족은 아직 로그인하지 않은 채로, 카톡으로 받은 링크를 누른 데서 시작한다. */
  switchTo(key) {
    current = key;
    if (key === 'u-new' && !hasName(key)) {
      session = null;
      writes += 1;
      location.hash = `#j=${NEW_FAMILY_TOKEN}`; // 앱(main.js)이 링크를 받아 첫 화면을 그린다
      return;
    }
    session = { token: tokens[key] || loginAs(key) };
    writes += 1;
    // 다른 사람이 받다 만 링크가 남아 있지 않게 비운다(main.js 가 'famsos.join' 에 둔다)
    try {
      localStorage.setItem('famsos.join', '');
    } catch {
      /* 저장소를 못 쓰면 그대로 둔다 */
    }
    if (location.hash !== '#/') location.hash = '#/';
    else notify();
  },
};

// 전화: 걸지 않는다
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="tel:"]');
  if (!a) return;
  e.preventDefault();
  toast('미리 보기라서 전화를 걸지 않아요');
}, true);

// 공유 창과 폰 연락처 고르기는 이 화면 안에서 쓸 수 없어서 흉내 낸다
const pretend = (name, value) => {
  try {
    Object.defineProperty(navigator, name, { configurable: true, value });
  } catch {
    /* 못 바꾸면 그 기기에 있는 대로 */
  }
};
pretend('share', async () => {
  toast('미리 보기라서 보내지 않아요');
});
pretend('contacts', {
  getProperties: async () => ['name', 'tel'],
  select: async () => [
    { name: ['강현우'], tel: ['010-0000-7001'] },
    { name: ['서민정 선생님'], tel: ['010-0000-7002', '02-000-7003'] },
    { name: ['문경자'], tel: ['010-0000-7004'] },
  ],
});

try {
  // 지난번 미리 보기에서 받다 만 링크와 돌아갈 화면을 비운다
  localStorage.removeItem('famsos.join');
  localStorage.removeItem('famsos.next');
} catch {
  /* 무시 */
}

seed();
session = { token: tokens[current] };

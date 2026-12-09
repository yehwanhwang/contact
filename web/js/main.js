// 앱의 시작점: 지금 상태에 맞는 화면을 고르고, 화면 사이를 옮겨 다닌다.
//
//   로그인 전          첫 화면(링크로 왔으면 누가 보냈는지 보여 준다)
//   이름을 정하기 전    이름 정하기(+ 링크를 만든 사람에게 받아 달라고 묻기)
//   링크를 들고 왔으면  이미 연결됐거나 이미 물어본 사람이면 곧장 가족 화면, 아니면 들어갈지 묻기
//   그 밖에            #/ 우리 가족, #/p/<id> 한 사람, #/add 넣기, #/connect 연결하기, #/manage 설정,
//                     #/check 점검(명절 점검 카드), #/prepare 급할 때 바로 찾게
//
// 링크는 #j=<토큰>. 토큰은 주소에서 바로 지우고, 로그인을 다녀오는 동안 기기에 잠깐 둔다.
// 링크를 보낸 사람이 화면을 열어 둔 동안에는 15초마다 새로 확인해서, 누가 누르면 곧 '들어오려고 해요'가 뜬다.
//
// 서버는 한 번 다녀오는 데 1~3초가 걸린다. 그래서 기다리게 하지 않는다(store.js):
//   읽기  첫 화면 정보(home)와 본 적이 있는 목록은 이 기기에 둔 사본으로 바로 그리고, 뒤에서 새로 읽어 달라졌으면 다시 그린다.
//         처음 보는 목록과, 사본이 모르는 저장을 한 뒤에만 기다린다.
//   쓰기  연락처 넣기·고치기·빼기와 확인은 화면과 사본을 먼저 바꾸고 서버에는 뒤에서 보낸다. 실패하면 되돌리고 알린다.
// 링크로 열었을 때는 첫 화면 정보와 링크 정보를 함께 묻는다.
import * as api from './api.js';
import * as store from './store.js';
import { h, clear, toast, errorText, closeAllSheets, takeSheetEntry } from './ui.js';
import { welcomeView, startView, joinView, peekInvite } from './views/welcome.js';
import { waysOut, isAndroid } from './device.js';
import { homeView } from './views/home.js';
import { personView } from './views/person.js';
import { addView } from './views/add.js';
import { connectView } from './views/connect.js';
import { manageView } from './views/manage.js';
import { checkView } from './views/check.js';
import { prepareView } from './views/prepare.js';

const root = document.getElementById('app');
const JOIN_KEY = 'famsos.join';
const NEXT_KEY = 'famsos.next';
let memory = {}; // 저장소를 못 쓰는 환경에서 대신 들고 있는 값

const keep = {
  get: (k) => {
    try {
      return localStorage.getItem(k) ?? memory[k] ?? null;
    } catch {
      return memory[k] ?? null;
    }
  },
  set: (k, v) => {
    memory[k] = v;
    try {
      localStorage.setItem(k, v);
    } catch {
      /* 이번 방문에서만 쓴다 */
    }
  },
  del: (k) => {
    delete memory[k];
    try {
      localStorage.removeItem(k);
    } catch {
      /* 무시 */
    }
  },
};

// 3.2까지 설정의 '밝게 보기'가 이 기기에 남기던 값. 이제 밝기는 폰 설정을 따르므로 남아 있으면 지운다.
keep.del('famsos.theme');

const invite = {
  get: () => keep.get(JOIN_KEY),
  clear: () => keep.del(JOIN_KEY),
};

/** 주소가 초대 링크면 토큰을 챙기고 주소에서는 지운다. */
function captureInvite() {
  const m = /^#j=([A-Za-z0-9_-]{43})$/.exec(location.hash);
  if (!m) return false;
  keep.set(JOIN_KEY, m[1]);
  history.replaceState(null, '', location.pathname + location.search + '#/');
  return true;
}

const currentPath = () => location.hash.replace(/^#/, '') || '/';

// ── 히스토리 ─────────────────────────────────────────────────────────────────────
// 화면마다 번호(idx)를 히스토리 항목에 적어 두고, 번호별 경로를 기억한다.
// 화면 위의 '‹ 뒤로' 링크는 바로 앞 항목이 그 화면이면 history.back() 으로 돌아간다.
// 그래서 히스토리가 쌓이지 않고, 폰의 뒤로 버튼을 가족 화면에서 누르면 카톡 대화방으로 돌아간다.

let idx = 0;
const stack = [];

function syncHistory(path) {
  const st = history.state;
  if (typeof st?.idx === 'number') idx = st.idx; // 뒤로·앞으로로 온 항목, 또는 바꿔 끼운 항목
  else {
    idx += 1; // 새로 생긴 항목
    stack.length = idx;
    history.replaceState({ ...(st || {}), idx }, '');
  }
  stack[idx] = path;
}

/** 다른 화면으로. replace 면 지금 항목을 바꿔 끼운다(뒤로 가기에 남기지 않는다). */
function go(path, { replace = false } = {}) {
  if (currentPath() !== path) {
    if (takeSheetEntry()) {
      // 방금 닫은 시트가 남긴 항목을 새 화면이 이어 쓴다.
      history.replaceState({ idx: idx + 1 }, '', `#${path}`);
      stack.length = idx + 1;
    } else if (replace) {
      history.replaceState({ idx }, '', `#${path}`);
    } else {
      location.hash = path; // hashchange 가 화면을 고른다
      return;
    }
  }
  route(); // 기다리지 않는다(화면 고르기 안에서 불려도 서로 기다리다 멈추지 않게)
}

/** 위 화면(parent)으로 돌아간다. */
function up(parent) {
  if (idx > 0 && stack[idx - 1] === parent) history.back();
  else go(parent, { replace: true });
}

/** 바로 앞 히스토리 항목의 화면(없으면 null). 어디서 왔는지에 따라 돌아갈 곳이 다른 화면이 쓴다(넣기). */
const cameFrom = () => (idx > 0 ? stack[idx - 1] ?? null : null);

/** 카카오 로그인을 다녀온 뒤 돌아갈 화면을 기억해 두고 로그인으로 보낸다. */
async function login() {
  const path = currentPath();
  if (path !== '/') keep.set(NEXT_KEY, path);
  await api.startLogin('kakao');
}

// ── 화면 바꾸기 ──────────────────────────────────────────────────────────────────

let shown = null; // 지금 그려진 화면의 경로(또는 'welcome' 같은 이름)
const depth = (p) => (p?.startsWith('/') ? p.split('/').filter(Boolean).length : 0);
const motionOk = () => typeof document.startViewTransition === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

// 화면 고르기는 한 번에 하나씩(불러오는 중에 주소가 또 바뀌어도 겹치지 않게).
let routing = Promise.resolve();
function route(opts = {}) {
  routing = routing.then(() => routeOnce(opts));
  return routing;
}

// ── 첫 화면 정보(home) ─────────────────────────────────────────────────────────────

let lastHome = null;
let homeWrites = -1; // lastHome 을 읽기 시작했을 때의 api.writeCount(). 그 뒤로 사본이 모르는 저장이 있었으면 낡은 것이다
let unchecked = false; // 기기에서 꺼낸 것이고, 이번에 연 뒤로 아직 서버에 견주지 않았다
const homeFresh = () => !!lastHome && homeWrites === api.writeCount();
/** 이 화면들은 첫 화면 정보의 수(연락처 수, 열어 둔 링크)를 쓴다. 낡았으면 새로 읽는다. 나머지는 들고 있는 것으로 충분하다. */
const USES_HOME = new Set(['/', '/add', '/connect', '/check']);
const sheetOpen = () => !!document.querySelector('.backdrop');
/** 창이 닫힐 때까지 기다린다(창을 보는 동안에는 뒤의 화면을 다시 그리지 않는다) */
const noSheet = async () => {
  while (sheetOpen()) await new Promise((r) => setTimeout(r, 150));
};

// 뒤에서 읽거나 보내는 일이 있는 동안 <html data-syncing>. 화면에는 아무것도 띄우지 않는다(이미 쓸 수 있는 화면이다).
let background = 0;
async function inBackground(job) {
  background += 1;
  document.documentElement.toggleAttribute('data-syncing', true);
  try {
    return await job();
  } finally {
    background -= 1;
    if (!background) document.documentElement.removeAttribute('data-syncing');
  }
}

function setHome(home, at) {
  lastHome = home;
  homeWrites = at;
  unchecked = false;
  if (home?.exists) store.putHome(home);
  else store.wipe(); // 이름을 정하기 전이거나 다른 기기에서 지웠다
}

async function loadHome() {
  await store.drained(); // 뒤에서 보내는 저장이 닿은 다음에 읽는다
  const at = api.writeCount();
  const home = await api.rpc('home');
  setHome(home, at);
  return home;
}

/** 들고 있던 것으로 먼저 보여 줬다. 뒤에서 새로 읽어 달라졌으면(우리 가족 화면이면) 다시 그린다. */
let checkingHome = false;
function revalidate() {
  if (checkingHome) return;
  checkingHome = true;
  inBackground(async () => {
    for (let i = 0; i < 3; i += 1) {
      await store.drained();
      const before = lastHome;
      const rev = store.revision();
      const at = api.writeCount();
      const now = await api.rpc('home');
      if (store.revision() !== rev || lastHome !== before) continue; // 읽는 사이 이 기기에서 고쳤다: 다시 읽는다
      setHome(now, at);
      await routing;
      if (!now.exists) return route();
      if (JSON.stringify(now) === JSON.stringify(before)) return undefined;
      await noSheet();
      if (shown === '/' && lastHome === now) await route({ keepScroll: true, cached: true });
      return undefined;
    }
    return undefined;
  }).catch(() => {
    /* 인터넷이 안 되면 들고 있는 것을 그대로 둔다. 다음에 화면을 열 때 다시 읽는다 */
  }).finally(() => {
    checkingHome = false;
  });
}

// ── 목록과 설정(사본이 있으면 바로, 뒤에서 새로 읽기) ───────────────────────────────────

/**
 * 읽기. 쓸 만한 사본이 있으면 그것을 바로 돌려주고 뒤에서 새로 읽는다(달라졌으면 보고 있는 화면을 다시 그린다).
 * 없거나, 사본이 모르는 저장을 한 뒤면 서버를 기다린다.
 * @param quiet 방금 뒤에서 읽은 것으로 다시 그리는 중이다(또 읽지 않는다)
 */
async function read(key, fn, payload, quiet = false) {
  if (store.fresh(key)) {
    if (!quiet) sync(key, fn, payload, currentPath());
    return store.doc(key);
  }
  for (let i = 0; ; i += 1) {
    await store.drained(); // 뒤에서 보내는 저장이 닿은 다음에 읽는다
    const rev = store.revision();
    const at = api.writeCount();
    let got;
    try {
      got = await api.rpc(fn, payload);
    } catch (e) {
      // 인터넷이 안 된다: 낡았더라도 마지막으로 본 것이 있으면 그것을 보여 준다(급할 때 빈 화면보다 낫다)
      if (e?.code === 'network' && store.doc(key)) return store.doc(key);
      throw e;
    }
    if (store.revision() !== rev && i < 2) continue; // 읽는 사이 이 기기에서 고쳤다: 다시 읽는다
    store.putDoc(key, got, at);
    return got;
  }
}

const syncing = new Set();
/** 뒤에서 새로 읽어 사본을 맞춘다. path 화면을 보고 있고 달라졌으면 다시 그린다. */
function sync(key, fn, payload, path) {
  if (syncing.has(key)) return;
  syncing.add(key);
  inBackground(async () => {
    for (let i = 0; i < 3; i += 1) {
      await store.drained();
      const rev = store.revision();
      const at = api.writeCount();
      let now;
      try {
        now = await api.rpc(fn, payload);
      } catch (e) {
        if (e?.code !== 'not_found') return; // 인터넷이 안 될 때: 마지막으로 본 것을 그대로 보여 준다
        store.dropDoc(key); // 연결이 끊겼다
        await routing;
        if (shown === path && currentPath() === path) await route();
        return;
      }
      if (store.revision() !== rev) continue; // 읽는 사이 이 기기에서 고쳤다: 다시 읽는다
      const before = JSON.stringify(store.doc(key));
      store.putDoc(key, now, at);
      await routing;
      if (JSON.stringify(now) === before) return;
      await noSheet();
      if (shown === path && currentPath() === path) await route({ keepScroll: true, cached: true });
      return;
    }
  }).catch(() => {}).finally(() => {
    syncing.delete(key);
  });
}

/** 보고 있는 화면이 목록이면 사본으로 다시 그린다(뒤에서 보낸 저장이 실패해 되돌렸을 때). 창이 닫힌 다음에 한다. */
async function redraw() {
  await routing;
  await noSheet();
  if (shown === '/' || (typeof shown === 'string' && shown.startsWith('/p/'))) await route({ keepScroll: true, cached: true });
}

const personKey = (id) => `p:${id}`;

/** 화면이 쓰는 것: 사본으로 읽기, 사본 고치기, 뒤에서 보내기 */
const data = {
  person: (id, quiet) => read(personKey(id), 'person_get', { id }, quiet),
  connections: (quiet) => read('connections', 'connections', {}, quiet),
  /** 지금 들고 있는 목록 사본(없으면 null). 서버에 묻지 않는다 */
  peekPerson: (id) => store.doc(personKey(id)),
  /** 사본이 없으면 뒤에서 읽어 둔다(넣기 화면이 같은 번호가 있는지 보려고) */
  warmPerson(id) {
    if (!store.fresh(personKey(id))) read(personKey(id), 'person_get', { id }, true).catch(() => {});
  },
  /** 서버에서 다시 읽어 사본을 맞춘다(뒤에서 넣은 연락처의 id 를 받아 오려고) */
  syncPerson: (id) => sync(personKey(id), 'person_get', { id }, `/p/${id}`),
  patchPerson: (id, fn) => store.patchDoc(personKey(id), fn),
  putPerson: (id, doc) => store.putDoc(personKey(id), doc),
  drop: (key) => store.dropDoc(key),
  patchHome(fn) {
    if (!lastHome?.exists) return;
    const next = JSON.parse(JSON.stringify(lastHome));
    fn(next);
    lastHome = next;
    store.patchedHome(next);
  },
  /**
   * 화면과 사본은 이미 바꿨다. 서버에는 뒤에서 보낸다.
   * 실패하면 undo 로 사본을 되돌리고, 보고 있는 목록을 다시 그리고, 무엇이 안 됐는지 알린다.
   * @returns 서버의 답(실패하면 null)
   */
  async later(fn, payload, { undo, failed } = {}) {
    try {
      return await inBackground(() => store.later(fn, payload));
    } catch (e) {
      if (e?.code === 'not_authenticated') return null; // 로그인이 끝났다. 첫 화면으로 간다
      undo?.(e);
      toast(failed ? failed(e) : errorText(e), 6000);
      redraw();
      return null;
    }
  },
  redraw,
};

const ctx = { go, up, cameFrom, login, invite, data, refresh: () => route({ keepScroll: true }) };

/**
 * 화면을 다 그린 다음에 바꿔 끼운다. 불러오는 동안에는 앞 화면이 그대로 있고 위쪽에 진행 표시만 뜬다.
 * 화면 전환(View Transition)이 되는 브라우저에서는 누른 이름이 다음 화면의 제목으로 옮겨 간다.
 */
async function show(view, props = {}, name = currentPath(), scrollY = 0) {
  const page = h('main', { class: 'app' });
  await view(page, { ...props, ...ctx, from: shown });
  const dir = name === shown ? 'same' : depth(name) > depth(shown) ? 'forward' : depth(name) < depth(shown) ? 'back' : 'fade';
  const swap = () => {
    const changed = name !== shown;
    const first = shown === null;
    if (changed) closeAllSheets(); // 같은 화면을 다시 그릴 때는 열려 있는 창을 그대로 둔다
    clear(root, page);
    scrollTo(0, scrollY);
    shown = name;
    document.title = pageTitle(page);
    const auto = page.querySelector('[data-autofocus]');
    if (auto) auto.focus({ preventScroll: true });
    else if (changed && !first) focusHeading(page);
  };
  // 같은 화면을 다시 그릴 때(뒤에서 새로 읽어 달라졌을 때)는 전환 없이 바로 바꾼다. 전환이 도는 동안에는 누름이 먹히지 않는다.
  if (!motionOk() || document.hidden || name === shown) return swap();
  document.documentElement.dataset.nav = dir;
  const t = document.startViewTransition(swap);
  // 전환이 건너뛰어져도(다른 전환이 시작됐거나 탭이 숨겨졌을 때) 화면은 이미 바뀌어 있다.
  t.ready.catch(() => {});
  await t.updateCallbackDone.catch(() => {});
}

/** 탭 제목: '김영숙 - 비상연락망'. 화면 읽기 프로그램이 새 화면을 알리는 데도 쓴다. */
function pageTitle(page) {
  const h1 = page.querySelector('h1');
  const text = h1?.textContent.replace(/\s+/g, ' ').trim();
  return !text || text === '비상연락망' ? '비상연락망' : `${text} - 비상연락망`;
}

/**
 * 다른 화면으로 바뀌면 초점을 그 화면의 제목(h1)으로 옮긴다. 그래야 화면 읽기 프로그램(톡백, 보이스오버)이
 * 새 화면을 처음부터 읽고, 키보드로는 다음 Tab 이 새 화면의 첫 칸으로 간다. 같은 화면을 다시 그릴 때와
 * 처음 열 때는 옮기지 않는다(보던 자리를 빼앗지 않게).
 */
function focusHeading(page) {
  const h1 = page.querySelector('h1');
  if (!h1) return;
  h1.tabIndex = -1;
  h1.focus({ preventScroll: true });
}

function message(title, body, actionLabel = '처음으로', action = () => go('/', { replace: true }), other = null) {
  return show((page) => {
    clear(page,
      h('div', { class: 'notice-page' },
        h('h1', null, title),
        h('p', { class: 'lead' }, body),
        h('button', { class: 'btn block', type: 'button', onclick: action }, actionLabel),
        other ? h('button', { class: 'btn text block', type: 'button', onclick: other.action }, other.label) : null));
  }, {}, 'message');
}

// ── 앱 안 화면(카카오톡 등)에서 열렸으면 폰의 브라우저로 넘어간다 ─────────────────────────────
// 카카오톡 안 화면에서는 폰 연락처를 고를 수 없고 로그인도 따로 남는다. 묻지 않고 크롬(아이폰은 사파리)으로 연다.
// 한 탭에서 한 번만 한다(넘어가지 못한 폰에서 맴돌지 않게). 돌아와 보면 다시 여는 버튼과 여기서 쓰는 길이 있다.
const LEFT_KEY = 'famsos.left';

function leaveInApp() {
  if (globalThis.FAMSOS_CONFIG?.DEMO) return false;
  const ways = waysOut();
  if (!ways.length) return false;
  let state;
  try {
    state = sessionStorage.getItem(LEFT_KEY);
    if (state === 'stay') return false;
    sessionStorage.setItem(LEFT_KEY, 'left');
  } catch {
    return false; // 기억해 둘 곳이 없으면 맴돌 수 있으니 여기서 쓴다
  }
  const open = globalThis.FAMSOS_OPEN || ((href) => { location.href = href; });
  // 크롬이 열리면 이 화면은 가려진다. 1.5초 뒤에도 보이고 있으면 다음 길(기본 브라우저)로 연다.
  const leave = () => ways.forEach((href, i) => setTimeout(() => { if (i === 0 || !document.hidden) open(href); }, i * 1500));
  const browser = isAndroid() ? '크롬' : '사파리';
  message(`${browser}에서 열어요`, `비상연락망은 ${browser}에서 열려요. 넘어가지 않으면 아래 버튼을 눌러 주세요.`, `${browser}에서 열기`, leave, {
    label: '여기서 계속하기',
    action: () => {
      try {
        sessionStorage.setItem(LEFT_KEY, 'stay');
      } catch {
        /* 무시 */
      }
      location.reload();
    },
  });
  if (state !== 'left') leave();
  return true;
}

async function routeOnce({ keepScroll = false, cached = false } = {}) {
  const y = keepScroll ? scrollY : 0;
  document.body.classList.add('busy');
  try {
    await routeInner(y, cached);
  } catch (e) {
    if (e?.code === 'not_authenticated') {
      route(); // onSignedOut 이 세션을 지웠다. 첫 화면으로
    } else if (e?.code === 'not_found') {
      await message('볼 수 없는 목록이에요', '연결이 끊겼거나 지워진 것 같아요.');
    } else {
      console.error(e);
      await message('잠시 문제가 생겼어요', errorText(e), '다시 해 보기', () => route());
    }
  } finally {
    document.body.classList.remove('busy');
  }
}

/** @param cached 들고 있는 첫 화면 정보로 그린다(방금 뒤에서 새로 읽었다) */
async function routeInner(y, cached) {
  const token = invite.get();
  if (!api.getSession()) {
    lastHome = null;
    return show(welcomeView, { token }, 'welcome');
  }

  const want = currentPath();
  // 들고 있는 첫 화면 정보(이번에 읽었거나 기기에 둔 것)로 바로 그린다.
  // 사본이 모르는 저장을 한 뒤에는, 그 수를 쓰는 화면만 새로 읽고 기다린다.
  const reuse = !token && !!lastHome?.exists && (cached || homeFresh() || !USES_HOME.has(want));
  // 링크로 열었으면 첫 화면 정보와 링크 정보를 함께 묻는다(차례로 물으면 두 번 기다린다)
  const had = lastHome;
  const [home, peek] = await Promise.all([
    reuse ? lastHome : loadHome().catch((e) => {
      // 인터넷이 안 된다: 낡았더라도 들고 있던 것이 있으면 그것으로 그린다
      if (e?.code === 'network' && had?.exists && !token) return had;
      throw e;
    }),
    token ? peekInvite(token) : null,
  ]);
  if (!home.exists) return show(startView, { token, peek, suggested: home.suggested_name }, 'start');

  if (token) {
    if (peek.status === 'error') throw peek.error;
    // 이미 연결된 사람이 카톡 대화방의 그 링크를 다시 눌렀다(가장 흔한 경우), 또는 이미 물어보고 기다리는 중이다:
    // 묻지 않고 가족 화면을 연다(기다리는 중이면 거기에 '받아 주면 열려요'가 보인다).
    // 내가 보낸 링크도 막지 않는다. 대화방 공지의 링크는 보낸 사람에게도 급할 때 들어오는 길이다.
    if (peek.mine) {
      invite.clear();
      if (peek.status === 'open') toast('내가 보낸 링크예요. 누가 누르면 여기에 "들어오려고 해요"가 떠요.');
    } else if (peek.already || peek.request) invite.clear();
    else return show(joinView, { token, peek }, 'join');
  }

  const next = keep.get(NEXT_KEY);
  if (next) {
    keep.del(NEXT_KEY);
    if (currentPath() !== next) return go(next, { replace: true });
  }

  const path = currentPath();
  syncHistory(path);
  const m = /^\/p\/([0-9a-f-]{36})$/.exec(path);
  const view = path === '/' ? homeView : m ? personView
    : { '/add': addView, '/connect': connectView, '/manage': manageView, '/check': checkView, '/prepare': prepareView }[path];
  if (!view) return go('/', { replace: true });
  // 들고 있던 것으로 그린다: 우리 가족 화면이면 늘, 다른 화면이면 기기에서 꺼낸 것을 처음 쓸 때 뒤에서 새로 읽는다
  if (reuse && !cached && (path === '/' || unchecked)) revalidate();
  await show(view, { home, id: m?.[1], quiet: cached }, path, y);
}

// ── 받아 주기를 바로 알기 ─────────────────────────────────────────────────────────
// 푸시 알림이 없으므로, 열어 둔 링크가 있거나 내가 누르고 기다리는 링크가 있는 동안에는 15초마다 첫 화면 정보를 다시 읽는다.
// 우리 가족 화면이면 바로 다시 그리고, 다른 화면이면 알림으로 알려 준다.

// 서버(구글 Apps Script)는 한 번에 1~2초가 걸리고 실행 횟수에 한도가 있어서 15초마다 묻는다.
const POLL_MS = Number(globalThis.FAMSOS_POLL_MS) || 15000;
const sig = (x) => JSON.stringify([x.requests.map((r) => r.id), x.waiting.map((w) => `${w.id}:${w.status}`), x.people.map((p) => p.id)]);

async function watch() {
  const before = lastHome;
  if (document.hidden || !api.getSession() || !before?.exists) return;
  if (!(before.open_links > 0 || before.waiting.some((w) => w.status === 'pending'))) return;
  const at = api.writeCount();
  let now;
  try {
    now = await api.rpc('home');
  } catch {
    return; // 다음에 다시
  }
  if (!now.exists || sig(now) === sig(before) || lastHome !== before) return;
  if (shown === '/' && sheetOpen()) return; // 창이 열려 있으면 닫힌 뒤에 다시 본다
  setHome(now, at);
  if (shown === '/') {
    route({ keepScroll: true, cached: true });
    return;
  }
  const asked = now.requests.find((r) => !before.requests.some((x) => x.id === r.id));
  const joined = now.people.find((p) => !before.people.some((x) => x.id === p.id || (!x.id && x.name === p.name)));
  if (asked) toast(`${asked.name}님이 들어오려고 해요. 우리 가족 화면에서 받아 주세요.`);
  else if (joined) toast(`${joined.name}님과 연결됐어요`);
}

async function boot() {
  // 다른 사이트가 이 화면을 틀(iframe) 안에 넣고 누르게 꾸미지 못하게 한다(GitHub Pages 는 frame-ancestors 헤더를 달 수 없다).
  // 미리 보기(DEMO)는 claude.ai 의 틀 안에서 열린다.
  if (window.top !== window.self && !globalThis.FAMSOS_CONFIG?.DEMO) {
    return message('새 창에서 열어 주세요', '비상연락망은 다른 페이지 안에서는 열리지 않아요.', '새 창에서 열기',
      () => window.open(location.href, '_blank', 'noopener'));
  }
  if (leaveInApp()) return; // 초대 링크(#j=…)를 주소에 둔 채로 넘어간다
  captureInvite();
  if (!api.configured()) {
    return message('설정이 필요해요', 'config.js 에 Apps Script 웹 앱 주소(API_URL)와 카카오 REST API 키를 넣어 주세요. 방법은 README에 있어요.', '다시 열기', () => location.reload());
  }
  api.onSignedOut(() => {
    lastHome = null;
    store.wipe(); // 이 기기에 둔 가족의 이름과 번호를 지운다
    route();
  });
  addEventListener('hashchange', () => {
    if (/^#j=/.test(location.hash)) captureInvite(); // 앱이 열린 탭에서 초대 링크를 연 경우
    closeAllSheets();
    route();
  });
  // 오래 다른 앱에 있다가 돌아오면 가족이 고친 내용을 다시 읽는다(시트를 열어 둔 동안은 두고).
  // 목록을 보는 화면에서만 한다. 넣기나 설정처럼 적는 화면을 다시 그리면 적던 것이 지워진다
  // (카톡에서 번호를 복사해 오거나, 폰 연락처 화면에서 오래 고르다 돌아왔을 때).
  const rereadable = () => shown === '/' || (typeof shown === 'string' && shown.startsWith('/p/'));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 60_000 && rereadable() && !document.querySelector('.backdrop') && api.getSession()) {
      route({ keepScroll: true });
    }
  });

  setInterval(watch, POLL_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) watch(); // 카톡에서 링크를 보내고 돌아왔을 때
  });

  api.loadSession();
  let came = 'none';
  try {
    came = await api.finishLoginIfRedirected(); // 로그인에서 막 돌아왔다면 새 세션이 위의 것을 덮어쓴다
  } catch (e) {
    toast(errorText(e));
  }
  // 기기에 둔 사본: 들어와 있으면 꺼내서 바로 그린다. 로그아웃 상태거나 방금 새로 들어왔으면(다른 사람일 수 있다) 지운다.
  if (!api.getSession() || came === 'signed_in') store.wipe();
  else {
    lastHome = store.open();
    if (lastHome) {
      homeWrites = api.writeCount();
      unchecked = true;
    }
  }
  if (!location.hash) history.replaceState(history.state, '', '#/'); // 주소를 한 모양으로(같은 화면이 히스토리에 두 번 쌓이지 않게)
  await route();
}

boot();

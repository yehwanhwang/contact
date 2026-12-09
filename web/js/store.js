// 기기에 두는 사본과, 뒤에서 보내는 저장.
//
// 서버(구글 Apps Script)는 한 번 다녀오는 데 1~3초가 걸린다. 그래서
//   읽기  마지막으로 본 것을 이 기기에 두었다가 먼저 보여 주고, 뒤에서 새로 읽어 달라졌으면 다시 그린다.
//         급할 때 서버가 느리거나 인터넷이 약해도 마지막으로 본 번호는 바로 보인다.
//   쓰기  화면과 사본을 먼저 바꾸고 서버에는 뒤에서 차례대로 보낸다. 실패하면 되돌리고 알린다(main.js 의 later).
//
// 두는 것: 첫 화면 정보(home), 본 적이 있는 목록(p:<사람 id>), 설정의 연결(connections).
// 지우는 때: 로그아웃, 로그인 만료, 다른 사람으로 로그인, 연결이 끊긴 사람의 목록(첫 화면 정보에서 빠지면), 30일 동안 다시 읽지 못한 목록.
// 미리 보기(DEMO)에서는 기기에 남기지 않는다(보는 사람을 바꿔 가며 본다).
import * as api from './api.js';

const KEY = 'famsos.cache';
const VERSION = 1;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

const empty = () => ({ v: VERSION, home: null, docs: {} });
const clone = (x) => JSON.parse(JSON.stringify(x));
const persists = () => !globalThis.FAMSOS_CONFIG?.DEMO;

let mem = empty();
// 사본마다: 그것을 둔 때의 api.writeCount(). 그 뒤로 사본이 모르는 저장이 있었으면 낡은 것이라 새로 읽는다.
const validAt = new Map();
let rev = 0; // 이 기기에서 사본을 직접 고친 횟수. 뒤에서 읽어 온 답이 그 사이의 고침을 덮지 않게 견준다.

function save() {
  if (!persists()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(mem));
  } catch {
    /* 저장소를 못 쓰거나 꽉 찼으면 이번 방문 동안만 들고 있는다 */
  }
}

/** 로그인된 채로 앱을 열 때: 기기에 둔 사본을 꺼낸다. @returns 첫 화면 정보(없으면 null) */
export function open() {
  mem = empty();
  validAt.clear();
  if (!persists()) return null;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (raw?.v === VERSION && raw.docs && typeof raw.docs === 'object') mem = { v: VERSION, home: raw.home?.exists ? raw.home : null, docs: raw.docs };
  } catch {
    /* 깨진 사본은 버린다 */
  }
  const oldest = Date.now() - KEEP_MS;
  for (const [key, d] of Object.entries(mem.docs)) {
    if (d?.at > oldest && d.data) validAt.set(key, api.writeCount());
    else delete mem.docs[key];
  }
  return mem.home;
}

/** 로그아웃했거나 다른 사람이 들어왔다: 모두 지운다. */
export function wipe() {
  mem = empty();
  validAt.clear();
  rev += 1;
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* 무시 */
  }
}

/** 첫 화면 정보를 둔다. 거기에 없는 사람(연결이 끊긴 사람)의 목록은 지운다. */
export function putHome(home) {
  if (!home?.exists) return;
  mem.home = home;
  const seen = new Set([home.me.id, ...home.people.map((p) => p.id)]);
  for (const key of Object.keys(mem.docs)) {
    if (key.startsWith('p:') && !seen.has(key.slice(2))) dropDoc(key, false);
  }
  save();
}

export const doc = (key) => mem.docs[key]?.data ?? null;
/** 사본이 있고, 그 뒤로 사본이 모르는 저장이 없었다(바로 보여 줘도 된다) */
export const fresh = (key) => !!mem.docs[key] && validAt.get(key) === api.writeCount();

export function putDoc(key, data, at = api.writeCount()) {
  mem.docs[key] = { at: Date.now(), data };
  validAt.set(key, at);
  save();
}

export function dropDoc(key, write = true) {
  delete mem.docs[key];
  validAt.delete(key);
  if (write) save();
}

/**
 * 사본을 직접 고친다(서버에는 뒤에서 보낸다). fn 은 받은 사본을 고치거나 새것을 돌려준다.
 * 사본이 없으면 고칠 것이 없지만, 읽는 중인 답이 이 고침을 모른 채 사본이 되지 않도록 고친 횟수는 올린다.
 */
export function patchDoc(key, fn) {
  rev += 1;
  const d = mem.docs[key];
  if (!d) return false;
  const copy = clone(d.data);
  d.data = fn(copy) ?? copy;
  save();
  return true;
}

/** 직접 고친 첫 화면 정보를 둔다 */
export function patchedHome(home) {
  rev += 1;
  if (home?.exists) {
    mem.home = home;
    save();
  }
}

export const revision = () => rev;

// ── 뒤에서 보내기 ──
let outbox = Promise.resolve();
let waiting = 0;

/** 서버에 차례대로 보낸다(앞의 것이 끝난 다음에). 화면을 닫아도 이미 보낸 것은 끝까지 간다(keepalive). */
export function later(fn, payload) {
  waiting += 1;
  const job = outbox.then(() => api.rpc(fn, payload, { patched: true, keepalive: true }));
  outbox = job.catch(() => {}).finally(() => {
    waiting -= 1;
  });
  return job;
}

/** 보내는 중인 저장이 모두 끝났을 때 */
export const drained = () => outbox;
export const sending = () => waiting > 0;

// 구글 Apps Script 흉내. apps-script/Code.gs 를 그대로 읽어 Node 의 vm 안에서 돌린다.
// 실제 Apps Script 에서 쓰는 서비스만 흉내 낸다: SpreadsheetApp, Sheets(고급 서비스), CacheService, LockService,
// PropertiesService, UrlFetchApp, Utilities, ContentService.
// 실제와 맞춘 것: 시트 칸 크기를 넘는 쓰기는 거절, 캐시 값은 100KB까지, Sheets API 쓰기는 받은 글자 그대로(RAW).
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { bundle } from '../../server/build.mjs';

class Sheet {
  constructor(name) {
    this.name = name;
    this.cells = []; // 줄마다 배열
    this.maxRows = 1000;
    this.maxCols = 26;
    this.formats = [];
    this.frozen = 0;
  }

  getName() {
    return this.name;
  }

  getMaxRows() {
    return this.maxRows;
  }

  getMaxColumns() {
    return this.maxCols;
  }

  insertRowsAfter(after, n) {
    this.maxRows += n;
  }

  insertColumnsAfter(after, n) {
    this.maxCols += n;
  }

  setFrozenRows(n) {
    this.frozen = n;
  }

  /** 값이 있는 범위(빈 줄과 빈 칸을 뒤에서 잘라 낸다) */
  getDataRange() {
    const filled = (v) => v !== '' && v != null;
    let rows = 0;
    let cols = 0;
    this.cells.forEach((line, r) => line.forEach((v, c) => {
      if (filled(v)) {
        rows = Math.max(rows, r + 1);
        cols = Math.max(cols, c + 1);
      }
    }));
    rows = Math.max(rows, 1);
    cols = Math.max(cols, 1);
    return { getValues: () => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => this.cells[r]?.[c] ?? '')) };
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    if (row + numRows - 1 > this.maxRows || col + numCols - 1 > this.maxCols) throw new Error('범위가 시트 크기를 넘는다');
    return {
      setNumberFormat: (f) => this.formats.push({ row, col, numRows, numCols, f }),
      getValues: () => Array.from({ length: numRows }, (_, r) => Array.from({ length: numCols }, (_, c) => this.cells[row - 1 + r]?.[col - 1 + c] ?? '')),
      // 사람이 입력하듯(손으로 고치는 것을 흉내 낼 때만 쓴다)
      setValues: (values) => this.write(row - 1, col - 1, values),
    };
  }

  write(r0, c0, values) {
    if (r0 + values.length > this.maxRows) throw new Error(`Range exceeds grid limits. Max rows: ${this.maxRows}`);
    values.forEach((line, r) => {
      if (c0 + line.length > this.maxCols) throw new Error(`Range exceeds grid limits. Max columns: ${this.maxCols}`);
      this.cells[r0 + r] ??= [];
      line.forEach((v, c) => {
        if (typeof v !== 'string') throw new Error('이 앱은 글자만 쓴다(RAW 글자)');
        this.cells[r0 + r][c0 + c] = v;
      });
    });
  }
}

class Book {
  constructor() {
    this.id = `sheet-${randomUUID()}`;
    this.sheets = [new Sheet('시트1')];
    this.toasts = [];
  }

  getId() {
    return this.id;
  }

  getSheetByName(name) {
    return this.sheets.find((s) => s.name === name) || null;
  }

  insertSheet(name) {
    const s = new Sheet(name);
    this.sheets.push(s);
    return s;
  }

  getSheets() {
    return this.sheets;
  }

  toast(msg) {
    this.toasts.push(msg);
  }
}

/** A1 표기의 시작 칸: "'people'!A1" */
function parseRange(range) {
  const m = /^'([^']+)'!([A-Z]+)(\d+)$/.exec(range);
  if (!m) throw new Error(`모르는 범위: ${range}`);
  const col = [...m[2]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  return { name: m[1], row: Number(m[3]) - 1, col };
}

class Cache {
  constructor() {
    this.map = new Map();
    this.puts = 0;
  }

  check(k, v) {
    if (k.length > 250) throw new Error('캐시 키는 250자까지');
    if (typeof v !== 'string' || Buffer.byteLength(v) > 100 * 1024) throw new Error('Argument too large: value');
  }

  get(k) {
    const e = this.map.get(k);
    return e && e.until > Date.now() ? e.v : null;
  }

  getAll(keys) {
    const out = {};
    for (const k of keys) {
      const v = this.get(k);
      if (v != null) out[k] = v;
    }
    return out;
  }

  put(k, v, ttl = 600) {
    this.check(k, v);
    this.puts += 1;
    this.map.set(k, { v, until: Date.now() + ttl * 1000 });
  }

  putAll(obj, ttl) {
    for (const [k, v] of Object.entries(obj)) this.put(k, v, ttl);
  }

  remove(k) {
    this.map.delete(k);
  }

  /** 테스트용: 모든 조각을 밀어낸다(캐시가 사라진 것처럼) */
  evict() {
    this.map.clear();
  }
}

class Props {
  constructor(init = {}) {
    this.map = new Map(Object.entries(init));
  }

  getProperty(k) {
    return this.map.has(k) ? this.map.get(k) : null;
  }

  setProperty(k, v) {
    this.map.set(k, String(v));
    return this;
  }

  deleteProperty(k) {
    this.map.delete(k);
    return this;
  }
}

const signed = (buf) => [...buf].map((b) => (b > 127 ? b - 256 : b));

/**
 * @param opts.props  스크립트 속성
 * @param opts.fetch  UrlFetchApp.fetch 를 대신할 함수 (url, options) → { code, body }
 */
export function createGas({ props = {}, fetch = () => ({ code: 404, body: '' }) } = {}) {
  const book = new Book();
  const cache = new Cache();
  const properties = new Props(props);
  const logs = [];
  const stats = { reads: 0, writes: 0, locks: 0 };
  const menus = [];

  const tab = (s) => {
    const real = s.getDataRange.bind(s);
    s.getDataRange = () => {
      stats.reads += 1;
      return real();
    };
    return s;
  };
  book.sheets.forEach(tab);
  const insert = book.insertSheet.bind(book);
  book.insertSheet = (name) => tab(insert(name));

  const services = {
    SpreadsheetApp: {
      getActive: () => book,
      getActiveSpreadsheet: () => book,
      openById: (id) => {
        if (id !== book.id) throw new Error('모르는 시트');
        return book;
      },
      getUi: () => {
        const menu = { items: [], addItem: (label, fn) => (menu.items.push([label, fn]), menu), addToUi: () => menus.push(menu) };
        return { createMenu: (title) => ((menu.title = title), menu) };
      },
    },
    Sheets: {
      Spreadsheets: {
        Values: {
          batchUpdate(resource, id) {
            if (id !== book.id) throw new Error('모르는 시트');
            if (resource.valueInputOption !== 'RAW') throw new Error('RAW 로만 쓴다');
            stats.writes += 1;
            for (const { range, values } of resource.data) {
              const { name, row, col } = parseRange(range);
              const sheet = book.getSheetByName(name);
              if (!sheet) throw new Error(`Unable to parse range: ${range}`);
              sheet.write(row, col, values);
            }
            return {};
          },
        },
      },
    },
    CacheService: { getScriptCache: () => cache },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => ((stats.locks += 1), true),
        waitLock: () => (stats.locks += 1),
        releaseLock: () => {},
        hasLock: () => true,
      }),
    },
    PropertiesService: { getScriptProperties: () => properties },
    UrlFetchApp: {
      fetch: (url, opts = {}) => {
        const r = fetch(url, opts);
        return { getResponseCode: () => r.code, getContentText: () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) };
      },
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      getUuid: () => randomUUID(),
      computeDigest: (alg, text, charset) => signed(createHash(alg).update(String(text), charset).digest()),
      base64EncodeWebSafe: (bytes) => Buffer.from(bytes.map((b) => b & 0xff)).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    },
    ContentService: {
      MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
      createTextOutput: (s = '') => {
        const out = { content: s, mime: 'text/plain', setMimeType: (m) => ((out.mime = m), out), getContent: () => out.content };
        return out;
      },
    },
    console: {
      log: (...a) => logs.push(['log', a.join(' ')]),
      error: (...a) => logs.push(['error', a.join(' ')]),
      warn: (...a) => logs.push(['warn', a.join(' ')]),
    },
  };

  const context = vm.createContext({ ...services });
  vm.runInContext(bundle(), context, { filename: 'apps-script/Code.gs' });

  const gas = {
    book, cache, properties, logs, stats, menus, context,
    /** 앱이 보내는 것과 같은 POST. 돌려받은 JSON 글을 풀어 준다. */
    post(body) {
      const out = context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body), type: 'text/plain' } });
      return JSON.parse(out.getContent());
    },
    /** 편집기에서 함수를 실행하는 것과 같다 */
    run(name, ...args) {
      return context[name](...args);
    },
    /** 테스트 조작: 시트를 읽어 fn(db) 로 고치고 쓴 뒤 캐시를 비운다(주인이 손으로 고친 것과 같다) */
    edit(fn) {
      const loaded = context.FamsosStore.loadSheet();
      const out = fn(loaded.db);
      context.FamsosStore.save(loaded, loaded.db);
      context.FamsosStore.cacheClear();
      return out;
    },
    /** 테스트용: 시트의 지금 내용(캐시가 아니라 시트) */
    read() {
      return JSON.parse(JSON.stringify(context.FamsosStore.loadSheet().db));
    },
  };
  return gas;
}

export const CODE_PATH = new URL('../../apps-script/Code.gs', import.meta.url);
export const readBuiltCode = () => readFileSync(CODE_PATH, 'utf8');

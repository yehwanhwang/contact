/* 비상연락망 — 시트 저장소(구글 Apps Script)
 *
 * 탭 하나가 표 하나다. 첫 줄은 칸 이름이고, 모든 칸은 글자로 둔다(서식 '@').
 *  - 읽기: SpreadsheetApp 으로 탭마다 읽는다(Sheets API 할당량을 쓰지 않는다).
 *  - 쓰기: 바뀐 탭만 Sheets API 한 번(values.batchUpdate, RAW)으로 쓴다.
 *          RAW 라서 '010…'이 숫자로, '='로 시작하는 이름이 수식으로 바뀌지 않는다.
 *  - 캐시: 다 읽은 표를 CacheService 에 둔다(6시간). 쓰는 쪽은 잠근 채로 시트에서 새로 읽고, 쓴 뒤 캐시도 새로 둔다.
 *          시트를 손으로 고치면 onEdit 이 캐시를 비운다(메뉴의 '캐시 비우기'로도).
 */
var FamsosStore = (function () {
  'use strict';

  var SCHEMA = FamsosCore.SCHEMA;
  var TEXT = FamsosCore.TEXT;
  var INT = FamsosCore.INT;
  var CACHE_META = 'famsos:db';
  var CHUNK = 90000; // CacheService 값 하나는 100KB까지
  var TTL = 21600; // 6시간(CacheService 최대)

  function book() {
    var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
    return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
  }

  function cellOut(v) {
    if (v === null || v === undefined) return '';
    return String(v);
  }

  function cellIn(table, col, v) {
    var key = table + '.' + col;
    if (v instanceof Date) v = v.toISOString(); // 손으로 날짜를 넣은 칸
    if (v === null || v === undefined || v === '') return TEXT[key] ? '' : null;
    if (INT[key]) return Number(v);
    return String(v);
  }

  function readTable(ss, name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      // 새 판에서 생긴 탭(예: devices)을 setup 전에 읽으면 빈 표로 본다. 처음 쓸 때 save 가 탭을 만든다
      if (name !== 'users') return { rows: [], lines: 0 };
      throw new Error("'" + name + "' 탭이 없어요. 메뉴의 '처음 설정'(setup)을 먼저 실행해 주세요.");
    }
    var values = sh.getDataRange().getValues();
    var header = (values[0] || []).map(String);
    var cols = SCHEMA[name];
    var at = cols.map(function (c) {
      return header.indexOf(c);
    });
    var rows = [];
    for (var i = 1; i < values.length; i++) {
      var line = values[i];
      if (!line.some(function (x) {
        return x !== '' && x !== null;
      })) continue; // 빈 줄
      var row = {};
      for (var j = 0; j < cols.length; j++) row[cols[j]] = cellIn(name, cols[j], at[j] < 0 ? '' : line[at[j]]);
      rows.push(row);
    }
    return { rows: rows, lines: values.length };
  }

  /** 시트에서 모든 표를 읽는다. lines 는 탭마다 지금 쓰고 있는 줄 수(줄어든 만큼 지우려고) */
  function loadSheet() {
    var ss = book();
    var db = {};
    var lines = {};
    Object.keys(SCHEMA).forEach(function (name) {
      var t = readTable(ss, name);
      db[name] = t.rows;
      lines[name] = t.lines;
    });
    return { ss: ss, db: db, lines: lines, prints: prints(db) };
  }

  /** 표마다의 지문(바뀌었는지 견주려고) */
  function prints(db) {
    var out = {};
    Object.keys(SCHEMA).forEach(function (name) {
      out[name] = JSON.stringify(db[name] || []);
    });
    return out;
  }

  function changed(before, db) {
    var now = prints(db);
    return Object.keys(SCHEMA).filter(function (name) {
      return now[name] !== before[name];
    });
  }

  function matrix(name, rows, minLines) {
    var cols = SCHEMA[name];
    var out = [cols.slice()];
    rows.forEach(function (row) {
      out.push(cols.map(function (c) {
        return cellOut(row[c]);
      }));
    });
    var blank = cols.map(function () {
      return '';
    });
    while (out.length < minLines) out.push(blank.slice()); // 줄어든 표: 남은 옛 줄을 비운다
    return out;
  }

  /** 바뀐 탭만 한 번에 쓴다(RAW: 받은 글자 그대로). */
  function save(loaded, db) {
    var names = changed(loaded.prints, db);
    if (!names.length) return names;
    var data = names.map(function (name) {
      var values = matrix(name, db[name], loaded.lines[name]);
      var sh = loaded.ss.getSheetByName(name);
      if (!sh) {
        sh = loaded.ss.insertSheet(name);
        sh.getRange(1, 1, sh.getMaxRows(), values[0].length).setNumberFormat('@');
        sh.setFrozenRows(1);
      }
      if (sh.getMaxRows() < values.length) sh.insertRowsAfter(sh.getMaxRows(), values.length - sh.getMaxRows());
      if (sh.getMaxColumns() < values[0].length) sh.insertColumnsAfter(sh.getMaxColumns(), values[0].length - sh.getMaxColumns());
      return { range: "'" + name + "'!A1", values: values };
    });
    Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW', data: data }, loaded.ss.getId());
    return names;
  }

  // ── 캐시 ──

  function cache() {
    return CacheService.getScriptCache();
  }

  function cacheGet() {
    try {
      var meta = JSON.parse(cache().get(CACHE_META) || 'null');
      if (!meta || !meta.v || !(meta.n > 0)) return null;
      var keys = [];
      for (var i = 0; i < meta.n; i++) keys.push(meta.v + ':' + i);
      var got = cache().getAll(keys);
      var parts = [];
      for (var k = 0; k < keys.length; k++) {
        if (typeof got[keys[k]] !== 'string') return null; // 일부가 밀려났다
        parts.push(got[keys[k]]);
      }
      return JSON.parse(parts.join(''));
    } catch (e) {
      return null;
    }
  }

  function cachePut(db) {
    try {
      var json = JSON.stringify(db);
      var v = 'famsos:' + Utilities.getUuid();
      var chunks = {};
      var n = 0;
      for (var at = 0; at < json.length; at += CHUNK) chunks[v + ':' + n++] = json.slice(at, at + CHUNK);
      cache().putAll(chunks, TTL);
      cache().put(CACHE_META, JSON.stringify({ v: v, n: n }), TTL); // 조각을 다 둔 다음에 가리킨다
    } catch (e) {
      cacheClear(); // 캐시를 못 쓰면 시트에서 읽는다
    }
  }

  function cacheClear() {
    try {
      cache().remove(CACHE_META);
    } catch (e) {
      /* 캐시를 못 쓰면 그대로 둔다 */
    }
  }

  /**
   * 읽기만 하는 요청용. 캐시가 있으면 캐시를, 없으면 잠근 채로 시트에서 읽어 캐시에 둔다
   * (잠그지 않고 캐시를 채우면, 그 사이 쓴 새 내용을 옛 내용으로 덮을 수 있다).
   */
  function read(withLock) {
    var db = cacheGet();
    if (db) return db;
    return withLock(function () {
      var again = cacheGet();
      if (again) return again;
      var loaded = loadSheet();
      cachePut(loaded.db);
      return loaded.db;
    });
  }

  /** 시트를 처음 쓰도록 탭과 칸 이름을 만든다. 이미 있으면 그대로 두고 빠진 것만 채운다. */
  function setup() {
    var ss = book();
    var made = [];
    Object.keys(SCHEMA).forEach(function (name) {
      var cols = SCHEMA[name];
      var sh = ss.getSheetByName(name);
      if (!sh) {
        sh = ss.insertSheet(name);
        made.push(name);
      }
      if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
      // 모든 칸을 글자로(손으로 고쳐도 010… 이 숫자로 바뀌지 않게)
      sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
      sh.setFrozenRows(1);
    });
    var loaded = loadSheet();
    var db = loaded.db;
    if (!db.holidays.length) db.holidays = FamsosCore.HOLIDAYS.map(function (h) {
      return { year: h.year, name: h.name, starts: h.starts, ends: h.ends };
    });
    // 칸 이름 줄은 늘 다시 쓴다(표가 비어 있어도)
    loaded.prints = {};
    save(loaded, db);
    cacheClear();
    return made;
  }

  return {
    book: book, loadSheet: loadSheet, save: save, read: read, prints: prints, changed: changed,
    cachePut: cachePut, cacheClear: cacheClear, setup: setup,
  };
})();

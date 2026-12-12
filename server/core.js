/* 비상연락망 — 서버 규칙(core)
 *
 * 구글 Apps Script(실제 서버), 개발 서버, 테스트, 미리 보기가 이 파일 하나를 함께 쓴다.
 * 데이터는 표(시트의 탭) 묶음 db = { people: [...], contacts: [...], ... } 이고, 함수는 db 를 고친다.
 * 저장은 부르는 쪽이 한다: 함수가 오류를 던지면 db 를 버리고(아무것도 저장하지 않고), 끝까지 가면 바뀐 표를 저장한다.
 *
 * 권한 규칙은 셋뿐이다.
 *  1. 나와 같은 연결(circle)에 들어 있는 사람의 목록은 볼 수 있다. 연결의 연결은 안 된다.
 *  2. 목록은 주인만 고친다. 누가 봤는지는 주인만 읽는다.
 *  3. 링크로 들어오려는 사람은 링크를 만든 사람만 받아 줄 수 있다.
 *
 * Apps Script에서도 돌아야 하므로 ES2017까지의 문법만 쓴다(?. ?? 객체 펼치기 flat 없이).
 */
var FamsosCore = (function () {
  'use strict';

  var LIM = {
    contacts: 20, // 한 사람의 비상연락처
    people: 50, // 한 사람이 볼 수 있는 사람
    circle_size: 20, // 연결 하나의 인원
    circles: 30, // 한 사람이 들어간 연결
    open_links: 10, // 한 사람이 열어 둔 링크
    knocks: 20, // 링크 하나에 받아 주기를 기다릴 수 있는 사람
    events: 30, // 목록 하나에 남겨 두는 본 기록
    devices: 10, // 한 사람이 알림을 받는 기기
  };
  var MIN = 60000;
  var HOUR = 60 * MIN;
  var DAY = 24 * HOUR;
  var SESSION_DAYS = 365; // 로그인은 마지막으로 쓴 날부터 1년

  // 시트의 탭과 칸. 칸의 순서가 시트의 열 순서다.
  var SCHEMA = {
    users: ['id', 'nickname', 'created_at'],
    sessions: ['token_hash', 'user_id', 'created_at', 'expires_at'],
    people: ['id', 'user_id', 'name', 'checked_at', 'prepared_at', 'created_at', 'updated_at', 'phone'], // phone: 내 전화번호(연결된 가족의 화면에 보인다)
    contacts: ['id', 'person_id', 'name', 'phone', 'tag', 'created_at', 'updated_at'],
    circles: ['id', 'owner_id', 'created_at'],
    members: ['circle_id', 'person_id', 'joined_at'],
    invites: ['id', 'token_hash', 'from_person', 'circle_id', 'revoked_at', 'expires_at', 'created_at'],
    requests: ['id', 'invite_id', 'person_id', 'answer', 'answered_at', 'created_at'],
    events: ['id', 'person_id', 'actor_id', 'actor_name', 'created_at'],
    holidays: ['year', 'name', 'starts', 'ends'],
    // 앱 알림을 받는 기기: FCM 등록 토큰, 그 기기의 로그인(sessions.token_hash). 로그아웃하면 함께 지운다
    devices: ['fcm_token', 'user_id', 'session_hash', 'platform', 'created_at', 'updated_at'],
    meta: ['key', 'value'], // last_stamp: 마지막으로 찍은 시각(ms). 같은 1ms 안의 호출도 순서가 남게
  };
  // 빈 칸을 null 이 아니라 빈 글자로 읽는 칸, 숫자로 읽는 칸
  var TEXT = { 'users.nickname': true, 'contacts.tag': true, 'events.actor_name': true };
  var INT = { 'events.id': true, 'holidays.year': true };

  // 설·추석 연휴(한국천문연구원 음양력 기준). 점검 기간은 연휴 앞뒤 일주일.
  var HOLIDAYS = [
    [2026, '설', '2026-02-16', '2026-02-18'], [2026, '추석', '2026-09-24', '2026-09-26'],
    [2027, '설', '2027-02-06', '2027-02-08'], [2027, '추석', '2027-09-14', '2027-09-16'],
    [2028, '설', '2028-01-26', '2028-01-28'], [2028, '추석', '2028-10-02', '2028-10-04'],
    [2029, '설', '2029-02-12', '2029-02-14'], [2029, '추석', '2029-09-21', '2029-09-23'],
    [2030, '설', '2030-02-02', '2030-02-04'], [2030, '추석', '2030-09-11', '2030-09-13'],
    [2031, '설', '2031-01-22', '2031-01-24'], [2031, '추석', '2031-09-30', '2031-10-02'],
  ].map(function (h) {
    return { year: h[0], name: h[1], starts: h[2], ends: h[3] };
  });

  function emptyDb() {
    var db = {};
    Object.keys(SCHEMA).forEach(function (t) {
      db[t] = [];
    });
    db.holidays = HOLIDAYS.map(function (h) {
      return Object.assign({}, h);
    });
    return db;
  }

  // 오류: 앱이 코드를 한국어 문구로 바꾼다. 'bad_request:items' 처럼 뒤에 칸 이름이 붙을 수 있다.
  function CoreError(code) {
    this.name = 'CoreError';
    this.code = code;
    this.message = code;
  }
  CoreError.prototype = Object.create(Error.prototype);
  CoreError.prototype.constructor = CoreError;
  function fail(code) {
    throw new CoreError(code);
  }

  var UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
  var TOKEN = /^[A-Za-z0-9_-]{43}$/;
  var FCM_TOKEN = /^[A-Za-z0-9_:.-]{20,4096}$/;
  var PLATFORMS = { android: true };
  var PHONE = /^(\+[0-9]{8,15}|0[0-9]{8,11}|1[5-9][0-9]{6})$/;
  // 제어 문자와 보이지 않는 폭·방향 문자
  var INVISIBLE = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁩﻿]/g;

  var has = function (o, k) {
    return o != null && Object.prototype.hasOwnProperty.call(o, k);
  };
  var len = function (s) {
    return Array.from(s).length; // 글자 수(한글 한 자 = 1)
  };
  function clean(v) {
    return String(v == null ? '' : v).replace(INVISIBLE, ' ').replace(/\s+/g, ' ').trim();
  }
  function cut(s, max) {
    return Array.from(s).slice(0, max).join('');
  }
  var isObj = function (v) {
    return v != null && typeof v === 'object' && !Array.isArray(v);
  };

  function argUuid(p, k) {
    var v = isObj(p) ? p[k] : undefined;
    if (typeof v !== 'string' || !UUID.test(v)) fail('bad_request:' + k);
    return v.toLowerCase();
  }
  function argText(p, k, max) {
    if (!isObj(p) || !has(p, k) || p[k] === null) return '';
    if (typeof p[k] !== 'string') fail('bad_request:' + k);
    var v = clean(p[k]);
    if (len(v) > max) fail('bad_request:' + k);
    return v;
  }
  function argName(p, k, max) {
    var v = isObj(p) ? p[k] : undefined;
    if (typeof v !== 'string') fail('name_required');
    v = clean(v);
    if (v === '') fail('name_required');
    if (len(v) > max) fail('name_too_long');
    return v;
  }
  function argPhone(p, k) {
    var v = isObj(p) ? p[k] : undefined;
    if (typeof v !== 'string' || !PHONE.test(v)) fail('bad_phone');
    return v;
  }

  // ── 시간 ──
  var iso = function (ms) {
    return new Date(ms).toISOString();
  };
  var ms = function (s) {
    return s ? Date.parse(s) : NaN;
  };
  var kstDay = function (t) {
    return new Date(t + 9 * HOUR).toISOString().slice(0, 10);
  };
  var addDays = function (day, n) {
    return new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  };
  var kstMidnight = function (day) {
    return Date.parse(day + 'T00:00:00+09:00');
  };

  /**
   * env: now() 지금 시각(ms), uuid() 새 id, token() 무작위 43자(base64url), hash(글) SHA-256 16진수
   */
  function create(env) {
    function Call(db) {
      // 새로 생긴 표(예: devices)가 옛 캐시나 아직 setup 하지 않은 시트에 없어도 돌게
      Object.keys(SCHEMA).forEach(function (t) {
        if (!db[t]) db[t] = [];
      });
      this.db = db;
      this.now = env.now();
      var row = (db.meta || []).find(function (m) {
        return m.key === 'last_stamp';
      });
      this.last = row ? Number(row.value) || 0 : 0;
      this.stamped = false;
    }
    var C = Call.prototype;

    /** 넣은 순서가 남는 시각: 앞서 찍은 어떤 시각보다도 늦다(같은 1ms 안의 호출끼리도) */
    C.stamp = function () {
      var t = Math.max(env.now(), this.now, this.last + 1);
      this.last = t;
      this.stamped = true;
      return iso(t);
    };
    C.saveStamp = function () {
      if (!this.stamped) return;
      if (!this.db.meta) this.db.meta = [];
      var row = this.db.meta.find(function (m) {
        return m.key === 'last_stamp';
      });
      if (row) row.value = String(this.last);
      else this.db.meta.push({ key: 'last_stamp', value: String(this.last) });
    };
    C.nowIso = function () {
      return iso(this.now);
    };

    // ── 찾기 ──
    C.person = function (id) {
      return this.db.people.find(function (p) {
        return p.id === id;
      }) || null;
    };
    C.circle = function (id) {
      return id ? this.db.circles.find(function (c) {
        return c.id === id;
      }) || null : null;
    };
    C.invite = function (id) {
      return this.db.invites.find(function (v) {
        return v.id === id;
      }) || null;
    };
    C.nameOf = function (id) {
      var p = this.person(id);
      return p ? p.name : '';
    };
    C.member = function (cid, pid) {
      return this.db.members.find(function (m) {
        return m.circle_id === cid && m.person_id === pid;
      }) || null;
    };
    /** 연결의 구성원(들어온 순서) */
    C.membersOf = function (cid) {
      return this.db.members.filter(function (m) {
        return m.circle_id === cid;
      }).sort(function (a, b) {
        return a.joined_at < b.joined_at ? -1 : a.joined_at > b.joined_at ? 1 : a.person_id < b.person_id ? -1 : 1;
      });
    };
    C.circlesOf = function (pid) {
      return this.db.members.filter(function (m) {
        return m.person_id === pid;
      });
    };

    // 규칙 1: viewer 가 target 의 목록을 볼 수 있는가(본인이거나, 같은 연결에 함께 들어 있다)
    C.canSee = function (a, b) {
      if (a === b) return true;
      var self = this;
      return this.circlesOf(a).some(function (m) {
        return !!self.member(m.circle_id, b);
      });
    };
    /** 내가 볼 수 있는 사람들(나 빼고) */
    C.peopleOf = function (pid) {
      var self = this;
      var seen = {};
      this.circlesOf(pid).forEach(function (m) {
        self.membersOf(m.circle_id).forEach(function (x) {
          if (x.person_id !== pid) seen[x.person_id] = true;
        });
      });
      return Object.keys(seen);
    };
    /** 새로 서로 보게 될 두 사람이 한도 안인지 */
    C.checkRoom = function (a, b) {
      if (this.canSee(a, b)) return;
      if (this.peopleOf(a).length >= LIM.people || this.peopleOf(b).length >= LIM.people) fail('too_many_people');
      if (this.circlesOf(b).length >= LIM.circles) fail('too_many_circles');
    };
    C.contactsOf = function (pid) {
      return this.db.contacts.filter(function (k) {
        return k.person_id === pid;
      });
    };

    // ── 명절과 확인한 날 ──
    C.seasonOf = function (day) {
      return this.db.holidays.slice().sort(function (a, b) {
        return a.starts < b.starts ? -1 : 1;
      }).find(function (h) {
        return day >= addDays(h.starts, -7) && day <= addDays(h.ends, 7);
      }) || null;
    };
    /** 확인한 날을 가족에게 보여 줄 모양으로. 열 달(300일)이 지났거나 확인한 적이 없으면 stale. */
    C.checkedInfo = function (at) {
      if (!at) return { at: null, season: null, stale: true };
      var h = this.seasonOf(kstDay(ms(at)));
      return { at: at, season: h ? h.year + '년 ' + h.name : null, stale: ms(at) < this.now - 300 * DAY };
    };
    C.touch = function (pid) {
      var p = this.person(pid);
      p.checked_at = this.nowIso();
    };

    // ── 기록 ──
    /** 본 기록. 자기 목록을 자기가 본 것은 남기지 않는다. 한 시간에 한 번. 목록마다 마지막 30개만 둔다. */
    C.logView = function (pid, actor) {
      if (pid === actor) return;
      var since = this.now - HOUR;
      var recent = this.db.events.some(function (e) {
        return e.person_id === pid && e.actor_id === actor && ms(e.created_at) > since;
      });
      if (recent) return;
      var id = this.db.events.reduce(function (n, e) {
        return Math.max(n, Number(e.id) || 0);
      }, 0) + 1;
      this.db.events.push({ id: id, person_id: pid, actor_id: actor, actor_name: this.nameOf(actor), created_at: this.nowIso() });
      var mine = this.db.events.filter(function (e) {
        return e.person_id === pid;
      }).sort(function (a, b) {
        return b.id - a.id;
      });
      if (mine.length > LIM.events) {
        var drop = {};
        mine.slice(LIM.events).forEach(function (e) {
          drop[e.id] = true;
        });
        this.db.events = this.db.events.filter(function (e) {
          return !drop[e.id];
        });
      }
    };

    // ── 연결 ──
    C.newCircle = function (owner, others) {
      var id = env.uuid();
      this.db.circles.push({ id: id, owner_id: owner, created_at: this.stamp() });
      var self = this;
      [owner].concat(others).forEach(function (pid) {
        if (!self.member(id, pid)) self.db.members.push({ circle_id: id, person_id: pid, joined_at: self.stamp() });
      });
      return id;
    };
    C.dropInvites = function (pred) {
      var gone = {};
      this.db.invites = this.db.invites.filter(function (v) {
        if (pred(v)) {
          gone[v.id] = true;
          return false;
        }
        return true;
      });
      this.db.requests = this.db.requests.filter(function (r) {
        return !gone[r.invite_id];
      });
    };
    C.dropCircle = function (cid) {
      this.db.circles = this.db.circles.filter(function (c) {
        return c.id !== cid;
      });
      this.db.members = this.db.members.filter(function (m) {
        return m.circle_id !== cid;
      });
      this.db.invites.forEach(function (v) {
        if (v.circle_id === cid) v.circle_id = null;
      });
    };
    /**
     * 연결에서 사람이 빠질 때(나가기, 내보내기, 탈퇴 모두):
     * 빠진 사람이 이 연결로 낸 링크는 닫고(기다리던 사람도 함께 지운다), 두 사람보다 적게 남으면 연결째 지우고,
     * 연결을 만든 사람이 빠졌으면 가장 먼저 들어온 사람이 이어받는다.
     */
    C.removeMember = function (cid, pid) {
      if (!this.member(cid, pid)) return false;
      this.db.members = this.db.members.filter(function (m) {
        return !(m.circle_id === cid && m.person_id === pid);
      });
      var c = this.circle(cid);
      if (!c) return true;
      this.dropInvites(function (v) {
        return v.circle_id === cid && v.from_person === pid;
      });
      var left = this.membersOf(cid);
      if (left.length < 2) this.dropCircle(cid);
      else if (!c.owner_id || c.owner_id === pid) c.owner_id = left[0].person_id;
      return true;
    };

    // ── 링크 ──
    C.inviteByToken = function (token) {
      var h = env.hash(token);
      return this.db.invites.find(function (v) {
        return v.token_hash === h;
      }) || null;
    };
    C.inviteStatus = function (v) {
      if (!v || v.revoked_at) return 'gone';
      if (ms(v.expires_at) <= this.now) return 'expired';
      return 'open';
    };
    C.isOpen = function (v) {
      return !v.revoked_at && ms(v.expires_at) > this.now;
    };
    /** 기다리는 요청: 아직 답이 없고 7일이 지나지 않았다 */
    C.pending = function (r) {
      return !r.answered_at && ms(r.created_at) > this.now - 7 * DAY;
    };
    C.requestOf = function (invId, pid) {
      return this.db.requests.find(function (r) {
        return r.invite_id === invId && r.person_id === pid;
      }) || null;
    };
    /**
     * 이 링크로 이미 들어와 있는가: 링크의 연결에 들어 있거나(링크에 아직 연결이 없으면 링크를 만든 사람과 서로 보거나),
     * '나하고만 보기'로 받아 줬고 지금도 서로 본다. 들어왔다가 나간(내보내진) 사람은 다시 물어봐야 한다.
     */
    C.joined = function (v, pid) {
      var c = this.circle(v.circle_id);
      var base = c ? !!this.member(c.id, pid) : this.canSee(pid, v.from_person);
      if (base) return true;
      var r = this.requestOf(v.id, pid);
      return !!r && r.answer === 'alone' && this.canSee(pid, v.from_person);
    };
    C.openLinksOf = function (pid) {
      var self = this;
      return this.db.invites.filter(function (v) {
        return v.from_person === pid && self.isOpen(v);
      });
    };

    // ── 로그인한 사람 ──
    C.me = function () {
      if (!this.uid) fail('not_authenticated');
      var uid = this.uid;
      var p = this.db.people.find(function (x) {
        return x.user_id === uid;
      });
      if (!p) fail('no_account');
      return p.id;
    };

    // ── 서버 함수: 앱이 부르는 것(이름과 답의 모양은 앱의 js/views 가 기대하는 그대로) ──
    var FN = {};

    // 첫 화면에 필요한 것을 한 번에: 나, 내가 볼 수 있는 사람들, 받아 줄 사람, 내가 기다리는 링크, 점검 기간.
    FN.home = function () {
      if (!this.uid) fail('not_authenticated');
      var uid = this.uid;
      var self = this;
      var me = this.db.people.find(function (p) {
        return p.user_id === uid;
      });
      if (!me) {
        // 카카오 닉네임을 이름 칸에 미리 채워 준다(바꿀 수 있다).
        var u = this.db.users.find(function (x) {
          return x.id === uid;
        });
        return { exists: false, suggested_name: cut(clean(u ? u.nickname : ''), 20) };
      }
      var mine = this.circlesOf(me.id).map(function (m) {
        return m.circle_id;
      });
      var people = this.peopleOf(me.id).map(function (id) {
        var o = self.person(id);
        var since = null;
        mine.forEach(function (cid) {
          var a = self.member(cid, me.id);
          var b = self.member(cid, id);
          if (!a || !b) return;
          var t = a.joined_at > b.joined_at ? a.joined_at : b.joined_at;
          if (since === null || t < since) since = t;
        });
        return { o: o, since: since };
      }).filter(function (x) {
        return x.o;
      }).sort(function (a, b) {
        return a.since < b.since ? -1 : a.since > b.since ? 1 : a.o.name < b.o.name ? -1 : a.o.name > b.o.name ? 1 : 0;
      }).map(function (x) {
        return { id: x.o.id, name: x.o.name, count: self.contactsOf(x.o.id).length, checked: self.checkedInfo(x.o.checked_at) };
      });

      var byCreated = function (a, b) {
        return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0;
      };
      // 내 링크를 누르고 받아 주기를 기다리는 사람. with = 함께 보기를 고르면 서로 보게 될 사람(나 빼고)
      var requests = this.db.requests.filter(function (r) {
        var v = self.invite(r.invite_id);
        return v && v.from_person === me.id && self.pending(r) && self.person(r.person_id);
      }).sort(byCreated).map(function (r) {
        var v = self.invite(r.invite_id);
        var c = self.circle(v.circle_id);
        return {
          id: r.id, name: self.nameOf(r.person_id), at: r.created_at,
          with: c ? self.membersOf(c.id).filter(function (m) {
            return m.person_id !== me.id;
          }).map(function (m) {
            return self.nameOf(m.person_id);
          }) : [],
          connected: self.canSee(me.id, r.person_id),
        };
      });
      // 내가 누르고 기다리는 링크. 받지 않았다는 답은 일주일 동안 보여 준다.
      var waiting = this.db.requests.filter(function (r) {
        if (r.person_id !== me.id || !self.invite(r.invite_id)) return false;
        return self.pending(r) || (r.answer === 'no' && ms(r.answered_at) > self.now - 7 * DAY);
      }).sort(byCreated).map(function (r) {
        return { id: r.id, from: self.nameOf(self.invite(r.invite_id).from_person), at: r.created_at, status: r.answer === 'no' ? 'no' : 'pending' };
      });

      var h = this.seasonOf(kstDay(this.now));
      return {
        exists: true,
        me: { id: me.id, name: me.name, phone: me.phone || null, count: this.contactsOf(me.id).length, checked: this.checkedInfo(me.checked_at), prepared: !!me.prepared_at },
        people: people,
        requests: requests,
        waiting: waiting,
        open_links: this.openLinksOf(me.id).length,
        season: h ? {
          name: h.name, year: h.year, starts: h.starts, ends: h.ends,
          checked: !!me.checked_at && ms(me.checked_at) >= kstMidnight(addDays(h.starts, -7)),
        } : null,
      };
    };

    // 처음 들어온 사람이 가족에게 보일 이름을 정한다. 두 번 불려도 처음 것을 그대로 둔다.
    FN.account_create = function (p) {
      if (!this.uid) fail('not_authenticated');
      var name = argName(p, 'name', 20);
      var uid = this.uid;
      var found = this.db.people.find(function (x) {
        return x.user_id === uid;
      });
      if (found) return { id: found.id };
      var t = this.stamp();
      // 전화번호는 앱이 함께 받는다. 번호 칸이 없던 때의 앱도 받아 준다(나중에 첫 화면에서 적는다).
      var phone = isObj(p) && p.phone != null && p.phone !== '' ? argPhone(p, 'phone') : null;
      var row = { id: env.uuid(), user_id: uid, name: name, checked_at: null, prepared_at: null, created_at: t, updated_at: t, phone: phone };
      this.db.people.push(row);
      return { id: row.id };
    };

    // 나에 대한 설정: 이름, 내 전화번호, '급할 때 바로 찾게'를 마쳤는지
    FN.me_update = function (p) {
      var me = this.person(this.me());
      if (has(p, 'phone')) {
        me.phone = argPhone(p, 'phone');
        me.updated_at = this.nowIso();
      }
      if (has(p, 'name')) {
        me.name = argName(p, 'name', 20);
        me.updated_at = this.nowIso();
      }
      if (isObj(p) && (p.prepared === true || p.prepared === 'true') && !me.prepared_at) me.prepared_at = this.nowIso();
      return { ok: true };
    };

    // 점검: "이 분들 그대로예요"
    FN.check_done = function () {
      var me = this.me();
      this.touch(me);
      return { checked: this.checkedInfo(this.person(me).checked_at) };
    };

    // 한 사람의 화면: 비상연락처. 내 목록이면 본 기록도, 아니면 본 기록을 하나 남긴다(한 시간에 한 번).
    FN.person_get = function (p) {
      var me = this.me();
      var id = argUuid(p, 'id');
      var who = this.person(id);
      if (!who || !this.canSee(me, id)) fail('not_found');
      var log = null;
      if (id !== me) this.logView(id, me);
      else {
        log = this.db.events.filter(function (e) {
          return e.person_id === id;
        }).sort(function (a, b) {
          return b.id - a.id;
        }).slice(0, LIM.events).map(function (e) {
          return { actor: e.actor_name, at: e.created_at };
        });
      }
      // 그 사람과 연결된 가족은 따로 넣지 않아도 여기에 보인다: 이름과 그 사람이 적은 제 전화번호만.
      // (그 가족의 비상연락처 목록은 여전히 그 가족과 연결된 사람만 본다.)
      // 보는 사람 자신은 뺀다. 번호가 이미 비상연락처에 있으면 두 번 보이지 않게 뺀다. 번호를 아직 안 적은 가족은 이름만.
      var self = this;
      var listed = {};
      this.contactsOf(id).forEach(function (k) {
        listed[k.phone] = true;
      });
      var family = this.peopleOf(id).filter(function (x) {
        return x !== me && x !== id;
      }).map(function (x) {
        return self.person(x);
      }).filter(function (o) {
        return o && !(o.phone && listed[o.phone]);
      }).sort(function (a, b) {
        return a.name < b.name ? -1 : a.name > b.name ? 1 : a.id < b.id ? -1 : 1;
      }).map(function (o) {
        return { id: o.id, name: o.name, phone: o.phone || null };
      });
      return {
        id: who.id, name: who.name, is_me: who.id === me, phone: who.phone || null, checked: this.checkedInfo(who.checked_at),
        family: family,
        contacts: this.contactsOf(id).sort(function (a, b) {
          return a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : a.id < b.id ? -1 : 1;
        }).map(function (k) {
          return { id: k.id, name: k.name, phone: k.phone, tag: k.tag || '' };
        }),
        log: log,
      };
    };

    // ── 내 비상연락처(나만 고친다. 고치면 확인한 날도 오늘이 된다) ──

    // 여러 명을 한 번에 넣는다(폰 연락처에서 고른 사람들). 같은 번호가 이미 있으면 건너뛴다.
    FN.contacts_add = function (p) {
      var me = this.me();
      var items = isObj(p) ? p.items : undefined;
      if (!Array.isArray(items) || items.length < 1 || items.length > 20) fail('bad_request:items');
      var added = 0;
      var skipped = 0;
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        var name = argName(it, 'name', 30);
        var phone = argPhone(it, 'phone');
        var tag = argText(it, 'tag', 20);
        var mine = this.contactsOf(me);
        if (mine.some(function (k) {
          return k.phone === phone;
        })) {
          skipped += 1;
          continue;
        }
        if (mine.length >= LIM.contacts) fail('too_many_contacts');
        var t = this.stamp();
        this.db.contacts.push({ id: env.uuid(), person_id: me, name: name, phone: phone, tag: tag, created_at: t, updated_at: t });
        added += 1;
      }
      if (added > 0) this.touch(me);
      return { added: added, skipped: skipped };
    };

    FN.contact_update = function (p) {
      var me = this.me();
      var id = argUuid(p, 'id');
      var old = this.db.contacts.find(function (k) {
        return k.id === id && k.person_id === me;
      });
      if (!old) fail('not_found');
      var name = argName(p, 'name', 30);
      var phone = argPhone(p, 'phone');
      var tag = argText(p, 'tag', 20);
      if (phone !== old.phone && this.contactsOf(me).some(function (k) {
        return k.phone === phone;
      })) fail('duplicate_phone');
      old.name = name;
      old.phone = phone;
      old.tag = tag;
      old.updated_at = this.nowIso();
      this.touch(me);
      return { ok: true };
    };

    FN.contact_remove = function (p) {
      var me = this.me();
      var id = argUuid(p, 'id');
      var before = this.db.contacts.length;
      this.db.contacts = this.db.contacts.filter(function (k) {
        return !(k.id === id && k.person_id === me);
      });
      if (this.db.contacts.length === before) fail('not_found');
      this.touch(me);
      return { ok: true };
    };

    // ── 링크 ──

    // 새 링크. circle_id 를 주면 그 연결에 더 초대하는 링크(연결을 받아 준 사람만, 연결마다 하나만 열어 둔다).
    FN.invite_create = function (p) {
      var me = this.me();
      var self = this;
      var cid = null;
      if (isObj(p) && has(p, 'circle_id') && p.circle_id !== null) {
        cid = argUuid(p, 'circle_id');
        var c = this.circle(cid);
        if (!c || c.owner_id !== me) fail('not_owner');
        var now = this.nowIso();
        this.db.invites.forEach(function (v) {
          if (v.circle_id === cid && self.isOpen(v)) v.revoked_at = now;
        });
      }
      // 닫힌 지 30일이 지난 내 링크는 치운다
      this.dropInvites(function (v) {
        return v.from_person === me && ms(v.expires_at) < self.now - 30 * DAY;
      });
      if (this.openLinksOf(me).length >= LIM.open_links) fail('too_many_links');
      var token = env.token();
      var row = {
        id: env.uuid(), token_hash: env.hash(token), from_person: me, circle_id: cid, revoked_at: null,
        expires_at: iso(this.now + 7 * DAY), created_at: this.stamp(),
      };
      this.db.invites.push(row);
      return { id: row.id, token: token, expires_at: row.expires_at };
    };

    // 링크를 연 사람에게 보여 줄 것. 로그인하지 않아도 부를 수 있다(보낸 사람 이름만).
    // 들어와 있는 사람이면: 내가 만든 링크인지(mine), 이미 들어와 있는지(already), 내가 누르고 기다리는 중인지(request).
    // 링크가 닫혔어도 already 를 알려 준다: 가족은 늘 같은 링크를 다시 눌러 들어온다.
    FN.invite_peek = function (p) {
      var token = isObj(p) ? p.token : undefined;
      if (typeof token !== 'string' || !TOKEN.test(token)) return { status: 'gone' };
      var v = this.inviteByToken(token);
      if (!v) return { status: 'gone' };
      var status = this.inviteStatus(v);
      var res = { status: status };
      if (status === 'open') {
        res.from = this.nameOf(v.from_person);
        res.expires_at = v.expires_at;
      }
      var uid = this.uid;
      var meRow = uid ? this.db.people.find(function (x) {
        return x.user_id === uid;
      }) : null;
      if (meRow) {
        var me = meRow.id;
        var r = this.requestOf(v.id, me);
        res.mine = v.from_person === me;
        res.already = v.from_person !== me && this.joined(v, me);
        res.request = !r ? null : r.answer === 'no' ? 'no' : this.pending(r) ? 'pending' : !r.answer ? 'expired' : null;
      }
      return res;
    };

    // 링크를 누른 사람이 문을 두드린다. 링크를 만든 사람이 받아 줄 때까지 기다린다.
    FN.invite_knock = function (p) {
      var me = this.me();
      var token = isObj(p) ? p.token : undefined;
      if (typeof token !== 'string' || !TOKEN.test(token)) fail('bad_request:token');
      var v = this.inviteByToken(token);
      var status = this.inviteStatus(v);
      if (status !== 'open') fail('invite_' + status); // invite_gone, invite_expired
      if (v.from_person === me) fail('own_invite');
      if (this.joined(v, me)) return { status: 'already' };
      var r = this.requestOf(v.id, me);
      if (r) {
        if (r.answer === 'no') return { status: 'no' };
        if (r.answer || !this.pending(r)) {
          // 들어왔다가 나갔거나, 7일이 지나도록 답이 없었다: 다시 물어본다
          r.answer = null;
          r.answered_at = null;
          r.created_at = this.stamp();
        }
        return { status: 'pending' };
      }
      var self = this;
      var waiting = this.db.requests.filter(function (x) {
        return x.invite_id === v.id && self.pending(x);
      }).length;
      if (waiting >= LIM.knocks) fail('too_many_knocks');
      this.db.requests.push({ id: env.uuid(), invite_id: v.id, person_id: me, answer: null, answered_at: null, created_at: this.stamp() });
      return { status: 'pending' };
    };

    // 링크를 만든 사람이 답한다.
    //  together: 이 링크로 받아 준 사람들과 한 연결에 넣는다(처음 받아 주면 연결이 새로 생긴다)
    //  alone   : 나와 둘이서만 연결한다(이미 서로 보고 있으면 그대로 둔다)
    //  no      : 받지 않는다
    FN.request_answer = function (p) {
      var me = this.me();
      var answer = isObj(p) ? p.answer : undefined;
      if (['together', 'alone', 'no'].indexOf(answer) < 0) fail('bad_request:answer');
      var id = argUuid(p, 'id');
      var self = this;
      var r = this.db.requests.find(function (x) {
        if (x.id !== id) return false;
        var v = self.invite(x.invite_id);
        return !!v && v.from_person === me;
      });
      if (!r) fail('not_found');
      if (!this.pending(r)) fail('request_gone');
      var inv = this.invite(r.invite_id);
      var who = r.person_id;

      if (answer === 'together') {
        this.checkRoom(me, who);
        var c = this.circle(inv.circle_id);
        if (!c) {
          inv.circle_id = this.newCircle(me, [who]);
        } else {
          var members = this.membersOf(c.id);
          if (members.length >= LIM.circle_size) fail('circle_full');
          // 같은 연결의 다른 사람들과도 서로 보게 된다
          members.forEach(function (m) {
            self.checkRoom(m.person_id, who);
          });
          if (!this.member(c.id, who)) this.db.members.push({ circle_id: c.id, person_id: who, joined_at: this.stamp() });
        }
      } else if (answer === 'alone') {
        if (!this.canSee(me, who)) {
          this.checkRoom(me, who);
          this.newCircle(me, [who]);
        }
      }
      r.answer = answer;
      r.answered_at = this.nowIso();
      return { ok: true, answer: answer };
    };

    // 아직 열려 있는 링크를 거둔다(기다리던 사람도 함께 지워진다).
    FN.invite_revoke = function (p) {
      var me = this.me();
      var id = argUuid(p, 'id');
      var v = this.db.invites.find(function (x) {
        return x.id === id && x.from_person === me && !x.revoked_at;
      });
      if (!v) fail('not_found');
      v.revoked_at = this.nowIso();
      this.db.requests = this.db.requests.filter(function (r) {
        return !(r.invite_id === id && !r.answered_at);
      });
      return { ok: true };
    };

    // ── 연결 ──

    FN.circle_leave = function (p) {
      var me = this.me();
      var id = argUuid(p, 'id');
      if (!this.removeMember(id, me)) fail('not_found');
      return { ok: true };
    };

    // 연결을 받아 준 사람이 잘못 들어온 사람을 내보낸다.
    FN.circle_remove = function (p) {
      var me = this.me();
      var id = argUuid(p, 'id');
      var who = argUuid(p, 'person_id');
      var c = this.circle(id);
      if (!c || c.owner_id !== me) fail('not_owner');
      if (who === me) fail('use_leave');
      if (!this.removeMember(id, who)) fail('not_found');
      return { ok: true };
    };

    // 설정 화면: 내 연결과 아직 아무도 받아 주지 않은 링크
    FN.connections = function () {
      var me = this.me();
      var self = this;
      var meRow = this.person(me);
      var circles = this.circlesOf(me).slice().sort(function (a, b) {
        return a.joined_at < b.joined_at ? -1 : a.joined_at > b.joined_at ? 1 : a.circle_id < b.circle_id ? -1 : 1;
      }).map(function (m) {
        var c = self.circle(m.circle_id);
        if (!c) return null;
        var link = null;
        if (c.owner_id === me) {
          link = self.db.invites.filter(function (v) {
            return v.circle_id === c.id && v.from_person === me && self.isOpen(v);
          }).sort(function (a, b) {
            return a.created_at < b.created_at ? 1 : -1;
          })[0] || null;
        }
        return {
          id: c.id, owner: c.owner_id === me, owner_name: c.owner_id ? self.nameOf(c.owner_id) || null : null,
          members: self.membersOf(c.id).map(function (x) {
            return { id: x.person_id, name: self.nameOf(x.person_id), me: x.person_id === me };
          }),
          link: link ? { id: link.id, expires_at: link.expires_at } : null,
        };
      }).filter(Boolean);
      var links = this.db.invites.filter(function (v) {
        return v.from_person === me && !v.circle_id && self.isOpen(v);
      }).sort(function (a, b) {
        return a.created_at < b.created_at ? -1 : 1;
      }).map(function (v) {
        return {
          id: v.id, created_at: v.created_at, expires_at: v.expires_at,
          waiting: self.db.requests.filter(function (r) {
            return r.invite_id === v.id && self.pending(r);
          }).length,
        };
      });
      return { me: { id: me, name: meRow.name, phone: meRow.phone || null, prepared: !!meRow.prepared_at }, circles: circles, links: links };
    };

    // ── 앱 알림을 받을 기기(FCM). 이름을 정하기 전에도 된다. 바뀐 것이 없으면 시트를 쓰지 않는다 ──
    FN.device_register = function (p) {
      if (!this.uid) fail('not_authenticated');
      if (!isObj(p) || typeof p.fcm_token !== 'string' || !FCM_TOKEN.test(p.fcm_token)) fail('bad_request:fcm_token');
      var platform = p.platform == null ? 'android' : p.platform;
      if (typeof platform !== 'string' || !has(PLATFORMS, platform)) fail('bad_request:platform');
      var uid = this.uid;
      var session = this.sessionHash;
      var d = this.db.devices.find(function (x) {
        return x.fcm_token === p.fcm_token;
      });
      if (d && d.user_id === uid && d.session_hash === session && d.platform === platform) return { ok: true };
      if (d) {
        // 같은 폰에 다른 사람이 들어왔거나 다시 로그인했다: 이 기기의 알림은 지금 로그인한 사람에게
        d.user_id = uid;
        d.session_hash = session;
        d.platform = platform;
        d.updated_at = this.stamp();
      } else {
        var at = this.stamp();
        this.db.devices.push({ fcm_token: p.fcm_token, user_id: uid, session_hash: session, platform: platform, created_at: at, updated_at: at });
      }
      // 한 사람에 기기 10대까지: 오래 손대지 않은 것부터 뺀다
      var mine = this.db.devices.filter(function (x) {
        return x.user_id === uid;
      }).sort(function (a, b) {
        return a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : 0;
      });
      if (mine.length > LIM.devices) {
        var drop = mine.slice(LIM.devices);
        this.db.devices = this.db.devices.filter(function (x) {
          return drop.indexOf(x) < 0;
        });
      }
      return { ok: true };
    };

    // ── 탈퇴: 내 이름, 연락처, 연결, 링크, 기록, 로그인까지 지운다 ──
    FN.account_delete = function (p) {
      if (!this.uid) fail('not_authenticated');
      if (!isObj(p) || p.confirm !== 'delete') fail('bad_request:confirm');
      var uid = this.uid;
      var self = this;
      var meRow = this.db.people.find(function (x) {
        return x.user_id === uid;
      });
      if (meRow) {
        var me = meRow.id;
        // 내가 받아 준 연결은 남은 사람 중 먼저 들어온 사람이 이어받는다
        this.db.circles.forEach(function (c) {
          if (c.owner_id === me) c.owner_id = null;
        });
        this.circlesOf(me).map(function (m) {
          return m.circle_id;
        }).forEach(function (cid) {
          self.removeMember(cid, me);
        });
        this.dropInvites(function (v) {
          return v.from_person === me;
        });
        this.db.requests = this.db.requests.filter(function (r) {
          return r.person_id !== me;
        });
        this.db.contacts = this.db.contacts.filter(function (k) {
          return k.person_id !== me;
        });
        this.db.events = this.db.events.filter(function (e) {
          return e.person_id !== me;
        });
        this.db.events.forEach(function (e) {
          if (e.actor_id === me) e.actor_id = null; // 이름은 남는다(그때의 이름)
        });
        this.db.people = this.db.people.filter(function (x) {
          return x.id !== me;
        });
      }
      this.db.sessions = this.db.sessions.filter(function (s) {
        return s.user_id !== uid;
      });
      this.db.devices = this.db.devices.filter(function (d) {
        return d.user_id !== uid;
      });
      this.db.users = this.db.users.filter(function (u) {
        return u.id !== uid;
      });
      return { ok: true, auth_deleted: true };
    };

    // ── 로그인 ──

    C.session = function (token) {
      if (typeof token !== 'string' || !TOKEN.test(token)) return null;
      var h = env.hash(token);
      var now = this.now;
      return this.db.sessions.find(function (s) {
        return s.token_hash === h && ms(s.expires_at) > now;
      }) || null;
    };

    /**
     * 카카오에서 확인한 사용자로 로그인한다. kakao = { id: 카카오 회원번호, nickname }
     * 돌려주는 token 은 기기에만 두고, 서버에는 해시만 남긴다.
     */
    function login(db, kakao) {
      var call = new Call(db);
      var id = 'kakao:' + String(kakao && kakao.id);
      if (!kakao || kakao.id == null || !/^kakao:[0-9A-Za-z_-]{1,40}$/.test(id)) fail('login_failed');
      var nickname = cut(clean(kakao.nickname || ''), 40);
      var u = db.users.find(function (x) {
        return x.id === id;
      });
      if (!u) db.users.push({ id: id, nickname: nickname, created_at: call.stamp() });
      else if (nickname && u.nickname !== nickname) u.nickname = nickname;
      // 끝난 로그인은 치운다
      db.sessions = db.sessions.filter(function (s) {
        return ms(s.expires_at) > call.now;
      });
      var alive = {};
      db.sessions.forEach(function (s) {
        alive[s.token_hash] = true;
      });
      db.devices = db.devices.filter(function (d) {
        return has(alive, d.session_hash);
      });
      var token = env.token();
      var expires = iso(call.now + SESSION_DAYS * DAY);
      db.sessions.push({ token_hash: env.hash(token), user_id: id, created_at: call.stamp(), expires_at: expires });
      call.saveStamp();
      return { token: token, expires_at: expires };
    }

    function logout(db, token) {
      if (typeof token !== 'string' || !TOKEN.test(token)) return { ok: true };
      var h = env.hash(token);
      db.sessions = db.sessions.filter(function (s) {
        return s.token_hash !== h;
      });
      // 로그아웃한 기기에는 알림을 보내지 않는다
      db.devices = (db.devices || []).filter(function (d) {
        return d.session_hash !== h;
      });
      return { ok: true };
    }

    /**
     * 앱의 요청 하나를 처리한다. req = { fn, p, token }
     * 로그인이 필요 없는 함수는 invite_peek 하나뿐이다(링크를 연 사람에게 누가 보냈는지).
     */
    function call(db, req) {
      var fn = req && req.fn;
      if (typeof fn !== 'string' || !has(FN, fn)) fail('bad_request:fn');
      var c = new Call(db);
      var s = c.session(req.token);
      c.uid = s ? s.user_id : null;
      c.sessionHash = s ? s.token_hash : null;
      if (!c.uid && fn !== 'invite_peek') fail('not_authenticated');
      // 쓰는 동안 로그인을 늘린다(남은 기간이 335일보다 짧으면 다시 1년)
      if (s && ms(s.expires_at) - c.now < (SESSION_DAYS - 30) * DAY) s.expires_at = iso(c.now + SESSION_DAYS * DAY);
      var p = req.p == null ? {} : req.p;
      var out = FN[fn].call(c, p);
      c.saveStamp();
      return out;
    }

    return { call: call, login: login, logout: logout, functions: Object.keys(FN) };
  }

  var api = {
    create: create, emptyDb: emptyDb, SCHEMA: SCHEMA, TEXT: TEXT, INT: INT, LIM: LIM, HOLIDAYS: HOLIDAYS,
    CoreError: CoreError, clean: clean, PHONE: PHONE,
  };
  return api;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = FamsosCore;

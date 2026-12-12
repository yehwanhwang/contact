/* 비상연락망 — 웹 앱 입구(구글 Apps Script)
 *
 * 앱(GitHub Pages)이 POST 로 { fn, p, token } 을 보내면 { ok: true, data } 나 { ok: false, error } 를 돌려준다.
 *  - login : 카카오가 돌려준 code 를 카카오에 확인하고 로그인 토큰을 준다(카카오 키와 시크릿은 스크립트 속성에만)
 *  - loginKakaoToken: 안드로이드 앱이 카카오 SDK 로 받은 액세스 토큰을 카카오에 확인하고 로그인 토큰을 준다.
 *            웹과 같은 카카오 앱의 토큰만 받는다(KAKAO_APP_ID). 회원번호가 같아 웹 계정이 그대로 앱에서 열린다
 *  - logout: 이 기기의 로그인만 끝낸다
 *  - 그 밖 : server/core.js 의 함수
 * 바꾸는 요청은 잠근 채로 시트에서 새로 읽어 처리하고, 바뀐 탭만 쓴다. 읽기만 하는 요청은 잠그지 않는다.
 *
 * 스크립트 속성(프로젝트 설정 → 스크립트 속성)
 *   KAKAO_REST_KEY       카카오 앱의 REST API 키
 *   KAKAO_CLIENT_SECRET  카카오 로그인 클라이언트 시크릿(켜 두었다면)
 *   SITE_URL             웹페이지 주소(예: https://아이디.github.io/sos/). 카카오에 등록한 리다이렉트 URI와 같아야 한다
 *   SHEET_ID             이 시트의 id(처음 설정을 실행하면 저절로 들어간다)
 *   KAKAO_APP_ID         카카오 앱 ID(숫자). 앱 로그인 토큰이 이 앱의 것인지 본다. 비어 있으면 웹으로 한 번 로그인할 때 저절로 들어간다
 */

var FAMSOS_ENV = {
  now: function () {
    return Date.now();
  },
  uuid: function () {
    return Utilities.getUuid();
  },
  /** 무작위 32바이트(UUID 둘, 운영체제의 암호용 난수) → base64url 43자 */
  token: function () {
    var hex = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    var bytes = [];
    for (var i = 0; i < hex.length; i += 2) {
      var b = parseInt(hex.slice(i, i + 2), 16);
      bytes.push(b > 127 ? b - 256 : b);
    }
    return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
  },
  hash: function (s) {
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(s), Utilities.Charset.UTF_8);
    return bytes.map(function (b) {
      return ((b & 0xff) + 0x100).toString(16).slice(1);
    }).join('');
  },
};

var FAMSOS = FamsosCore.create(FAMSOS_ENV);

function famsosFail_(code) {
  throw new FamsosCore.CoreError(code);
}

/** 잠근 채로 일한다. 시트를 쓰는 일은 한 번에 하나씩. */
function famsosLocked_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) famsosFail_('busy');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** 시트에서 새로 읽어 fn(db) 을 하고, 바뀐 탭만 쓴 뒤 캐시를 새로 둔다. */
function famsosWrite_(fn) {
  return famsosLocked_(function () {
    var loaded = FamsosStore.loadSheet();
    var out = fn(loaded.db);
    FamsosStore.save(loaded, loaded.db);
    FamsosStore.cachePut(loaded.db);
    return out;
  });
}

function famsosProps_() {
  return PropertiesService.getScriptProperties();
}

/** 카카오가 거절했을 때: 운영자가 실행 기록에서 까닭(KOE 코드)을 볼 수 있게 남기고 login_failed 로 답한다. 사용자 정보는 남기지 않는다. */
function famsosKakaoFail_(step, res) {
  var body = {};
  try {
    body = JSON.parse(res.getContentText()) || {};
  } catch (e) {
    /* JSON 이 아닌 답 */
  }
  var why = [body.error_code, body.code, body.error].filter(function (x) {
    return x !== undefined && x !== null && x !== '';
  }).join(' ');
  console.warn('카카오 ' + step + ' 실패: HTTP ' + res.getResponseCode() + (why ? ' ' + String(why).slice(0, 80) : ''));
  famsosFail_('login_failed');
}

/** 카카오가 돌려준 code 로 누구인지 확인한다. 카카오 토큰은 확인에만 쓰고 어디에도 남기지 않는다. */
function famsosKakaoUser_(p) {
  var props = famsosProps_();
  var key = props.getProperty('KAKAO_REST_KEY');
  var secret = props.getProperty('KAKAO_CLIENT_SECRET');
  var site = props.getProperty('SITE_URL');
  if (!key) famsosFail_('not_configured');
  var code = p && p.code;
  var redirect = p && p.redirect_uri;
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{8,512}$/.test(code)) famsosFail_('login_failed');
  if (typeof redirect !== 'string') famsosFail_('login_failed');
  if (site && redirect !== site) {
    console.warn('앱이 보낸 주소(' + redirect.slice(0, 200) + ')가 스크립트 속성 SITE_URL(' + site + ')과 달라요');
    famsosFail_('login_failed');
  }

  var payload = { grant_type: 'authorization_code', client_id: key, redirect_uri: redirect, code: code };
  if (secret) payload.client_secret = secret;
  var res = UrlFetchApp.fetch('https://kauth.kakao.com/oauth/token', { method: 'post', payload: payload, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) famsosKakaoFail_('토큰 받기', res);
  var access = JSON.parse(res.getContentText()).access_token;
  if (!access) famsosFail_('login_failed');
  // 웹 로그인의 토큰은 우리 REST 키와 시크릿으로 받은 것이라 이 카카오 앱의 것이 틀림없다. 앱 ID 를 아직 모르면 여기서 적어 둔다
  if (!props.getProperty('KAKAO_APP_ID')) {
    var info = famsosKakaoTokenInfo_(access);
    if (info && info.app_id) props.setProperty('KAKAO_APP_ID', String(info.app_id));
  }
  return famsosKakaoMe_(access);
}

/** 카카오 액세스 토큰이 어느 앱의 누구 것인지: { id, app_id, expires_in }. 거절되면 null */
function famsosKakaoTokenInfo_(access) {
  var res = UrlFetchApp.fetch('https://kapi.kakao.com/v1/user/access_token_info', {
    method: 'get', headers: { Authorization: 'Bearer ' + access }, muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) return { fail: res };
  return JSON.parse(res.getContentText());
}

/** 카카오 액세스 토큰으로 회원번호와 닉네임만 꺼낸다 */
function famsosKakaoMe_(access) {
  var me = UrlFetchApp.fetch('https://kapi.kakao.com/v2/user/me', {
    method: 'get', headers: { Authorization: 'Bearer ' + access }, muteHttpExceptions: true,
  });
  if (me.getResponseCode() !== 200) famsosKakaoFail_('사용자 정보', me);
  var user = JSON.parse(me.getContentText());
  var account = user.kakao_account || {};
  var nickname = (account.profile && account.profile.nickname) || (user.properties && user.properties.nickname) || '';
  return { id: user.id, nickname: nickname };
}

/**
 * 앱(카카오 SDK)이 준 액세스 토큰으로 누구인지 확인한다.
 * 다른 카카오 앱이 받은 토큰을 넘겨 남으로 들어오지 못하게, 토큰의 앱 ID 가 KAKAO_APP_ID 와 같아야 한다.
 * 카카오 토큰은 확인에만 쓰고 어디에도 남기지 않는다.
 */
function famsosKakaoAppUser_(p) {
  var appId = famsosProps_().getProperty('KAKAO_APP_ID');
  if (!appId) {
    console.warn('스크립트 속성 KAKAO_APP_ID 가 없어 앱 로그인을 받지 못했어요. 웹으로 한 번 로그인하면 저절로 들어가요');
    famsosFail_('not_configured');
  }
  var access = p && p.accessToken;
  if (typeof access !== 'string' || !/^[A-Za-z0-9_.~+\/=-]{20,2048}$/.test(access)) famsosFail_('login_failed');
  var info = famsosKakaoTokenInfo_(access);
  if (info.fail) famsosKakaoFail_('토큰 확인', info.fail);
  if (String(info.app_id) !== String(appId)) {
    console.warn('다른 카카오 앱(' + String(info.app_id).slice(0, 20) + ')의 토큰이라 받지 않았어요');
    famsosFail_('login_failed');
  }
  var user = famsosKakaoMe_(access);
  if (String(user.id) !== String(info.id)) famsosFail_('login_failed');
  return user;
}

function famsosHandle_(req) {
  var fn = req && req.fn;
  if (fn === 'ping') return { ok: true };
  if (fn === 'login') {
    var kakao = famsosKakaoUser_(req.p); // 잠그기 전에(카카오를 다녀오는 동안 다른 요청을 막지 않게)
    return famsosWrite_(function (db) {
      return FAMSOS.login(db, kakao);
    });
  }
  if (fn === 'loginKakaoToken') {
    var appUser = famsosKakaoAppUser_(req.p); // 잠그기 전에
    return famsosWrite_(function (db) {
      return FAMSOS.login(db, appUser);
    });
  }
  if (fn === 'logout') {
    return famsosWrite_(function (db) {
      return FAMSOS.logout(db, req.token);
    });
  }
  // 먼저 잠그지 않고 해 본다. 아무것도 바뀌지 않으면(첫 화면, 링크 미리 보기 등) 그대로 돌려준다.
  var db = FamsosStore.read(famsosLocked_);
  var before = FamsosStore.prints(db);
  var out = FAMSOS.call(db, req);
  if (!FamsosStore.changed(before, db).length) return out;
  // 바꾸는 일: 잠근 채로 시트에서 새로 읽어 다시 한다
  return famsosWrite_(function (fresh) {
    return FAMSOS.call(fresh, req);
  });
}

function famsosReply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 앱의 요청. 본문은 JSON 글(text/plain 으로 보내 사전 요청 없이 닿게 한다) */
function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return famsosReply_({ ok: false, error: 'bad_request:json' });
  }
  try {
    return famsosReply_({ ok: true, data: famsosHandle_(req) });
  } catch (err) {
    if (err instanceof FamsosCore.CoreError) return famsosReply_({ ok: false, error: err.code });
    console.error(err && err.stack ? err.stack : String(err)); // 요청 내용은 남기지 않는다
    return famsosReply_({ ok: false, error: 'server_error' });
  }
}

/** 주소를 브라우저로 열었을 때: 서버가 살아 있는지만 알려 준다 */
function doGet() {
  return ContentService.createTextOutput('비상연락망 서버가 동작 중이에요. 앱은 웹페이지 주소로 여세요.');
}

/** 처음 한 번: 탭과 칸 이름을 만들고, 명절 날짜를 넣고, 이 시트의 id 를 속성에 적는다. */
function setup() {
  var ss = SpreadsheetApp.getActive();
  famsosProps_().setProperty('SHEET_ID', ss.getId());
  var made = famsosLocked_(function () {
    return FamsosStore.setup();
  });
  var missing = ['KAKAO_REST_KEY', 'SITE_URL'].filter(function (k) {
    return !famsosProps_().getProperty(k);
  });
  var msg = '탭 준비 완료' + (made.length ? '(새로 만든 탭: ' + made.join(', ') + ')' : '') + '.' +
    (missing.length ? ' 스크립트 속성에 ' + missing.join(', ') + ' 을(를) 넣어 주세요.' : ' 스크립트 속성도 들어 있어요.');
  famsosNotify_(msg);
  return msg;
}

/** 시트를 손으로 고친 뒤: 앱이 옛 내용을 보여 주지 않게 캐시를 비운다 */
function clearCache() {
  FamsosStore.cacheClear();
  famsosNotify_('캐시를 비웠어요. 앱이 시트의 지금 내용을 읽어요.');
}

/** 점검: 표마다 몇 줄인지, 속성이 들어 있는지 */
function checkSetup() {
  var loaded = FamsosStore.loadSheet();
  var counts = Object.keys(loaded.db).map(function (name) {
    return name + ' ' + loaded.db[name].length;
  }).join(', ');
  var props = ['KAKAO_REST_KEY', 'KAKAO_CLIENT_SECRET', 'SITE_URL', 'SHEET_ID', 'KAKAO_APP_ID'].map(function (k) {
    return k + (famsosProps_().getProperty(k) ? ' ✓' : ' 없음');
  }).join(', ');
  var msg = '줄 수: ' + counts + ' / 속성: ' + props;
  famsosNotify_(msg);
  return msg;
}

function famsosNotify_(msg) {
  console.log(msg);
  try {
    SpreadsheetApp.getActive().toast(msg, '비상연락망', 10);
  } catch (e) {
    /* 편집기에서 실행했을 때는 실행 로그로 본다 */
  }
}

/** 시트를 열면 메뉴를 단다 */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('비상연락망')
    .addItem('처음 설정', 'setup')
    .addItem('점검', 'checkSetup')
    .addItem('캐시 비우기(손으로 고친 뒤)', 'clearCache')
    .addToUi();
}

/** 시트를 손으로 고치면 캐시를 비운다(단순 트리거) */
function onEdit() {
  FamsosStore.cacheClear();
}

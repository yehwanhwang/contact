// 서버 규칙(server/core.js)을 메모리 안의 표로 돌리는 테스트용 세계.
//  - 호출 하나는 한 덩어리다: 오류가 나면 그 호출이 바꾼 것을 모두 버린다(시트에 저장하지 않는 것과 같다).
//  - 사용자는 카카오로 로그인한 것처럼 만들고, 그 로그인 토큰이 곧 사용자 손잡이(uid)다.
//  - db 는 테스트가 직접 들여다보고 고칠 수 있다(시간 옮기기 같은 조작).
import { createRequire } from 'node:module';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

const require = createRequire(import.meta.url);
export const Core = require('../../server/core.js');

export const sha256 = (s) => createHash('sha256').update(String(s), 'utf8').digest('hex');
export const nodeEnv = (clock = { offset: 0 }) => ({
  now: () => Date.now() + clock.offset,
  uuid: () => randomUUID(),
  token: () => randomBytes(32).toString('base64url'),
  hash: sha256,
});

export function world() {
  const clock = { offset: 0 };
  const core = Core.create(nodeEnv(clock));
  const w = { db: Core.emptyDb(), clock, core };
  let kakaoId = 1000;

  /** 한 덩어리로 실행한다. 실패하면 db 를 그대로 둔다. */
  const atomic = (fn) => {
    const draft = structuredClone(w.db);
    const out = fn(draft);
    w.db = draft;
    return structuredClone(out);
  };

  /** 카카오로 로그인한 사용자(이름을 정하기 전). 돌려주는 값은 로그인 토큰이다. */
  w.createUser = (nickname = '') => atomic((db) => core.login(db, { id: ++kakaoId, nickname })).token;

  /** 앱이 서버를 부르는 것과 같다. who: 로그인 토큰, null 이면 로그인하지 않은 사람 */
  w.rpc = (who, fn, p = {}) => atomic((db) => core.call(db, { fn, p, token: who ?? undefined }));

  /** 실패해야 하는 호출. 오류 코드를 돌려준다. */
  w.rpcFail = (who, fn, p = {}) => {
    try {
      w.rpc(who, fn, p);
    } catch (e) {
      if (!(e instanceof Core.CoreError)) throw e;
      return e.code;
    }
    throw new Error(`${fn} 이 실패해야 하는데 성공했다`);
  };

  /** db 를 직접 고친다(테스트 조작). */
  w.edit = (fn) => {
    fn(w.db);
  };

  const ago = (msAgo) => new Date(Date.now() + clock.offset - msAgo).toISOString();
  w.ago = ago;
  w.HOUR = 3600_000;
  w.DAY = 24 * 3600_000;
  w.tokenHash = sha256;
  return w;
}

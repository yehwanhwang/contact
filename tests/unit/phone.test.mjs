// 전화번호 정리. 앱이 만든 저장 형식을 서버도 그대로 받아야 한다.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { normalizePhone, formatPhone, extractContact, telHref } from '../../web/js/phone.js';

// 서버(server/core.js)가 받는 전화번호 검사식을 그대로 쓴다
const serverPattern = createRequire(import.meta.url)('../../server/core.js').PHONE;

describe('전화번호', () => {
  it('여러 표기를 같은 저장 형식으로 만든다', () => {
    for (const s of ['010-1234-5678', '010 1234 5678', '01012345678', '+82 10-1234-5678', '+82 (0)10 1234 5678', '0082-10-1234-5678', '82 10 1234 5678', ' 010.1234.5678 ']) {
      assert.equal(normalizePhone(s), '01012345678', s);
    }
    assert.equal(normalizePhone('02-123-4567'), '021234567');
    assert.equal(normalizePhone('031) 123-4567'), '0311234567');
    assert.equal(normalizePhone('070-1234-5678'), '07012345678');
    assert.equal(normalizePhone('0505-123-4567'), '05051234567');
    assert.equal(normalizePhone('1588-1234'), '15881234');
    assert.equal(normalizePhone('011-123-4567'), '0111234567');
    assert.equal(normalizePhone('+1 (415) 555-0132'), '+14155550132');
  });

  it('전화번호가 아닌 것은 빈 값', () => {
    for (const s of ['', '홍길동', '1234', '010-1234', '999-9999-9999', null, undefined, '+12']) assert.equal(normalizePhone(s), '', String(s));
  });

  it('앱이 만든 저장 형식은 모두 서버의 검사를 통과하고, 하이픈이 든 값은 통과하지 못한다', () => {
    for (const s of ['010-1234-5678', '02-123-4567', '02-1234-5678', '031-123-4567', '070-1234-5678', '0505-123-4567', '1588-1234', '+1 (415) 555-0132', '+44 20 7946 0958']) {
      const v = normalizePhone(s);
      assert.ok(v, s);
      assert.ok(serverPattern.test(v), `${s} → ${v}`);
    }
    for (const bad of ['010-1234-5678', '1234', '+1', '01012345678 ', 'tel:01012345678']) assert.ok(!serverPattern.test(bad), bad);
  });

  it('보기 좋게 표기한다', () => {
    assert.equal(formatPhone('01012345678'), '010-1234-5678');
    assert.equal(formatPhone('0111234567'), '011-123-4567');
    assert.equal(formatPhone('021234567'), '02-123-4567');
    assert.equal(formatPhone('0212345678'), '02-1234-5678');
    assert.equal(formatPhone('0311234567'), '031-123-4567');
    assert.equal(formatPhone('05051234567'), '0505-123-4567');
    assert.equal(formatPhone('15881234'), '1588-1234');
    assert.equal(formatPhone('+14155550132'), '+14155550132');
    assert.equal(formatPhone(''), '');
    assert.equal(telHref('01012345678'), 'tel:01012345678');
  });

  it('카톡으로 받은 글에서 이름과 번호를 가른다', () => {
    assert.deepEqual(extractContact('홍길동 010-1234-5678'), { name: '홍길동', phone: '01012345678' });
    assert.deepEqual(extractContact('010 1234 5678 홍길동'), { name: '홍길동', phone: '01012345678' });
    assert.deepEqual(extractContact('홍길동\n휴대전화 010-1234-5678'), { name: '홍길동', phone: '01012345678' });
    assert.deepEqual(extractContact('이름: 김 영희, 전화: +82 10-9876-5432'), { name: '김 영희', phone: '01098765432' });
    assert.deepEqual(extractContact('01012345678'), { name: '', phone: '01012345678' });
    assert.deepEqual(extractContact('그냥 이름'), { name: '그냥 이름', phone: '' });
  });
});

// 연락처 넣기. 폰마다 방법이 다르고, 화면에는 그 폰에서 가장 쉬운 방법 하나를 먼저 보여 준다.
//  안드로이드 크롬   폰의 연락처 화면을 띄워 여러 명을 고른다(Contact Picker). 고른 사람만 넘어오고, '완료'를 누르면 바로 들어가 내 목록이 열린다.
//                   직접 적는 칸은 '직접 적기'를 누르거나, 고르기에서 아무도 넘어오지 않았을 때 펼쳐진다.
//                   고른 사람이 넘어오지 않는 옛 크롬(device.js 의 pickContacts)에서는 고르기 대신 '크롬 업데이트하기'를 먼저 보여 주고, 그 아래에 직접 적는 칸을 둔다.
//  아이폰 사파리     이름 칸을 누르면 키보드 위의 '연락처 자동 완성'으로 한 명씩 채운다.
//  그 밖의 안드로이드 카카오톡 안 화면, 삼성 인터넷 등. 고르기가 안 되므로 크롬으로 여는 버튼을 먼저 보여 주고, 그 아래에 직접 적는 칸을 둔다.
//  아이폰 카카오톡   사파리로 여는 버튼과 직접 적는 칸.
//  어디서나          직접 적거나, 카톡으로 받은 "이름 010-…" 글을 이름 칸에 붙여 넣는다(둘로 나뉘어 들어간다).
// 한 사람에 20명까지다. 남은 자리보다 많이 고르면 앞에서부터 남은 자리만큼만 넣는다.
// 이 화면은 서버를 기다리지 않고 열린다. 이름과 지금 수는 첫 화면 정보에서 찾는다.
// 넣으면 화면과 기기의 사본에 먼저 넣고 서버에는 뒤에서 보낸다. 서버가 받지 않으면(인터넷, 이미 있는 번호) 되돌리고 알린다.
// 직접 적어 넣고 '다 됐어요'를 누르면 온 곳으로 돌아간다: 우리 가족의 '시작하기'에서 왔으면 우리 가족으로(다음 할 일이 거기에 있다), 내 목록에서 왔으면 내 목록으로.
// 폰 연락처에서 골라 넣으면 어디서 왔든 내 목록으로 간다(방금 들어간 분이 보이게).
import { h, fill, icon, run, flash, toast, errorText } from '../ui.js';
import { normalizePhone, formatPhone, extractContact } from '../phone.js';
import { canPickContacts, pickContacts, pickLost, pickKnownLost, chromeIsOld, chromeUpdateHref, isKakaoInApp, isIOS, isAndroid, hasContactAutofill, openExternalHref, openInChromeHref } from '../device.js';
import { CONTACT_LIMIT, checkedNow, touchHome } from '../model.js';
import { backLink, tagPicker, field, fieldError, clearFieldErrors, phoneError, phoneInput } from './forms.js';

export async function addView(page, { home, up, cameFrom, data }) {
  const target = home.me;
  const id = target.id;
  // 내 목록의 사본: 같은 번호가 이미 있는지 여기서 본다. 비어 있는 목록이면 지금 만들고, 아직 본 적이 없으면 뒤에서 읽어 둔다.
  if (target.count === 0 && !data.peekPerson(id)) data.putPerson(id, { id, name: target.name, is_me: true, checked: target.checked, contacts: [], log: [] });
  else data.warmPerson(id);
  const has = (number) => !!data.peekPerson(id)?.contacts.some((c) => c.phone === number);
  let seq = 0;

  /**
   * 화면과 사본에 먼저 넣고 서버에는 뒤에서 보낸다.
   * @param gone 서버가 받지 않은 수만큼 불린다(이 화면의 '방금 넣은 분'과 남은 자리를 되돌리려고)
   */
  function addNow(items, gone = () => {}) {
    const stamp = Date.now();
    const rows = items.map((it) => ({ ...it, id: null, key: `new-${stamp}-${seq++}` }));
    const keys = new Set(rows.map((r) => r.key));
    data.patchPerson(id, (doc) => {
      doc.contacts.push(...rows);
      doc.checked = checkedNow(home.season);
    });
    data.patchHome((hm) => {
      hm.me.count += rows.length;
      touchHome(hm, checkedNow(hm.season));
    });
    const takeBack = (n) => {
      if (n === rows.length) data.patchPerson(id, (doc) => {
        doc.contacts = doc.contacts.filter((c) => !keys.has(c.key));
      });
      data.patchHome((hm) => {
        hm.me.count = Math.max(0, hm.me.count - n);
      });
      gone(n);
    };
    const who = items.length === 1 ? `${items[0].name}님` : `고른 ${items.length}명`;
    data.later('contacts_add', { items }, {
      failed: (e) => `${who}을 넣지 못했어요. ${errorText(e)}`,
      undo: () => takeBack(rows.length),
    }).then((res) => {
      if (!res) return;
      const lost = items.length - res.added; // 서버에 이미 있던 번호(이 기기의 사본이 몰랐던 것)
      if (lost > 0) {
        takeBack(lost);
        toast(items.length === 1 ? `${who}은 이미 넣은 번호라서 넣지 않았어요.` : `${lost}명은 이미 넣은 번호라서 넣지 않았어요.`, 6000);
        data.redraw();
      }
      data.syncPerson(id); // 새로 넣은 분의 id 를 받아 온다(받아야 고칠 수 있다)
    });
  }
  // 이 폰의 크롬에서는 고른 사람이 넘어오지 않는다(앞서 해 봤거나, 그런 판인 줄 안다): 되지 않는 고르기를 내지 않는다.
  // 옛 크롬이면 크롬을 업데이트하면 된다고 알려 주고(159에서 고쳐졌다), 새 크롬인데도 그러면 직접 적게 한다. 크롬에서 열라는 안내는 없다(이미 크롬이다).
  let lost = canPickContacts() && (pickLost() || await pickKnownLost());
  const canPick = canPickContacts() && !lost;
  const updateFirst = lost && chromeIsOld(); // 이 화면을 열 때부터 '크롬 업데이트하기'를 먼저 보여 준다
  const LOST_TEXT = '이 폰의 크롬에서는 폰 연락처에서 고른 분이 넘어오지 않아요. 이름과 전화번호를 직접 적어 주세요.';
  const updateCard = () => h('div', { class: 'card pad stack' },
    h('p', null, '크롬을 업데이트하면 폰 연락처에서 골라 넣을 수 있어요.'),
    h('a', { class: 'btn block', href: chromeUpdateHref() }, icon('external'), '크롬 업데이트하기'),
    h('p', { class: 'fine' }, '업데이트한 다음 이 화면을 다시 열어 주세요. 아래에 직접 적어도 돼요.'));
  // 고르기가 안 되는 폰에서 고를 수 있는 브라우저로 가는 길: 안드로이드는 크롬, 아이폰 카카오톡은 사파리
  const outside = canPick || lost ? null
    : isAndroid() ? { href: openInChromeHref(), label: '크롬에서 열기', text: '폰 연락처에서 여러 명을 한 번에 골라 넣으려면 크롬에서 열어 주세요.' }
      : isIOS() && isKakaoInApp() ? { href: openExternalHref(), label: '사파리에서 열기', text: '사파리에서 열면 폰 연락처에서 골라 채울 수 있어요.' }
        : null;
  const added = [];
  let room = CONTACT_LIMIT - target.count; // 더 넣을 수 있는 수
  const parent = cameFrom() === '/' ? '/' : `/p/${id}`;
  const done = () => up(parent);

  const head = [
    backLink(parent === '/' ? '우리 가족' : '내 비상연락처', parent, up),
    h('header', { class: 'top' },
      h('h1', null, '연락처 넣기'),
      h('p', { class: 'sub' }, '연락이 안 될 때 가족이 전화해 볼 분을 넣어요')),
  ];
  const fullCard = () => h('div', { class: 'card pad' },
    h('p', { class: 'empty-title' }, `${CONTACT_LIMIT}명이 다 찼어요`),
    h('p', { class: 'muted' }, '새로 넣으려면 목록에서 먼저 한 분을 빼 주세요.'));

  if (room <= 0) {
    fill(page, head, fullCard(), h('button', { class: 'btn block', type: 'button', onclick: done }, parent === '/' ? '우리 가족으로' : '목록으로'));
    return;
  }

  // ── 폰 연락처에서 고르기 ──
  // 연락처 화면에서 '완료'를 누르면 바로 넣고(한 번 더 묻지 않는다) 내 목록으로 간다: 들어간 분이 눈앞에 보여야 넣은 줄 안다.
  // 어디 분인지는 그 목록에서 줄을 눌러 적는다.
  // 아무도 넘어오지 않았을 때(이름만 누르고 '완료'를 안 눌렀다, 그냥 닫았다, 크롬에 연락처 권한을 주지 않았다)는
  // 조용히 끝내지 않는다: 버튼 아래에 무엇을 하면 되는지 남기고, 직접 적는 칸도 함께 펼쳐 막히지 않게 한다.
  const pickNote = h('p', { class: 'pick-note', role: 'status', hidden: true });
  const stuck = (...text) => {
    pickNote.replaceChildren(icon('info'), h('span', null, ...text));
    pickNote.hidden = false;
    openManual(false);
  };
  const pickBtn = h('button', {
    class: 'btn block tall', type: 'button',
    onclick: () => run(pickBtn, async () => {
      pickNote.hidden = true;
      let got;
      try {
        got = await pickContacts();
      } catch (e) {
        if (e?.code === 'pick_lost') {
          // 고른 분이 넘어오지 않는 크롬이다. 다시 눌러도 같으니 고르기를 치우고 직접 적는 칸만 남긴다.
          lost = true;
          if (chromeIsOld()) {
            pickSection.replaceChildren(updateCard());
            openManual(false);
          } else {
            stuck(LOST_TEXT);
            pickSection.replaceChildren(pickNote);
            addBtn.className = 'btn block';
          }
          return;
        }
        // 연락처 화면이 열리지 않는 브라우저였다
        stuck(errorText({ code: 'picker_failed' }));
        name.focus();
        return;
      }
      if (!got.length) {
        stuck('아직 들어간 분이 없어요. 넣을 분을 누른 다음 ', h('b', null, "오른쪽 위의 '완료'"), '를 눌러 주세요. 잘 안 되면 아래에 직접 적어도 돼요.');
        return;
      }
      const usable = got.filter((c) => c.phones.length);
      const noNumber = got.length - usable.length;
      if (!usable.length) {
        stuck('고른 분에게 저장된 전화번호가 없어요. 번호가 있는 분을 고르거나 아래에 직접 적어 주세요.');
        return;
      }
      // 이미 넣은 번호와, 고른 사람끼리 겹치는 번호는 뺀다
      const seen = new Set();
      const fresh = usable.filter((c) => {
        const number = c.phones[0];
        if (has(number) || seen.has(number)) return false;
        seen.add(number);
        return true;
      });
      const dup = usable.length - fresh.length;
      const items = fresh.slice(0, room).map((c) => ({ name: c.name || formatPhone(c.phones[0]), phone: c.phones[0], tag: '' }));
      const cut = fresh.length - items.length;
      const said = [items.length ? `${items.length}명을 넣었어요.` : '고른 분은 모두 이미 넣었어요.'];
      if (items.length && dup) said.push(`${dup}명은 이미 있어요.`);
      if (cut > 0) said.push(`${CONTACT_LIMIT}명까지라서 ${cut}명은 못 넣었어요.`);
      if (noNumber) said.push(`번호가 없는 ${noNumber}명은 뺐어요.`);
      toast(said.join(' '));
      if (!items.length) return;
      addNow(items);
      up(`/p/${id}`);
    }),
  }, icon('contacts'), '폰 연락처에서 고르기');

  // ── 직접 적기(아이폰 자동 완성, 붙여 넣기) ──
  const name = h('input', { class: 'input', id: 'add-name', name: 'name', autocomplete: 'name', maxlength: 30, autofocus: !canPick && !outside && !lost });
  const phone = phoneInput({ id: 'add-phone', name: 'tel', autocomplete: 'tel' });
  // 카톡으로 받은 "홍길동 010-1234-5678" 을 이름 칸에 붙여 넣으면 둘로 나눈다
  name.addEventListener('paste', (e) => {
    const got = extractContact(e.clipboardData?.getData('text') || '');
    if (!got.phone) return;
    e.preventDefault();
    name.value = got.name;
    phone.value = formatPhone(got.phone);
  });
  let tags = tagPicker('');
  const tagSlot = h('div', null, tags.el);
  const err = h('p', { class: 'error', role: 'alert', hidden: true }); // 칸과 상관없는 오류(인터넷 등)는 '넣기' 바로 위에
  // 노란 버튼은 할 일 하나: 고르기나 '크롬 업데이트하기'가 위에 있으면 '넣기'는 옅은 버튼이다
  const addBtn = h('button', { class: canPick || updateFirst ? 'btn soft block' : 'btn block', type: 'submit' }, '넣기');
  const addedList = h('p', { class: 'added', hidden: true });
  const showAdded = () => {
    addedList.hidden = !added.length;
    addedList.replaceChildren(h('b', null, '방금 넣은 분 '), added.map((a) => a.name).join(', '));
  };
  const doneBtn = h('button', { class: 'btn soft block', type: 'button', onclick: done }, '다 됐어요');

  const form = h('form', {
    class: 'stack', novalidate: true, autocomplete: 'on',
    onsubmit: (e) => {
      e.preventDefault();
      err.hidden = true;
      clearFieldErrors(form);
      // 칸의 오류는 그 칸 바로 아래에, 나머지는 '넣기' 위에
      const fail = (msg, el) => {
        if (el && fieldError(el, msg)) return;
        err.textContent = msg;
        err.hidden = false;
        name.focus();
      };
      const item = { name: name.value.replace(/\s+/g, ' ').trim(), phone: normalizePhone(phone.value), tag: tags.value() };
      if (!item.name) return fail('이름을 넣어 주세요.', name);
      if (!item.phone) return fail(phoneError(), phone);
      if (has(item.phone)) return fail('이미 넣은 번호예요.', phone);
      const entry = { name: item.name };
      added.push(entry);
      room -= 1;
      addNow([item], () => {
        // 서버가 받지 않았다: '방금 넣은 분'에서 빼고 자리를 돌려 놓는다
        added.splice(added.indexOf(entry), 1);
        room += 1;
        showAdded();
      });
      flash(addBtn, '넣었어요'); // 알림 대신 누른 자리에서 알려 준다. 누가 들어갔는지는 아래 '방금 넣은 분'에 남는다
      showAdded();
      if (room <= 0) {
        // 20명이 찼다: 더 넣을 칸을 치운다
        manual.replaceChildren(fullCard(), addedList, doneBtn);
        pickSection?.remove();
        outsideCard?.remove();
        return undefined;
      }
      name.value = '';
      phone.value = '';
      tags = tagPicker('');
      tagSlot.replaceChildren(tags.el);
      name.focus();
      return undefined;
    },
  },
  hasContactAutofill() && !canPick
    ? h('p', { class: 'hint-box' }, '아이폰은 이름 칸을 누르고 키보드 위의 ', h('b', null, '연락처 자동 완성'), '을 누른 다음 ', h('b', null, '다른 연락처'), '에서 고르면 이름과 번호가 채워져요.')
    : null,
  lost && !updateFirst ? h('p', { class: 'hint-box' }, LOST_TEXT) : null,
  field('이름', name),
  field('전화번호', phone),
  tagSlot,
  err,
  addBtn);

  // 폰 연락처에서 고를 수 있는 폰에서는 직접 적는 칸을 접어 둔다(할 일이 하나로 보이게)
  const manual = h('section', { class: 'section', hidden: canPick },
    canPick || updateFirst ? h('h2', { class: 'section-title' }, '직접 적기') : null,
    h('div', { class: 'card pad' }, form),
    addedList,
    doneBtn);
  /** @param focus 이름 칸으로 간다(키보드가 올라온다). 안내 글을 읽어야 할 때는 가지 않는다 */
  function openManual(focus = true) {
    manual.hidden = false;
    if (typeBtn) typeBtn.hidden = true;
    if (focus) name.focus();
  }
  const typeBtn = canPick
    ? h('button', { class: 'btn text block', type: 'button', onclick: () => openManual() }, icon('pencil'), '직접 적기')
    : null;

  const pickSection = canPick
    ? h('section', { class: 'section' },
      pickBtn,
      pickNote,
      // 크롬의 연락처 화면은 이름을 누르는 것만으로는 끝나지 않는다. 할 일 두 가지를 버튼 바로 아래에 적어 둔다.
      h('p', { class: 'pick-how' }, '넣을 분을 누르고 ', h('b', null, "오른쪽 위 '완료'"), '를 누르면 바로 들어가요.'),
      h('p', { class: 'fine' }, '고른 분의 이름과 번호만 넘어와요. 폰 연락처 전체를 가져가지 않아요.'),
      typeBtn)
    : null;

  const outsideCard = outside
    ? h('div', { class: 'card pad stack' },
      h('p', null, outside.text),
      h('a', { class: 'btn soft block', href: outside.href }, icon('external'), outside.label),
      h('p', { class: 'fine' }, '거기서 카카오로 한 번 더 들어가야 해요. 아래에 직접 적어도 돼요.'))
    : null;

  fill(page, head, pickSection, updateFirst ? updateCard() : null, outsideCard, manual);
}

// 미리 보기 위쪽의 띠: 누구의 눈으로 볼지 고르고, 처음으로 되돌린다.
import { demo } from './api.js';

const who = document.getElementById('demo-who');
for (const p of demo.people) {
  const opt = document.createElement('option');
  opt.value = p.key;
  opt.textContent = p.label;
  who.append(opt);
}
who.value = demo.current();
who.addEventListener('change', () => {
  demo.switchTo(who.value);
  scrollTo(0, 0);
});

// 새로 고치면 꾸며 낸 가족이 처음 상태로 돌아간다
document.getElementById('demo-reset').addEventListener('click', () => location.reload());

// 무작위 시뮬레이션(simulate.mjs)을 정해 둔 씨앗으로 돌린다.
// 가족 여러 명이 링크를 보내고, 아무 링크나 누르고, 받아 주고, 나가고, 탈퇴하는 일을 수백 번 한 뒤에도
// "같은 연결에 든 사람끼리만 서로 본다", "받아 주지 않으면 못 본다"가 그대로인지 본다.
// 더 오래 돌리려면:  SIM_SEEDS=1,2,3,4 SIM_STEPS=1000 npm run test:server
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate } from './simulate.mjs';

const seeds = (process.env.SIM_SEEDS || '1,2,3,4,5,6,7,8,9,10,11,12').split(',').map(Number);
const steps = Number(process.env.SIM_STEPS || 400);

for (const seed of seeds) {
  test(`가족 시뮬레이션 (씨앗 ${seed}): 수백 번의 링크·받아 주기·나가기·탈퇴 뒤에도 연결된 사람끼리만 본다`, async () => {
    const r = await simulate({ seed, steps });
    assert.ok(r.changes > 40, `연결이 충분히 바뀌어야 한다(${r.changes}번)`);
  });
}

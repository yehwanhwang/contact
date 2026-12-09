// 글꼴 다시 만들기: Pretendard 가변 글꼴에서 이 앱이 쓰는 글자와 굵기만 남겨 web/fonts/vz-sans-var.woff2 로.
// 화면에 KS X 1001 밖의 새 글자를 넣었을 때 다시 돌린다.
// 원본: npm 의 pretendard 묶음(dist/web/variable/woff2/PretendardVariable.woff2) 또는 github.com/orioncactus/pretendard
// 쓰는 법: npm run fonts -- <PretendardVariable.woff2>      (pip install fonttools brotli 가 있어야 한다)
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2];
if (!src) {
  console.error('원본 글꼴 파일을 알려 주세요: npm run fonts -- ~/Downloads/PretendardVariable.woff2');
  process.exit(1);
}
const py = spawnSync('python3', [path.join(ROOT, 'tools/font.py'), src], { stdio: 'inherit' });
process.exit(py.status || 0);

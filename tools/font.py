"""Pretendard(가변 글꼴)를 이 앱이 쓰는 글자와 굵기로 줄이고 이름을 "VZ Sans" 로 바꾼다.

SIL OFL 1.1: 줄인(고친) 글꼴은 원래 이름을 쓰지 않고, 저작권과 라이선스 줄(name 0·13·14)은 남긴다.
글자: KS X 1001 한글 2,350자 + 한글 자모 + ASCII + 자주 쓰는 문장 부호 + 앱 화면에 쓰인 모든 글자.
가족 이름과 연락처 이름은 사용자가 적으므로 화면 글자만이 아니라 한글 2,350자를 모두 넣는다
(드문 글자는 기기 글꼴로 보인다).
굵기: 화면이 쓰는 400~800 만 남긴다(파일 하나에 모든 굵기가 들어 있다).
쓰는 법: python3 tools/font.py <PretendardVariable.woff2 또는 .ttf> [나올 파일]
      (pip install fonttools brotli. 원본: npm 의 pretendard 묶음 dist/web/variable/woff2/PretendardVariable.woff2)
"""
import sys
import tempfile
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

root = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1])
out = Path(sys.argv[2]) if len(sys.argv) > 2 else root / 'web/fonts/vz-sans-var.woff2'

chars = set()
for hi in range(0xB0, 0xC9):  # KS X 1001 한글 영역
    for lo in range(0xA1, 0xFF):
        try:
            chars.add(bytes([hi, lo]).decode('euc-kr'))
        except UnicodeDecodeError:
            pass
chars.update(chr(c) for c in range(0x20, 0x7F))
chars.update(chr(c) for c in range(0x3131, 0x318F))  # 한글 호환 자모(입력 중 글자)
chars.update('·…‘’“”–—•※→←↑↓×÷±°℃·「」『』〈〉《》【】〔〕￦₩€£¥©®™¹²³½¼¾‹›✓')
for f in list((root / 'web').rglob('*')) + list((root / 'demo').glob('*.*')):
    if f.suffix in ('.html', '.js', '.css') and f.is_file():
        chars.update(f.read_text(encoding='utf-8'))
chars = {c for c in chars if not c.isspace() or c == ' '}

font = TTFont(src)
cmap = font.getBestCmap()
text = ''.join(sorted(c for c in chars if ord(c) in cmap))
options = subset.Options()
options.layout_features = ['kern', 'liga', 'calt', 'ccmp', 'locl', 'mark', 'mkmk', 'tnum', 'case']
options.hinting = False
options.notdef_outline = True
options.name_IDs = ['*']
sub = subset.Subsetter(options)
sub.populate(text=text)
sub.subset(font)

# 굵기를 줄이려면 한 번 저장했다가 다시 읽어야 한다(줄인 표가 정리된다)
with tempfile.TemporaryDirectory() as tmp:
    mid = Path(tmp) / 'sub.ttf'
    font.flavor = None
    font.save(mid)
    font = instancer.instantiateVariableFont(TTFont(mid), {'wght': (400, 800)})

name = font['name']
copyright_ = (name.getDebugName(0) or 'Copyright (c) 2021, Kil Hyung-jin').replace('\\', '')
values = {
    0: f'{copyright_} Modified (subset and renamed) from Pretendard.',
    1: 'VZ Sans',
    2: 'Regular',
    3: 'VZ Sans; subset of Pretendard 1.3.9',
    4: 'VZ Sans',
    6: 'VZSans',
    16: 'VZ Sans',
}
name.names = [r for r in name.names if r.nameID not in (1, 2, 3, 4, 6, 7, 16, 17, 18, 21, 22, 25)]
for nid, value in values.items():
    name.setName(value, nid, 3, 1, 0x409)
    name.setName(value, nid, 1, 0, 0)

font.flavor = 'woff2'
font.save(out)
print(f'{out.relative_to(root) if out.is_relative_to(root) else out}: {len(text)}자, 굵기 400~800, {out.stat().st_size // 1024}KB')

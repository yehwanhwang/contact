"""연락처 앱·비상연락망 웹 아이콘을 native-app/art/icon-contact.svg 한 장에서 만든다(커플 캘린더와 같은 세트).

    python3 native-app/tools/gen-icons.py        (저장소 맨 위에서. google-chrome 과 Pillow 필요)

- 웹(web/icons/): favicon.svg(원본 그대로 복사), apple-touch-icon.png(180)
- 앱(native-app/app/src/main/res/mipmap-*/): ic_launcher_background.png·ic_launcher_foreground.png
  (적응형 아이콘 두 겹, 108dp 중 가운데 72dp 가 1024 그림). minSdk 26 이라 옛 완성본 PNG 는 만들지 않는다.
- 테마 아이콘(drawable/ic_launcher_monochrome.xml)은 손으로 둔 벡터라 이 스크립트가 건드리지 않는다.
원본 svg 는 #background(넓게 칠한 바탕)와 #foreground(카드·기호) 두 묶음으로 나뉘어 있어야 한다.
"""
import os, re, shutil, subprocess, tempfile
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SVG = os.path.join(ROOT, 'native-app/art/icon-contact.svg')
RES = os.path.join(ROOT, 'native-app/app/src/main/res')
WEB = os.path.join(ROOT, 'web/icons')
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def render(svg_text, size, d, name):
    html = os.path.join(d, name + '.html')
    png = os.path.join(d, name + '.png')
    svg_text = svg_text.replace('<svg ', f'<svg width="{size}" height="{size}" ', 1)
    open(html, 'w').write(f'<html><body style="margin:0;background:transparent">{svg_text}</body></html>')
    subprocess.run(['google-chrome', '--headless=new', '--no-sandbox', '--hide-scrollbars',
                    '--default-background-color=00000000', f'--window-size={size},{size}',
                    f'--screenshot={png}', f'file://{html}'], check=True, capture_output=True)
    return Image.open(png).convert('RGBA').crop((0, 0, size, size))


def only(svg, keep):
    drop = 'foreground' if keep == 'background' else 'background'
    return re.sub(rf'<g id="{drop}">.*?</g>', '', svg, count=1, flags=re.S)


def main():
    svg = open(SVG).read()
    wide = svg.replace('viewBox="0 0 1024 1024"', 'viewBox="-256 -256 1536 1536"', 1)
    with tempfile.TemporaryDirectory() as d:
        full = render(svg, 1024, d, 'full')
        bg = render(only(wide, 'background'), 1296, d, 'bg')   # 108dp × 12
        fg = render(only(wide, 'foreground'), 1296, d, 'fg')
    if os.path.isdir(WEB):
        shutil.copy(SVG, os.path.join(WEB, 'favicon.svg'))
        full.resize((180, 180), Image.LANCZOS).save(os.path.join(WEB, 'apple-touch-icon.png'))
    if os.path.isdir(RES):
        for dname, k in DENS.items():
            out = os.path.join(RES, f'mipmap-{dname}')
            os.makedirs(out, exist_ok=True)
            a = round(108 * k)
            bg.resize((a, a), Image.LANCZOS).save(os.path.join(out, 'ic_launcher_background.png'))
            fg.resize((a, a), Image.LANCZOS).save(os.path.join(out, 'ic_launcher_foreground.png'))
    print('아이콘을 만들었어요.')


if __name__ == '__main__':
    main()

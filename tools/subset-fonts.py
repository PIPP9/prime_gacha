"""사이트에 실제로 나오는 글자만 담은 글꼴을 만듭니다. (pip install fonttools brotli)
실행: python tools/subset-fonts.py <@fontsource 폴더>
원본: @fontsource/chakra-petch, @fontsource/ibm-plex-sans-kr (둘 다 SIL OFL 1.1).
글자를 덜어 낸 수정본이라 예약된 이름(Plex)을 쓰지 않고 'PG Num', 'PG Text'로 이름을 바꿉니다."""
import sys, pathlib
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger

root = pathlib.Path(__file__).resolve().parent.parent
src = pathlib.Path(sys.argv[1])
chars = set(map(chr, range(0x20, 0x7F))) | set('·…×÷√²³⁵⁶⁷⁸⁰¹⁴⁹⁻₂π−–₀₁“”‘’『』°~%')
for p in [*root.glob('js/**/*.js'), *root.glob('data/*.json'), root / 'index.html']:
    chars |= {c for c in p.read_text('utf8') if ord(c) > 0x7F}

def make(path, out, family, weight, text=None):
    f = TTFont(path)
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'liga', 'tnum', 'ccmp', 'mark', 'mkmk']; o.name_IDs = ['*']; o.notdef_outline = True
    s = subset.Subsetter(o); s.populate(text=text or ''.join(chars)); s.subset(f)
    for r in f['name'].names:
        if r.nameID in (1, 3, 4, 6, 16): r.string = {1: family, 3: f'{family} {weight}', 4: f'{family} {weight}', 6: f'{family.replace(" ", "")}-{weight}', 16: family}[r.nameID]
    f.flavor = 'woff2'
    f.save(out)
    print(out.name, f'{out.stat().st_size // 1024}KB', len(f.getBestCmap()), '자')
    return set(map(chr, f.getBestCmap()))

d = root / 'assets/fonts'; d.mkdir(parents=True, exist_ok=True)
for w in (600, 700): make(src / f'chakra-petch/files/chakra-petch-latin-{w}-normal.woff2', d / f'pg-num-{w}.woff2', 'PG Num', w)
for w in (400, 600):
    make(src / f'ibm-plex-sans-kr/files/ibm-plex-sans-kr-latin-{w}-normal.woff2', d / f'pg-sym-{w}.woff2', 'PG Text', w, '·×÷…−°')
    have = make(src / f'ibm-plex-sans-kr/files/ibm-plex-sans-kr-korean-{w}-normal.woff2', d / f'pg-text-{w}.woff2', 'PG Text', w)
print('없는 글자:', ''.join(sorted(c for c in chars - have if ord(c) > 0x7F)))

"""record.mjs의 기록을 진짜 OpenGL(Mesa의 소프트웨어 그리기)로 그려 PNG로 저장합니다.
실행: xvfb-run -a python3 tools/preview/paint.py 기록파일 출력폴더   (numpy, pillow, fonttools, brotli가 필요합니다)
libGL과 libX11을 바로 불러 쓰므로 OpenGL 파이썬 꾸러미는 쓰지 않습니다."""
import sys, json, base64, os, io, time, pathlib
from ctypes import *
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

X = CDLL('libX11.so.6'); L = CDLL('libGL.so.1')
X.XOpenDisplay.restype = c_void_p; dpy = c_void_p(X.XOpenDisplay(None))
L.glXGetProcAddress.restype = c_void_p
def px(name, res, *args): return CFUNCTYPE(res, *args)(L.glXGetProcAddress(name.encode()))
L.glXChooseFBConfig.restype = POINTER(c_void_p); L.glXChooseFBConfig.argtypes = [c_void_p, c_int, POINTER(c_int), POINTER(c_int)]
cnt = c_int(); att = (c_int * 5)(0x8010, 0x4, 0x8011, 0x1, 0)
fb = L.glXChooseFBConfig(dpy, 0, att, byref(cnt))
L.glXCreatePbuffer.restype = c_void_p; L.glXCreatePbuffer.argtypes = [c_void_p, c_void_p, POINTER(c_int)]
pb = L.glXCreatePbuffer(dpy, fb[0], (c_int * 5)(0x8041, 8, 0x8040, 8, 0))
mk = px('glXCreateContextAttribsARB', c_void_p, c_void_p, c_void_p, c_void_p, c_int, POINTER(c_int))
ctx = mk(dpy, fb[0], None, 1, (c_int * 7)(0x2091, 4, 0x2092, 5, 0x9126, 1, 0))
L.glXMakeContextCurrent.argtypes = [c_void_p] * 4; assert L.glXMakeContextCurrent(dpy, pb, pb, ctx)

I, F, P = c_int, c_float, c_void_p
SIG = {'uniform1f': (I, F), 'uniform2f': (I, F, F), 'uniform3f': (I, F, F, F), 'uniform4f': (I, F, F, F, F), 'texParameterf': (I, I, F), 'clearColor': (F, F, F, F)}
cache = {}
def gl(name, args, sig=None, res=None):
    key = (name, len(args))
    if key not in cache: cache[key] = px('gl' + name[0].upper() + name[1:], res, *(sig or SIG.get(name) or [I] * len(args)))
    return cache[key](*args)
def gen(name): r = c_uint(); gl(name, (1, byref(r)), (I, P)); return r.value
def drop(name, v): r = c_uint(v or 0); gl(name, (1, byref(r)), (I, P))

tmp = pathlib.Path(sys.argv[2]); tmp.mkdir(parents=True, exist_ok=True)
root = pathlib.Path(__file__).resolve().parents[2]
f = TTFont(root / 'assets/fonts/pg-num-700.woff2'); f.flavor = None; buf = io.BytesIO(); f.save(buf); ttf = buf.getvalue()
def font(px_): return ImageFont.truetype(io.BytesIO(ttf), max(1, int(round(px_))))
def canvas(a):
    im = Image.new('L', (int(a['w']), int(a['ht'])), 0); d = ImageDraw.Draw(im)
    for s, x, y, fnt in a['c']: d.text((x, y), s, fill=255, font=font(float(fnt.split(' ')[1][:-2])), anchor='mm')
    return im.tobytes()

H, size, scr = {}, (8, 8), {}
def screen():
    if scr.get('s') != size:
        t = gen('genTextures'); gl('bindTexture', (0xde1, t)); gl('texStorage2D', (0xde1, 1, 0x8058, *size))
        b = gen('genFramebuffers'); gl('bindFramebuffer', (0x8d40, b)); gl('framebufferTexture2D', (0x8d40, 0x8ce0, 0xde1, t, 0)); scr.update(s=size, f=b)
    return scr['f']
MAKE = {'createVertexArray': 'genVertexArrays', 'createBuffer': 'genBuffers', 'createTexture': 'genTextures', 'createFramebuffer': 'genFramebuffers', 'createRenderbuffer': 'genRenderbuffers'}
DROP = {'deleteTexture': 'deleteTextures', 'deleteFramebuffer': 'deleteFramebuffers', 'deleteRenderbuffer': 'deleteRenderbuffers'}
def status(h, what, log, shader):
    r = c_int(); gl('get%siv' % ('Shader' if shader else 'Program'), (h, what, byref(r)), (I, I, P))
    if not r.value:
        b = create_string_buffer(4000); gl(log, (h, 4000, None, b), (I, I, P, P)); sys.exit(b.value.decode())
mark = None
for line in open(sys.argv[1]):
    c = json.loads(line); k, a = c[0], c[1]
    if k == 'size': size = tuple(a); continue
    if k == 'clock':
        gl('finish', ()); now = time.time()
        if mark: print(a[0], f'{(now - mark) * 1000:.0f}ms')
        mark = now; continue
    if k == 'shot':
        gl('bindFramebuffer', (0x8ca8, screen())); out = create_string_buffer(size[0] * size[1] * 3); gl('pixelStorei', (0xd05, 1))
        gl('readPixels', (0, 0, *size, 0x1907, 0x1401, out), (I, I, I, I, I, I, P))
        Image.frombytes('RGB', size, out.raw).transpose(Image.FLIP_TOP_BOTTOM).save(tmp / a[0]); e = gl('getError', (), (), I)
        if e: print('GL error', hex(e), a[0])
        continue
    raw = {i: base64.b64decode(x['b']) for i, x in enumerate(a) if isinstance(x, dict) and 'b' in x}
    v = [H[x['h']] if isinstance(x, dict) and 'h' in x else x for x in a]
    if k in MAKE: H[c[2]] = gen(MAKE[k])
    elif k in DROP: drop(DROP[k], v[0])
    elif k == 'createProgram': H[c[2]] = gl(k, (), (), I)
    elif k == 'createShader': H[c[2]] = gl(k, (v[0],), (I,), I)
    elif k == 'getUniformLocation': H[c[2]] = gl(k, (v[0], v[1].encode()), (I, c_char_p), I)
    elif k == 'shaderSource': s = c_char_p(v[1].encode()); gl(k, (v[0], 1, byref(s), None), (I, I, P, P))
    elif k == 'compileShader': gl(k, (v[0],)); status(v[0], 0x8b81, 'getShaderInfoLog', True)
    elif k == 'linkProgram': gl(k, (v[0],)); status(v[0], 0x8b82, 'getProgramInfoLog', False)
    elif k == 'bindVertexArray': gl(k, (v[0] or 0,))
    elif k == 'bindFramebuffer': gl(k, (v[0], v[1] if v[1] is not None else screen()))
    elif k == 'bufferData': gl(k, (v[0], len(raw[1]), raw[1], v[2]), (I, c_ssize_t, P, I))
    elif k == 'bufferSubData': gl(k, (v[0], v[1], len(raw[2]), raw[2]), (I, c_ssize_t, c_ssize_t, P))
    elif k == 'vertexAttribPointer': gl(k, (v[0], v[1], v[2], int(v[3]), v[4], v[5]), (I, I, I, I, I, P))
    elif k == 'uniformMatrix4fv': gl(k, (v[0], 1, 0, raw[2]), (I, I, I, P))
    elif k == 'uniform4fv': gl(k, (v[0], len(raw[1]) // 16, raw[1]), (I, I, P))
    elif k == 'texImage2D': gl('pixelStorei', (0xcf5, 1)); gl(k, (v[0], v[1], v[2], int(a[5]['w']), int(a[5]['ht']), 0, v[3], v[4], canvas(a[5])), (I, I, I, I, I, I, I, I, P))
    elif k == 'texSubImage2D': gl(k, (*v[:8], raw[8]), (I,) * 8 + (P,))
    elif k == 'depthMask': gl(k, (int(v[0]),))
    elif k == 'getError': pass
    else: gl(k, tuple(int(x) if isinstance(x, bool) else x for x in v))

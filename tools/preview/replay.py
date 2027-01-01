"""mock-gl.mjs의 기록을 읽어 실제 OpenGL(Mesa)로 그리고 PNG로 저장합니다.
실행: xvfb-run -a python replay.py 기록파일 출력폴더"""
import sys, json, base64, os, ctypes
import moderngl
ctx = moderngl.create_standalone_context()
from OpenGL.GL import *
from OpenGL import GL as G
import numpy as np
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
H = {}
cur = {'prog': None}
screen = {}

def val(a):
    if isinstance(a, dict):
        if 'img' in a: return a
        if 'h' in a: return H[a['h']]
        if 'f' in a: return np.frombuffer(base64.b64decode(a['f']), np.float32)
    return a

def screen_fbo(w, h):
    if screen.get('s') != (w, h):
        t = glGenTextures(1); glBindTexture(GL_TEXTURE_2D, t)
        glTexStorage2D(GL_TEXTURE_2D, 1, GL_RGBA8, w, h)
        f = glGenFramebuffers(1); glBindFramebuffer(GL_FRAMEBUFFER, f)
        glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, t, 0)
        screen.update(s=(w, h), f=f)
    return screen['f']

pend = False
glPixelStorei(GL_UNPACK_ALIGNMENT, 1); glPixelStorei(GL_PACK_ALIGNMENT, 1)
for line in open(src):
    c = json.loads(line)
    k, a = c[0], c[1]
    if k == 'size': size = a; continue
    if k == 'shot':
        w, h = size
        glBindFramebuffer(GL_READ_FRAMEBUFFER, screen_fbo(w, h))
        d = glReadPixels(0, 0, w, h, GL_RGB, GL_UNSIGNED_BYTE)
        Image.frombytes('RGB', (w, h), d).transpose(Image.FLIP_TOP_BOTTOM).save(os.path.join(out, a[0]))
        e = glGetError()
        if e: print('GL error', e, a[0])
        continue
    v = [val(x) for x in a]
    if k == 'createProgram': H[c[2]] = glCreateProgram()
    elif k == 'createShader': H[c[2]] = glCreateShader(v[0])
    elif k == 'createVertexArray': H[c[2]] = glGenVertexArrays(1)
    elif k == 'createBuffer': H[c[2]] = glGenBuffers(1)
    elif k == 'createTexture': H[c[2]] = glGenTextures(1)
    elif k == 'createFramebuffer': H[c[2]] = glGenFramebuffers(1)
    elif k == 'createRenderbuffer': H[c[2]] = glGenRenderbuffers(1)
    elif k == 'getUniformLocation': H[c[2]] = glGetUniformLocation(v[0], v[1])
    elif k == 'compileShader':
        glCompileShader(v[0])
        if not glGetShaderiv(v[0], GL_COMPILE_STATUS): sys.exit('SHADER: ' + glGetShaderInfoLog(v[0]).decode())
    elif k == 'linkProgram':
        glLinkProgram(v[0])
        if not glGetProgramiv(v[0], GL_LINK_STATUS): sys.exit('LINK: ' + glGetProgramInfoLog(v[0]).decode())
    elif k == 'bindVertexArray': glBindVertexArray(v[0] or 0)
    elif k == 'bindFramebuffer': glBindFramebuffer(v[0], v[1] if v[1] is not None else screen_fbo(*size))
    elif k == 'bufferData': glBufferData(v[0], v[1].nbytes, v[1], v[2])
    elif k == 'vertexAttribPointer': glVertexAttribPointer(v[0], v[1], v[2], v[3], v[4], ctypes.c_void_p(v[5]))
    elif k == 'uniformMatrix4fv': glUniformMatrix4fv(v[0], 1, GL_FALSE, v[2])
    elif k == 'texImage2D':
        im = a[5]; glTexImage2D(GL_TEXTURE_2D, 0, v[2], im['w'], im['h'], 0, v[3], v[4], base64.b64decode(im['img']))
    elif k == 'deleteTexture': glDeleteTextures(1, [v[0]])
    elif k == 'deleteFramebuffer': glDeleteFramebuffers(1, [v[0]])
    elif k == 'deleteRenderbuffer': glDeleteRenderbuffers(1, [v[0]])
    else: getattr(G, 'gl' + k[0].upper() + k[1:])(*v)
print('done')

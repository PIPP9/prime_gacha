// WebGL2 호출을 받아 적는 가짜 컨텍스트와 캔버스. paint.py가 이 기록을 진짜 OpenGL(Mesa)로 그립니다.
// 브라우저 없이 대전 필드를 눈으로 확인하는 데 씁니다: node tools/preview/field.mjs 출력폴더
import { writeSync } from 'node:fs';

const C = Object.fromEntries(`VERTEX_SHADER 8b31 FRAGMENT_SHADER 8b30 COMPILE_STATUS 8b81 LINK_STATUS 8b82 TEXTURE0 84c0 TEXTURE_2D de1 ARRAY_BUFFER 8892 STATIC_DRAW 88e4 DYNAMIC_DRAW 88e8 FLOAT 1406 TRIANGLES 4 TRIANGLE_STRIP 5
RGBA16F 881a RGBA8 8058 R8 8229 RED 1903 RGBA 1908 RGBA8UI 8d7c RGBA_INTEGER 8d99 R16UI 8234 RED_INTEGER 8d94 UNSIGNED_BYTE 1401 UNSIGNED_SHORT 1403 TEXTURE_MIN_FILTER 2801 TEXTURE_MAG_FILTER 2800 LINEAR 2601 LINEAR_MIPMAP_LINEAR 2703 NEAREST 2600 UNPACK_ALIGNMENT cf5
TEXTURE_WRAP_S 2802 TEXTURE_WRAP_T 2803 CLAMP_TO_EDGE 812f FRAMEBUFFER 8d40 READ_FRAMEBUFFER 8ca8 DRAW_FRAMEBUFFER 8ca9 COLOR_ATTACHMENT0 8ce0 DEPTH_ATTACHMENT 8d00 RENDERBUFFER 8d41 DEPTH_COMPONENT24 81a6 COLOR_BUFFER_BIT 4000 DEPTH_BUFFER_BIT 100
BLEND be2 DEPTH_TEST b71 CULL_FACE b44 FRONT 404 BACK 405 SRC_ALPHA 302 ONE_MINUS_SRC_ALPHA 303 ONE 1 LEQUAL 203 R11F_G11F_B10F 8c3a SAMPLES 80a9 FRAMEBUFFER_COMPLETE 8cd5`.split(/\s+/).reduce((a, x, i, l) => (i % 2 ? a : [...a, [x, parseInt(l[i + 1], 16)]]), []));

const pack = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
export function recorder(fd) {
  let id = 0;
  const line = (o) => writeSync(fd, `${JSON.stringify(o)}\n`);
  const arg = (a) => (a && a.__id ? { h: a.__id } : ArrayBuffer.isView(a) ? { b: pack(a) } : a && a.__canvas ? { c: a.__canvas, w: a.width, ht: a.height } : a);
  const gl = new Proxy({}, {
    get(_, k) {
      if (k in C) return C[k];
      if (k === 'getExtension') return (n) => (n === 'EXT_color_buffer_float' ? {} : null);
      if (k === 'getInternalformatParameter') return () => [4];
      if (k === 'checkFramebufferStatus') return () => C.FRAMEBUFFER_COMPLETE;
      if (k === 'invalidateFramebuffer' || k === 'deleteShader') return () => {};
      if (k === 'isContextLost') return () => false;
      if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
      if (/^create|^getUniformLocation/.test(k)) return (...a) => { const r = { __id: ++id }; line([k, a.map(arg), id]); return r; };
      return (...a) => line([k, a.map(arg)]);
    },
  });
  const makeCanvas = (width, height) => {
    const ops = [];
    const x = { fillStyle: '', font: '', fillRect: () => {}, fillText: (s, a, b) => ops.push([s, a, b, x.font]) };
    return { width, height, __canvas: ops, getContext: () => x };
  };
  const canvas = { getContext: () => gl, set width(v) { this.w = v; }, set height(v) { line(['size', [this.w, v]]); } };
  return { gl, canvas, makeCanvas, shot: (name) => line(['shot', [name]]), clock: (name) => line(['clock', [name]]) };
}

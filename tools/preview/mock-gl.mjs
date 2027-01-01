// WebGL2 호출을 그대로 받아 적는 가짜 컨텍스트. replay.py가 이 기록을 실제 OpenGL로 다시 그립니다.
import { writeSync } from 'node:fs';

const C = {
  VERTEX_SHADER: 0x8b31, FRAGMENT_SHADER: 0x8b30, COMPILE_STATUS: 0x8b81, LINK_STATUS: 0x8b82, TEXTURE0: 0x84c0, TEXTURE_2D: 0xde1, ARRAY_BUFFER: 0x8892, STATIC_DRAW: 0x88e4, FLOAT: 0x1406,
  TRIANGLES: 4, TRIANGLE_STRIP: 5, RGBA16F: 0x881a, RGBA8: 0x8058, R8: 0x8229, RED: 0x1903, UNSIGNED_BYTE: 0x1401, TEXTURE_MIN_FILTER: 0x2801, TEXTURE_MAG_FILTER: 0x2800, LINEAR: 0x2601, LINEAR_MIPMAP_LINEAR: 0x2703,
  TEXTURE_WRAP_S: 0x2802, TEXTURE_WRAP_T: 0x2803, CLAMP_TO_EDGE: 0x812f, FRAMEBUFFER: 0x8d40, READ_FRAMEBUFFER: 0x8ca8, DRAW_FRAMEBUFFER: 0x8ca9, COLOR_ATTACHMENT0: 0x8ce0, DEPTH_ATTACHMENT: 0x8d00, RENDERBUFFER: 0x8d41, DEPTH_COMPONENT24: 0x81a6,
  COLOR_BUFFER_BIT: 0x4000, DEPTH_BUFFER_BIT: 0x100, NEAREST: 0x2600, BLEND: 0xbe2, DEPTH_TEST: 0xb71, CULL_FACE: 0xb44, FRONT: 0x404, BACK: 0x405, SRC_ALPHA: 0x302, ONE_MINUS_SRC_ALPHA: 0x303, ONE: 1, LEQUAL: 0x203, R11F_G11F_B10F: 0x8c3a, SAMPLES: 0x80a9, FRAMEBUFFER_COMPLETE: 0x8cd5,
};

export function mockGL(fd) {
  let id = 0;
  const send = (o) => writeSync(fd, `${JSON.stringify(o)}\n`);
  const arg = (a) => {
    if (a && a.__id) return { h: a.__id };
    if (a instanceof Float32Array) return { f: Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64') };
    if (a && a.getContext) { const d = a.getContext('2d').getImageData(0, 0, a.width, a.height).data; const r = Buffer.alloc(a.width * a.height); for (let i = 0; i < r.length; i++) r[i] = d[i * 4]; return { img: r.toString('base64'), w: a.width, h: a.height }; }
    return a;
  };
  return new Proxy({}, {
    get(_, k) {
      if (k in C) return C[k];
      if (k === 'getExtension') return (n) => (n === 'EXT_color_buffer_float' ? {} : null);
      if (k === 'getInternalformatParameter') return () => [4];
      if (k === 'checkFramebufferStatus') return () => C.FRAMEBUFFER_COMPLETE;
      if (k === 'invalidateFramebuffer') return () => {};
      if (k === 'isContextLost') return () => false;
      if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
      if (/^create|^getUniformLocation/.test(k)) return (...a) => { const r = { __id: ++id }; send([k, a.map(arg), id]); return r; };
      return (...a) => send([k, a.map(arg)]);
    },
  });
}

// WebGL2를 얇게 감싼 도우미
export class GL {
  constructor(gl) { this.gl = gl; this.hdr = !!gl.getExtension('EXT_color_buffer_float') || !!gl.getExtension('EXT_color_buffer_half_float'); }

  program(vs, fs) {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`셰이더 오류: ${gl.getShaderInfoLog(s)}`);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`셰이더 연결 오류: ${gl.getProgramInfoLog(p)}`);
    const loc = new Map();
    const at = (n) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n); };
    return {
      use: (u) => { gl.useProgram(p); for (const k in u) this.#set(at(k), u[k]); },
    };
  }

  #set(l, v) {
    const { gl } = this;
    if (l === null) return;
    if (typeof v === 'number') gl.uniform1f(l, v);
    else if (v.unit !== undefined) { gl.activeTexture(gl.TEXTURE0 + v.unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, v.unit); }
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else gl.uniformMatrix4fv(l, false, v);
  }

  /** layout: [[위치, 성분 수, 인스턴스마다 바뀌는지]] */
  mesh(data, layout, instances) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bind = (arr, lay, div) => {
      const b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      const stride = lay.reduce((a, [, n]) => a + n, 0);
      let off = 0;
      for (const [i, n] of lay) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4);
        if (div) gl.vertexAttribDivisor(i, 1);
        off += n;
      }
      return arr.length / stride;
    };
    const count = bind(data, layout, false);
    const inst = instances ? bind(instances.data, instances.layout, true) : 0;
    gl.bindVertexArray(null);
    return { draw: () => { gl.bindVertexArray(vao); if (inst) gl.drawArraysInstanced(gl.TRIANGLES, 0, count, inst); else gl.drawArrays(gl.TRIANGLES, 0, count); } };
  }

  /** 색 텍스처에 그리는 화면. samples가 있으면 계단 현상을 줄여 그린 뒤 텍스처로 옮깁니다. */
  target(w, h, { samples = 0, depth = false } = {}) {
    const { gl } = this;
    const fmt = this.hdr ? gl.RGBA16F : gl.RGBA8;
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, fmt, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const out = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, out);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let draw = out;
    const rb = [];
    const buf = (f, a) => {
      const r = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, a, gl.RENDERBUFFER, r);
      rb.push(r);
    };
    if (samples || depth) {
      draw = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
      buf(fmt, gl.COLOR_ATTACHMENT0);
      if (depth) buf(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    }
    return {
      w, h, tex,
      bind: () => { gl.bindFramebuffer(gl.FRAMEBUFFER, draw); gl.viewport(0, 0, w, h); },
      resolve: () => {
        if (draw === out) return;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, draw);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      },
      free: () => { gl.deleteTexture(tex); gl.deleteFramebuffer(out); if (draw !== out) gl.deleteFramebuffer(draw); rb.forEach((r) => gl.deleteRenderbuffer(r)); },
    };
  }
}

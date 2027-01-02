// WebGL2를 얇게 감싼 도우미
export class GL {
  constructor(gl) {
    this.gl = gl;
    const float = !!gl.getExtension('EXT_color_buffer_float');
    this.hdr = float || !!gl.getExtension('EXT_color_buffer_half_float');
    this.packed = float;     // R11F_G11F_B10F에 그릴 수 있는지. 번짐 단계에 쓰면 대역폭이 절반입니다.
    this.checks = [];
    this.#formats();
  }

  /** 기기가 정말로 그릴 수 있는 형식과 계단 줄이기 단계를 확인합니다. */
  #formats() {
    const { gl } = this;
    if (this.hdr && !this.#draws(gl.RGBA16F)) this.hdr = false;
    if (!this.hdr || (this.packed && !this.#draws(gl.R11F_G11F_B10F))) this.packed = false;
    this.color = this.hdr ? gl.RGBA16F : gl.RGBA8;
    const n = gl.getInternalformatParameter(gl.RENDERBUFFER, this.color, gl.SAMPLES);
    this.maxSamples = n?.length ? Math.max(...n) : 0;
  }
  #draws(fmt) {
    const { gl } = this;
    const t = this.target(4, 4, { fmt });
    t.bind();
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    t.free();
    return ok;
  }

  /** 먼저 모두 맡겨 두고 ready()에서 한꺼번에 확인해야, 드라이버가 여러 셰이더를 나란히 준비합니다. */
  program(vs, fs) {
    const { gl } = this;
    const p = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    this.checks.push([p, shaders]);
    const loc = new Map();
    const at = (n) => { if (!loc.has(n)) loc.set(n, gl.getUniformLocation(p, n)); return loc.get(n); };
    return {
      id: p,
      use: (u) => { gl.useProgram(p); for (const k in u) this.#set(at(k), u[k]); },
    };
  }

  ready() {
    const { gl } = this;
    for (const [p, shaders] of this.checks.splice(0)) {
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`셰이더 오류: ${shaders.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`.slice(0, 400));
      shaders.forEach((s) => gl.deleteShader(s));
    }
  }

  #set(l, v) {
    const { gl } = this;
    if (l === null) return;
    if (typeof v === 'number') gl.uniform1f(l, v);
    else if (v.unit !== undefined) { gl.activeTexture(gl.TEXTURE0 + v.unit); gl.bindTexture(gl.TEXTURE_2D, v.tex); gl.uniform1i(l, v.unit); }
    else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) gl.uniform3f(l, v[0], v[1], v[2]);
    else if (v.length === 4) gl.uniform4f(l, v[0], v[1], v[2], v[3]);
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
  target(w, h, { samples = 0, depth = false, fmt = this.color } = {}) {
    const { gl } = this;
    samples = Math.min(samples, this.maxSamples || 0);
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
    if (samples) {
      draw = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
      buf(fmt, gl.COLOR_ATTACHMENT0);
    }
    if (depth) buf(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
    // 다 쓴 깊이와 여러 겹의 색은 버린다고 알려, 휴대폰 GPU가 메모리에 옮겨 적지 않게 합니다.
    const waste = [...(samples ? [gl.COLOR_ATTACHMENT0] : []), ...(depth ? [gl.DEPTH_ATTACHMENT] : [])];
    return {
      w, h, tex, samples,
      bind: () => { gl.bindFramebuffer(gl.FRAMEBUFFER, draw); gl.viewport(0, 0, w, h); },
      /** 그리기를 마칩니다. 이 뒤로 tex를 읽을 수 있습니다. */
      finish: () => {
        if (draw !== out) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, draw);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, out);
          gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }
        if (waste.length) gl.invalidateFramebuffer(draw === out ? gl.FRAMEBUFFER : gl.READ_FRAMEBUFFER, waste);
      },
      free: () => { gl.deleteTexture(tex); gl.deleteFramebuffer(out); if (draw !== out) gl.deleteFramebuffer(draw); rb.forEach((r) => gl.deleteRenderbuffer(r)); },
    };
  }
}

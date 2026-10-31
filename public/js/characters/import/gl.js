// Personagem a partir de PNG (pacote P): desenho do boneco em WebGL2 (OffscreenCanvas no worker, ou um
// canvas comum). Um único desenho por malha com teste de profundidade (partes na frente/atrás certas em
// qualquer vista), textura com mipmaps e alfa pré-multiplicado, em duas passadas (miolo opaco grava a
// profundidade; bordas suaves se misturam por cima). Ajustes de cor (brilho, contraste, saturação, matiz,
// tingimento) no shader — não destrutivos.

const VS = `#version 300 es
in vec3 aPos; in vec2 aUv; in vec2 aUv2; in vec2 aSide; in vec2 aUv3;
out vec2 vUv; out vec2 vUv2; out float vSide; out float vProf; out vec2 vUv3;
void main() { vUv = aUv; vUv2 = aUv2; vSide = aSide.x; vProf = aSide.y; vUv3 = aUv3; gl_Position = vec4(aPos, 1.0); }`;
const FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform float uPass;
uniform vec4 uAdj;   // brilho, contraste, saturação, matiz (rad)
uniform vec4 uTint;  // cor, força
uniform float uDim;  // escurece (lado de trás / sombra)
in vec2 vUv; in vec2 vUv2; in float vSide; in float vProf; in vec2 vUv3;
out vec4 o;
void main() {
  vec4 c = texture(uTex, vUv);
  if (vSide > 0.01) {
    // lateral: cor da camada lateral (sem contorno, suavizada), recorte (alfa) da original
    vec4 s = texture(uTex, vUv2);
    // texel da frente quase transparente (borda/vão) não tem cor confiável: usa a lateral
    float w = max(vSide, smoothstep(0.6, 0.05, c.a));
    vec3 cc = mix(c.rgb / max(c.a, 1e-4), s.rgb / max(s.a, 1e-4), w);
    // imagem de lado enviada pelo jogador (perfil): manda nas laterais onde tem desenho
    vec4 pr = texture(uTex, vUv3);
    cc = mix(cc, pr.rgb / max(pr.a, 1e-4), smoothstep(0.35, 0.7, pr.a) * vProf);
    float aa = mix(c.a, max(c.a, s.a), smoothstep(0.0, 0.3, vSide));
    c = vec4(cc * aa, aa);
  }
  if (uPass < 0.5) { if (c.a < 0.5) discard; } else { if (c.a >= 0.5 || c.a < 0.012) discard; }
  vec3 rgb = c.rgb / max(c.a, 1e-4);
  rgb = (rgb - 0.5) * uAdj.y + 0.5 + uAdj.x;
  float l = dot(rgb, vec3(0.299, 0.587, 0.114));
  rgb = mix(vec3(l), rgb, uAdj.z);
  if (abs(uAdj.w) > 0.001) {
    // giro de matiz (YIQ)
    float Y = dot(rgb, vec3(0.299, 0.587, 0.114));
    float I = dot(rgb, vec3(0.596, -0.274, -0.322));
    float Q = dot(rgb, vec3(0.211, -0.523, 0.312));
    float cs = cos(uAdj.w), sn = sin(uAdj.w);
    vec2 iq = vec2(I * cs - Q * sn, I * sn + Q * cs);
    rgb = vec3(Y + 0.956 * iq.x + 0.621 * iq.y, Y - 0.272 * iq.x - 0.647 * iq.y, Y - 1.106 * iq.x + 1.703 * iq.y);
  }
  rgb = mix(rgb, rgb * uTint.rgb * 1.5, uTint.a);
  rgb *= uDim;
  o = vec4(clamp(rgb, 0.0, 1.0) * c.a, c.a);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('shader: ' + gl.getShaderInfoLog(s));
  return s;
}

export class PuppetGL {
  /** canvas: OffscreenCanvas ou HTMLCanvasElement. */
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, preserveDrawingBuffer: false, powerPreference: 'low-power' });
    if (!gl) throw new Error('WebGL2 indisponível');
    this.gl = gl;
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.bindAttribLocation(p, 1, 'aUv');
    gl.bindAttribLocation(p, 2, 'aUv2');
    gl.bindAttribLocation(p, 3, 'aSide');
    gl.bindAttribLocation(p, 4, 'aUv3');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('programa: ' + gl.getProgramInfoLog(p));
    this.prog = p;
    this.u = { tex: gl.getUniformLocation(p, 'uTex'), pass: gl.getUniformLocation(p, 'uPass'), adj: gl.getUniformLocation(p, 'uAdj'), tint: gl.getUniformLocation(p, 'uTint'), dim: gl.getUniformLocation(p, 'uDim') };
    this.models = new Map();
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  }

  /** Textura RGBA (dados com alfa reto) → pré-multiplicada com mipmaps. */
  makeTexture(img) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (img.data) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, img.w, img.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(img.data.buffer, img.data.byteOffset, img.data.byteLength));
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return t;
  }

  /** Malha: { uv: Float32Array, idx: Uint16Array|Uint32Array, nv }, textura própria. */
  addMesh(key, mesh, atlas) {
    const gl = this.gl;
    this.removeModel(key);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.nv * 12, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const uv = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uv);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    const uv2 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uv2);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uv2 || mesh.uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    const side = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, side);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.nv * 8, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0);
    const uv3 = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uv3);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.uv3 || new Float32Array(mesh.nv * 2), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    const tex = this.makeTexture(atlas);
    this.models.set(key, { ranges: mesh.ranges || null, vao, pos, uv, uv2, uv3, side, ib, tex, count: mesh.idx.length, type: mesh.idx instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, nv: mesh.nv });
  }

  /** Adesivos (acessórios): textura própria + buffers dinâmicos (sem índice). */
  setSprites(key, atlas) {
    const gl = this.gl;
    this.removeSprites(key);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const pos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pos);
    gl.bufferData(gl.ARRAY_BUFFER, 12 * 6 * 16, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const uv = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uv);
    gl.bufferData(gl.ARRAY_BUFFER, 8 * 6 * 16, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    gl.disableVertexAttribArray(3);
    gl.disableVertexAttribArray(4);
    gl.bindVertexArray(null);
    this.sprites = this.sprites || new Map();
    this.sprites.set(key, { vao, pos, uv, cap: 6 * 16, tex: this.makeTexture(atlas) });
  }
  removeSprites(key) {
    const S = this.sprites?.get(key);
    if (!S) return;
    const gl = this.gl;
    gl.deleteVertexArray(S.vao); gl.deleteBuffer(S.pos); gl.deleteBuffer(S.uv); gl.deleteTexture(S.tex);
    this.sprites.delete(key);
  }

  /** Troca só a textura (edição de pintura). */
  setTexture(key, atlas) {
    const m = this.models.get(key);
    if (!m) return;
    this.gl.deleteTexture(m.tex);
    m.tex = this.makeTexture(atlas);
  }

  removeModel(key) {
    const m = this.models.get(key);
    if (!m) return;
    const gl = this.gl;
    gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.pos); gl.deleteBuffer(m.uv); gl.deleteBuffer(m.uv2); gl.deleteBuffer(m.uv3); gl.deleteBuffer(m.side); gl.deleteBuffer(m.ib); gl.deleteTexture(m.tex);
    this.models.delete(key);
  }
  has(key) { return this.models.has(key); }

  /**
   * Desenha. draws = [{ key, clip: Float32Array(nv*3), side?: Float32Array(nv), adjust?: {brightness, contrast, saturation, hue, tint, tintAmount}, dim? }]
   * (todas no mesmo quadro e no mesmo buffer de profundidade). Não limpa se opts.keep.
   */
  render(W, H, draws, opts = {}) {
    const gl = this.gl;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    gl.viewport(0, 0, W, H);
    if (!opts.keep) {
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
    gl.useProgram(this.prog);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.frontFace(gl.CCW);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.u.tex, 0);
    for (const pass of [0, 1]) {
      gl.uniform1f(this.u.pass, pass);
      gl.depthFunc(pass ? gl.LEQUAL : gl.LESS);
      gl.depthMask(!pass);
      for (const d of draws) {
        const m = this.models.get(d.key);
        if (!m) continue;
        const a = d.adjust || {};
        gl.uniform4f(this.u.adj, a.brightness || 0, a.contrast ?? 1, a.saturation ?? 1, (a.hue || 0) * Math.PI / 180);
        const tc = hexRgb(a.tint || '#ffffff');
        gl.uniform4f(this.u.tint, tc[0], tc[1], tc[2], a.tintAmount || 0);
        gl.uniform1f(this.u.dim, d.dim ?? 1);
        gl.bindVertexArray(m.vao);
        if (pass === 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, m.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.clip, 0, m.nv * 3);
          if (d.side) { gl.bindBuffer(gl.ARRAY_BUFFER, m.side); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.side, 0, m.nv * 2); }
        }
        gl.bindTexture(gl.TEXTURE_2D, m.tex);
        if (d.hide?.length && m.ranges) {
          // membros perdidos (desmembramento): não desenha as partes escondidas
          const bpe = m.type === gl.UNSIGNED_INT ? 4 : 2;
          for (const r of m.ranges) if (!d.hide.includes(r.part) && r.count) gl.drawElements(gl.TRIANGLES, r.count, m.type, r.start * bpe);
        } else gl.drawElements(gl.TRIANGLES, m.count, m.type, 0);
        // acessórios presos aos ossos
        const sp = d.sprites && this.sprites?.get(d.sprites.key);
        if (sp && d.sprites.n) {
          gl.bindVertexArray(sp.vao);
          gl.vertexAttrib2f(3, 0, 0);
          gl.vertexAttrib2f(4, 0, 0);
          if (pass === 0) {
            if (d.sprites.n > sp.cap) {
              sp.cap = d.sprites.n * 2;
              gl.bindBuffer(gl.ARRAY_BUFFER, sp.pos); gl.bufferData(gl.ARRAY_BUFFER, sp.cap * 12, gl.DYNAMIC_DRAW);
              gl.bindBuffer(gl.ARRAY_BUFFER, sp.uv); gl.bufferData(gl.ARRAY_BUFFER, sp.cap * 8, gl.DYNAMIC_DRAW);
            }
            gl.bindBuffer(gl.ARRAY_BUFFER, sp.pos); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.sprites.pos, 0, d.sprites.n * 3);
            gl.bindBuffer(gl.ARRAY_BUFFER, sp.uv); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d.sprites.uv, 0, d.sprites.n * 2);
          }
          gl.bindTexture(gl.TEXTURE_2D, sp.tex);
          gl.uniform4f(this.u.adj, 0, 1, 1, 0);
          gl.uniform4f(this.u.tint, 1, 1, 1, 0);
          gl.drawArrays(gl.TRIANGLES, 0, d.sprites.n);
        }
      }
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  dispose() { for (const k of [...(this.sprites?.keys() || [])]) this.removeSprites(k); for (const k of [...this.models.keys()]) this.removeModel(k); try { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch { } }
}

function hexRgb(h) {
  const n = parseInt(String(h).replace('#', ''), 16) || 0xffffff;
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

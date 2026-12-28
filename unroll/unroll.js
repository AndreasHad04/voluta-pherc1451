// The scroll rolls open as far as the slider says. Every point knows its place in the rolled scroll and its place on the flat strip,
// the graphics card moves it from one to the other. unroll.json and geo.bin.gz come from the meshes of the release.
(async () => {
  const $ = id => document.getElementById(id), canvas = $('gl')
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' })
  if (!gl || typeof DecompressionStream === 'undefined') { $('wait').textContent = 'This page needs a newer browser with WebGL 2.';
  return }
  const get = async (url, tries = 4) => {
    for (let i = 1; ; i++) try { const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} ${r.status}`);
    return r } catch (e) { if (i === tries) throw e;
    await new Promise(q => setTimeout(q, 300 * i * i)) }
  }
  const unzip = async url => {
    const b = await (await get(url)).arrayBuffer(), h = new Uint8Array(b, 0, 2)
    return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b
  }
  const [P, geo, roll] = await Promise.all([get('unroll.json').then(r => r.json()), unzip('geo.bin.gz'), unzip('roll.bin.gz')])
  const R = new Float32Array(roll), raw = new Int16Array(geo), NODE = P.node, FLOAT = 0.02, phone = matchMedia('(pointer: coarse)').matches

  // one vertex: rolled place (3 int16), node column and row on the strip (2 uint16), normal (3 int8)
  const total = P.turns.reduce((s, t) => s + t.nr * t.nc, 0), buf = new ArrayBuffer(total * 16), i16 = new Int16Array(buf), u16 = new Uint16Array(buf), i8 = new Int8Array(buf)
  const index = P.chunks.map(() => [])
  let at = 0, v0 = 0
  for (const t of P.turns) {
    const n = t.nr * t.nc, q = [new Int16Array(n), new Int16Array(n), new Int16Array(n)]
    for (const k of [0, 1, 2]) for (let r = 0; r < t.nr; r++) for (let c = 0, v = 0; c < t.nc; c++) q[k][r * t.nc + c] = v = (v + raw[at++]) << 16 >> 16
    const ok = i => q[0][i] !== -32768, S = P.scale, p = (i, k) => q[k][i] * S[k]
    for (let r = 0; r < t.nr; r++) for (let c = 0; c < t.nc; c++) {
      const i = r * t.nc + c, o = v0 + i
      i16[o * 8] = q[0][i];
      i16[o * 8 + 1] = q[1][i];
      i16[o * 8 + 2] = q[2][i]
      u16[o * 8 + 4] = t.x + Math.min(c * t.kc, t.w - 1);
      u16[o * 8 + 5] = t.y + Math.min(r * P.rows, t.h - 1)
      if (!ok(i)) continue
      const a = c + 1 < t.nc && ok(i + 1) ? i + 1 : i, b = c && ok(i - 1) ? i - 1 : i, d = r + 1 < t.nr && ok(i + t.nc) ? i + t.nc : i, e = r && ok(i - t.nc) ? i - t.nc : i
      const x = [0, 1, 2].map(k => p(a, k) - p(b, k)), y = [0, 1, 2].map(k => p(e, k) - p(d, k))
      const m = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...m) || 1
      for (const k of [0, 1, 2]) i8[o * 16 + 12 + k] = Math.round(127 * m[k] / l)
      if (r + 1 < t.nr && c + 1 < t.nc && ok(i + 1) && ok(i + t.nc) && ok(i + t.nc + 1)) index[t.chunk].push(o, o + t.nc, o + 1, o + 1, o + t.nc, o + t.nc + 1)
    }
    t.at = v0;
    t.q = q;
    v0 += n
  }

  const shader = (type, src) => { const s = gl.createShader(type);
  gl.shaderSource(s, `#version 300 es
precision highp float;
${src}`);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s }
  const program = (v, f) => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, v));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    const u = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name;
    u[n] = gl.getUniformLocation(p, n) }
    return { p, u }
  }
  // the roller darkens what lies under and beside it
  const SHADOW = `uniform vec4 uRoll;
  uniform vec2 uSpan;
    float shadow(vec3 p) { float d = (p.x - uRoll.x) / (uRoll.y * 1.55 + .15), e = smoothstep(uSpan.x - 2., uSpan.x + 1.5, p.y) * (1. - smoothstep(uSpan.y - 1.5, uSpan.y + 2., p.y));
    return 1. - .82 * uRoll.z * e * exp(-d * d);
    }
    vec3 show(vec3 c) { c = max(c, 0.);
    c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14);
    return pow(clamp(c, 0., 1.), vec3(1. / 2.2));
    }`
  const SHEET = program(`layout(location=0) in vec3 aBody;
  layout(location=1) in vec2 aNode;
  layout(location=2) in vec3 aN;
    uniform mat4 uVP;
    uniform vec3 uScale, uT;
    uniform mat3 uR;
    uniform float uC, uWb, uUnit;
    uniform vec3 uTex;
    out vec2 vTex;
    out vec3 vN, vP;
    out float vK, vU;
    void main() {
      float u = (aNode.x + .5) * uUnit, k = clamp((uC - u) / uWb, 0., 1.);
      k = k * k * (3. - 2. * k);
      vec3 r = uR * (aBody * uScale) + uT, f = vec3(u, -(aNode.y + .5) * uUnit, ${FLOAT}), p = mix(r, f, k);
      p.z = max(p.z, ${FLOAT});
      vN = mix(uR * aN, vec3(0., 0., 1.), k);
      vP = p;
      vK = k;
      vU = u;
      vTex = vec2((aNode.x + .5 - uTex.x) * uTex.y, (aNode.y + .5) * uTex.z);
      gl_Position = uVP * vec4(p, 1.);
    }`, `in vec2 vTex;
    in vec3 vN, vP;
    in float vK, vU;
    out vec4 o;
    uniform sampler2D uScan, uInk;
    uniform vec3 uEye;
    uniform float uInkA, uC; ${SHADOW}
    vec3 papyrus(float s) { return s < .3 ? mix(vec3(.012, .009, .006), vec3(.075, .047, .027), s / .3) : s < .62 ? mix(vec3(.075, .047, .027), vec3(.34, .228, .13), (s - .3) / .32) : mix(vec3(.34, .228, .13), vec3(.86, .675, .44), (s - .62) / .38);
    }
    void main() {
      float s = texture(uScan, vTex).r;
      if (s < .1) discard;
      vec3 V = normalize(uEye - vP), N = normalize(vN);
      float side = dot(N, V) < 0. ? -1. : 1.;
      N *= side;
      vec3 px = dFdx(vP), py = dFdy(vP), a = cross(py, N), b = cross(N, px);
      float det = dot(px, a), g = 1. / max(abs(det), 1e-9) * sign(det);
      N = normalize(N - (a * dFdx(s) + b * dFdy(s)) * g * .035);
      s = clamp((s * 255. - 48.) / 207., 0., 1.);
      vec3 c = papyrus(s);
      float laid = smoothstep(0., 9., uC - vU), ink = side > 0. ? pow(1. - smoothstep(.12, .90, texture(uInk, vTex).r), .72) : 0.;
      c *= mix(vec3(.44, .40, .37), vec3(1.), laid);
      c = mix(c, c * vec3(.040, .032, .030), ink * uInkA * laid);
      vec3 L1 = normalize(vec3(-.55, .42, .74)), L2 = normalize(vec3(.62, .66, .34));
float d1 = max(dot(N, L1), 0.), d2 = max(dot(N, L2), 0.), rim = pow(1. - max(dot(N, V), 0.), 3.);
      float low = mix(.30 + .70 * smoothstep(0., uRoll.y * 1.7, vP.z), 1., vK), in_ = mix(side > 0. ? .42 : 1., 1., vK);
      vec3 h = normalize(L1 + V);
      float sp = pow(max(dot(N, h), 0.), 26.) * .05 * (1. - ink);
      c = c * (vec3(1.95, 1.72, 1.46) * d1 + vec3(.34, .42, .56) * d2 + vec3(.20, .195, .19)) + vec3(.9, .85, .75) * sp + rim * vec3(.018, .022, .030) * (1. - vK);
      o = vec4(show(c * low * in_ * mix(1., shadow(vP), vK) * 1.03), 1.);
    }`)
  const TABLE = program(`layout(location=0) in vec2 aP;
  uniform mat4 uVP;
  uniform vec3 uAt;
  out vec3 vP;
  void main() { vP = vec3(aP * 900. + uAt.xy, 0.);
  gl_Position = uVP * vec4(vP, 1.);
  }`,
    `in vec3 vP;
    out vec4 o;
    uniform vec3 uAt, uEye;
    ${SHADOW}
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }
    void main() { float far = length(vP.xy - uAt.xy) / max(length(uEye - vec3(uAt.xy, 0.)) * 2.6, 1.);
    vec3 c = mix(vec3(.030, .028, .0265), vec3(.0055, .0055, .006), clamp(far, 0., 1.));
    c *= shadow(vP);
    c += (hash(gl_FragCoord.xy) - .5) * .0016;
    o = vec4(show(c), 1.);
    }`)

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.SHORT, false, 16, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, false, 16, 8);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.BYTE, true, 16, 12)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  const all = new Uint32Array(index.reduce((s, q) => s + q.length, 0));
  let e = 0
  P.chunks.forEach((c, i) => { c.first = e;
  c.count = index[i].length;
  for (let k = 0; k < index[i].length; k++) all[e++] = index[i][k];
  index[i] = null });
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all, gl.STATIC_DRAW)
  const quad = gl.createVertexArray();
  gl.bindVertexArray(quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

  // pictures: a small set at once, the sharp ones round the place one looks at
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), grey = v => { const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array([v]));
  return t }, none = grey(0), blank = grey(255)
  const picture = async name => {
    const r = await get(name + '.webp')
    const m = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }), t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, m);
    gl.generateMipmap(gl.TEXTURE_2D);
    m.close()
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    return t
  }
  const two = n => String(n).padStart(2, '0'), keep = phone ? 4 : P.chunks.length
  let busy = 0
  const sharpen = () => {
    if (busy >= 2) return
    const x = cam.x / NODE, far = c => Math.max(c.x - x, x - c.x - c.w, 0), order = P.chunks.map((c, i) => i).sort((a, b) => far(P.chunks[a]) - far(P.chunks[b])), want = order.slice(0, keep)
    for (const i of order.slice(keep)) if (P.chunks[i].sharp) { P.chunks[i].sharp.forEach(t => gl.deleteTexture(t));
    P.chunks[i].sharp = P.chunks[i].asked = null }
    const i = want.find(j => !P.chunks[j].asked);
    if (i === undefined) return
    const c = P.chunks[i];
    c.asked = true;
    busy++
    Promise.all([picture('s' + two(i)), picture('i' + two(i))]).then(t => { c.sharp = t;
    draw() }).catch(() => { c.asked = null }).finally(() => { busy--;
    setTimeout(sharpen, 30) })
    if (busy < 2) sharpen()
  }

  // the state: c cm of the strip are laid down
  const cam = { x: 0, y: 0, z: 0, az: -62, el: 24, d: 34, fx: 0, fy: 0, auto: true }, lim = (v, a, b) => Math.min(b, Math.max(a, v))
  // the view goes with the slider until somebody turns it: share of the strip, azimuth, elevation, distance, shift along the strip
  const WAY = [[0, -62, 24, 34, 0], [.05, -72, 25, 38, 0], [.25, -84, 29, 44, 0], [.5, -96, 34, 37, 0], [.78, -101, 39, 31, 0], [.95, -99, 46, 31, -2], [1, -92, 60, 36, -17]]
  const follow = () => { const f = lim((c - P.c0) / (P.c1 - P.c0), 0, 1), i = Math.max(1, WAY.findIndex(w => w[0] >= f)), a = WAY[i - 1], b = WAY[i], q = (f - a[0]) / (b[0] - a[0]), k = q * q * (3 - 2 * q), at = j => a[j] + (b[j] - a[j]) * k;
  cam.az = at(1);
  cam.el = at(2);
  cam.d = at(3);
  cam.fx = at(4);
  cam.fy = 0 }
  let c = P.c0 + 0.3, ink = 0.9, playing = false, W = 0, H = 0, dirty = false, VP = null, eye = [0, 0, 0]
  const row = (c, k) => { const q = lim((c - P.c0) / (P.c1 - P.c0), 0, 1) * (P.steps - 1), i = Math.min(Math.floor(q), P.steps - 2), f = q - i;
  return R[i * 6 + k] * (1 - f) + R[i * 6 + 6 + k] * f }
  const place = c => {
    const [psi, lift, th, kx, ky, yo] = [0, 1, 2, 3, 4, 5].map(k => row(c, k)), T = [Math.cos(psi), Math.sin(psi)], N = [-T[1], T[0]], ct = Math.cos(th), st = Math.sin(th), h = lift - N[0] * kx - N[1] * ky
    return { r: Math.hypot(kx, ky), yo, m: [T[0], T[1], 0, -st * N[0], -st * N[1], -ct, ct * N[0], ct * N[1], -st], t: [c - T[0] * kx - T[1] * ky, ct * P.zref - st * h + yo - P.zref, st * P.zref + ct * h + FLOAT] }
  }
  const mul = (a, b) => { const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return o }
  const zs = P.turns.flatMap(t => { const q = t.q[2], o = [];
  for (let i = 0; i < q.length; i += 37) if (t.q[0][i] !== -32768) o.push(q[i] * P.scale[2]);
  return o }).sort((a, b) => a - b), ZLO = zs[Math.floor(zs.length * .01)], ZHI = zs[Math.floor(zs.length * .99)], TALL = P.height * NODE

  const frame = () => {
    dirty = false
    if (cam.auto) follow()
    const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, phone ? 2 : 2)), h = Math.round(canvas.clientHeight * Math.min(devicePixelRatio || 1, phone ? 2 : 2))
    if (w !== W || h !== H) { canvas.width = W = w;
    canvas.height = H = h }
    const b = place(c), open = lim((c - P.c0) / 14, 0, 1), end = lim((P.c1 - c) / 6, 0, 1), a = cam.az * Math.PI / 180, l = cam.el * Math.PI / 180, mid = b.yo - (ZLO + ZHI) / 2
    cam.x = b.t[0] * (1 - open) + (c - 1.5) * open + cam.fx;
    cam.y = mid * (1 - open) - TALL / 2 * open + cam.fy;
    cam.z = b.r * .9 * (1 - open * .6) * end
    const g = W / H, fov = 30 * Math.PI / 180, wide = g < 1 ? cam.d / Math.max(g, .5) * .92 : cam.d, dir = [Math.cos(l) * Math.cos(a), Math.cos(l) * Math.sin(a), Math.sin(l)];
    eye = [cam.x + wide * dir[0], cam.y + wide * dir[1], cam.z + wide * dir[2]]
    const s = [-Math.sin(a), Math.cos(a), 0], u = [dir[1] * s[2] - dir[2] * s[1], dir[2] * s[0] - dir[0] * s[2], dir[0] * s[1] - dir[1] * s[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
    const view = new Float32Array([s[0], u[0], dir[0], 0, s[1], u[1], dir[1], 0, s[2], u[2], dir[2], 0, -dot(s, eye), -dot(u, eye), -dot(dir, eye), 1]), n = Math.max(.2, wide * .04), f = wide * 40 + 400, q = 1 / Math.tan(fov / 2)
    VP = mul(new Float32Array([q / g, 0, 0, 0, 0, q, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]), view)
    gl.viewport(0, 0, W, H);
    gl.clearColor(.066, .066, .069, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST)
    const rollc = [b.t[0], b.r, end, 0], span = [b.yo - ZHI, b.yo - ZLO]
    gl.useProgram(TABLE.p);
    gl.uniformMatrix4fv(TABLE.u.uVP, false, VP);
    gl.uniform3f(TABLE.u.uAt, cam.x, cam.y, 0);
    gl.uniform3fv(TABLE.u.uEye, eye);
    gl.uniform4fv(TABLE.u.uRoll, rollc);
    gl.uniform2fv(TABLE.u.uSpan, span);
    gl.bindVertexArray(quad);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true)
    gl.useProgram(SHEET.p);
    const U = SHEET.u;
    gl.uniformMatrix4fv(U.uVP, false, VP);
    gl.uniform3fv(U.uScale, P.scale);
    gl.uniformMatrix3fv(U.uR, true, b.m);
    gl.uniform3fv(U.uT, b.t);
    gl.uniform1f(U.uC, c);
    gl.uniform1f(U.uWb, 2.2 * lim(b.r / 1.5, .25, 1));
    gl.uniform1f(U.uUnit, NODE);
    gl.uniform3fv(U.uEye, eye);
     gl.uniform1f(U.uInkA, ink);
     gl.uniform4fv(U.uRoll, rollc);
    gl.uniform2fv(U.uSpan, span);
    gl.uniform1i(U.uScan, 0);
    gl.uniform1i(U.uInk, 1)
    gl.bindVertexArray(vao)
    P.chunks.forEach(k => {
      const x0 = k.x * NODE, x1 = (k.x + k.w) * NODE;
      if (x1 < c - 3 && (x1 < cam.x - wide * 14 || x0 > cam.x + wide * 14)) return
      const t = k.sharp || k.small || [none, blank];
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, t[1]);
      gl.activeTexture(gl.TEXTURE0);
       gl.bindTexture(gl.TEXTURE_2D, t[0]);
      gl.uniform3f(U.uTex, k.x, 1 / k.w, 1 / P.height);
      gl.drawElements(gl.TRIANGLES, k.count, gl.UNSIGNED_INT, k.first * 4)
    })
    const t = P.turns.find(t => (t.x + t.w) * NODE > c) || P.turns[P.turns.length - 1]
    $('say').textContent = c >= P.c1 - .05 ? `open, ${(P.c1 / 100).toFixed(2)} m` : `${(Math.max(0, c - P.c0) / 100).toFixed(2)} m open, turn ${t.t}`
    marks()
  }
  const draw = () => { if (!dirty) { dirty = true;
  requestAnimationFrame(frame) } }

  // a mark every half metre along the strip
  const M = Array.from({ length: Math.floor(P.c1 / 50) }, (_, i) => { const e = document.createElement('i');
  e.textContent = `${((i + 1) / 2).toFixed(1)} m`;
  $('marks').append(e);
  return { e, x: (i + 1) * 50 } })
  const project = p => { const w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15];
  return w <= 0 ? null : [(VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12]) / w, (VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13]) / w] }
  const marks = () => { for (const m of M) { const q = m.x < c - 1 ? project([m.x, -TALL - .8, 0]) : null, on = q && Math.abs(q[0]) < .98 && Math.abs(q[1]) < .9;
  m.e.style.display = on ? '' : 'none';
  if (on) m.e.style.transform = `translate(${(q[0] + 1) / 2 * canvas.clientWidth}px, ${(1 - q[1]) / 2 * canvas.clientHeight}px)` } }

  // what lies under a point of the window on the open part of the strip
  const under = (px, py) => {
    const x = px / canvas.clientWidth * 2 - 1, y = 1 - py / canvas.clientHeight * 2, a = [VP[0] - x * VP[3], VP[4] - x * VP[7], x * VP[15] - VP[12]], b = [VP[1] - y * VP[3], VP[5] - y * VP[7], y * VP[15] - VP[13]], d = a[0] * b[1] - a[1] * b[0], X = (a[2] * b[1] - a[1] * b[2]) / d, Y = (a[0] * b[2] - a[2] * b[0]) / d
    if (X > c - 2.5) return null
    const col = X / NODE - .5, r = -Y / NODE - .5, t = P.turns.find(t => col >= t.x && col <= t.x + t.w - 1 && r >= t.y && r <= t.y + t.h - 1);
    if (!t) return null
    const i = Math.min(Math.round((r - t.y) / P.rows), t.nr - 1) * t.nc + Math.min(Math.round((col - t.x) / t.kc), t.nc - 1);
    if (t.q[0][i] === -32768) return null
    const g = k => { const c0 = (col - t.x) / t.kc, r0 = (r - t.y) / P.rows, j = Math.min(Math.floor(c0), t.nc - 2), s = Math.min(Math.floor(r0), t.nr - 2), f = lim(c0 - j, 0, 1), h = lim(r0 - s, 0, 1), v = (a, b) => t.q[k][a * t.nc + b];
    const z = [v(s, j), v(s, j + 1), v(s + 1, j), v(s + 1, j + 1)];
    return (z.some(e => e === -32768) ? t.q[k][i] : (z[0] * (1 - f) + z[1] * f) * (1 - h) + (z[2] * (1 - f) + z[3] * f) * h) * P.scale[k] / P.cm }
    const z = g(2), A = P.axis;
    let k = A.findIndex(p => p[0] > z);
    k = lim(k < 0 ? A.length - 1 : k, 1, A.length - 1);
    const f = lim((z - A[k - 1][0]) / (A[k][0] - A[k - 1][0]), 0, 1)
    return { turn: t.t, at: [r - t.y, col - t.x], size: [t.h, t.w], z: Math.round(P.flip ? P.flip[0] - z : z), y: Math.round(P.flip ? P.flip[1] - g(1) - A[k - 1][1] * (1 - f) - A[k][1] * f : g(1) + A[k - 1][1] * (1 - f) + A[k][1] * f), x: Math.round(g(0) + A[k - 1][2] * (1 - f) + A[k][2] * f) }
  }
  // this page keeps every 16th row and about every 12th column of a turn, a place between them is only right to a tenth of a millimetre, and the next sheet is as near as that.
  // The finer files of the strip page have every node, they are fetched for the turn that is clicked
  const base = P.page || '../', finer = {};
  let scan = null, clicks = 0
  const every = t => finer[t] ||= (async () => {
    const r = await get(`${base}fine/t${String(t).padStart(3, '0')}.bin.gz`, 3);
    if (!r.ok) return null
    let b = await r.arrayBuffer()
    const h = new Uint8Array(b, 0, 2)
    if (h[0] === 0x1f && h[1] === 0x8b) { if (typeof DecompressionStream === 'undefined') return null
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() }
    const [m, n] = new Uint16Array(b, 0, 2), u = new Uint8Array(b, 4), s = m * n, c = new Int16Array(3 * s)
    for (let q = 0; q < 3; q++) for (let k = 0; k < s; k++) { const e = u[2 * q * s + k] | u[(2 * q + 1) * s + k] << 8, left = k % n > 0, up = k >= n, i = 3 * k + q;
    c[i] = (e >> 1 ^ -(e & 1)) + (left ? c[i - 3] : 0) + (up ? c[i - 3 * n] : 0) - (left && up ? c[i - 3 * n - 3] : 0) }
    return { c, m, n, mark: u.subarray(6 * s) }
  })().catch(() => { delete finer[t];
  return null })
  const exactly = async m => { const g = await every(m.turn);
  scan ||= await fetch(`${base}turns.json`).then(r => r.json()).catch(() => null)
  if (!g || !scan || g.m !== m.size[0] || g.n !== m.size[1]) return null
  const i = Math.max(0, Math.min(Math.floor(m.at[0]), g.m - 2)), j = Math.max(0, Math.min(Math.floor(m.at[1]), g.n - 2)), f = Math.max(0, Math.min(1, m.at[0] - i)), h = Math.max(0, Math.min(1, m.at[1] - j)), four = [[i, j, (1 - f) * (1 - h)], [i, j + 1, (1 - f) * h], [i + 1, j, f * (1 - h)], [i + 1, j + 1, f * h]].filter(q => g.mark[q[0] * g.n + q[1]]);
  if (!four.length) { let best = [];                  // a hole: the nearest node of the turn that has papyrus
  for (let a = Math.max(0, i - 20); a < Math.min(g.m, i + 21); a++) for (let b = Math.max(0, j - 20); b < Math.min(g.n, j + 21); b++) { const d = Math.hypot(a - m.at[0], b - m.at[1]);
  if (g.mark[a * g.n + b] && !(best[2] <= d)) best = [a, b, d] }
  if (!best.length) return null
  const k = 3 * (best[0] * g.n + best[1]);
  return Object.assign([0, 1, 2].map(q => Math.round(g.c[k + q] * (scan.mul || 1) + (scan.off || 0))), { hole: true }) }
  const all = four.length === 4 ? four : [[...four.sort((a, b) => b[2] - a[2])[0].slice(0, 2), 1]], p = [0, 1, 2].map(q => all.reduce((s, [a, b, w]) => s + w * g.c[3 * (a * g.n + b) + q], 0));
  return p.map(v => Math.round(v * (scan.mul || 1) + (scan.off || 0))) }
  const card = (e, m) => { const k = $('card');
  if (!m) { k.hidden = true;
  return } k.hidden = false;
  k.querySelector('b').textContent = `Turn ${m.turn}`;
  const mine = ++clicks, link = () => `${P.page || '../'}#z=${m.z}&y=${m.y}&x=${m.x}&zoom=60&ink=85&turn=${m.turn}`;
  k.querySelector('span').textContent = `about z ${m.z}  y ${m.y}  x ${m.x}`;
  exactly(m).then(q => { if (!q || mine !== clicks) return
  [m.z, m.y, m.x] = q;
  k.querySelector('span').textContent = `${q.hole ? 'A hole. Its nearest edge: ' : ''}z ${m.z}  y ${m.y}  x ${m.x}`;
  k.querySelector('a').href = link() });
  k.querySelector('a').href = `${link()}&about=1`;
  k.style.left = lim(e.clientX + 12, 8, innerWidth - 236) + 'px';
  k.style.top = lim(e.clientY - 24, 60, innerHeight - 190) + 'px' }

  const set = v => { c = lim(v, P.c0 + .3, P.c1);
  $('len').value = (c - P.c0) / (P.c1 - P.c0) * 1000;
  draw() }
  const stop = () => { playing = false;
  $('play').textContent = 'Play';
  $('play').setAttribute('aria-pressed', 'false') }
  const touched = () => { stop();
  $('hint').hidden = true;
  $('card').hidden = true }
  $('len').addEventListener('input', () => { touched();
  if (!cam.auto && cam.el < 80) cam.fx = 0;
  c = lim(P.c0 + $('len').value / 1000 * (P.c1 - P.c0), P.c0 + .3, P.c1);
  draw();
  sharpen() })
  $('ink').addEventListener('input', () => { ink = $('ink').value / 100;
draw() })
  const run = () => {
    let last = 0;
    const step = now => {
      if (!playing) return
      const dt = last ? Math.min(.05, (now - last) / 1000) : 0;
      last = now;
      const open = c - P.c0, left = P.c1 - c
      set(c + dt * Math.min(.8 + open * .55, 24, 1.2 + left * .6));
      sharpen()
      if (c >= P.c1 - .02) stop();
      else requestAnimationFrame(step)
    };
    requestAnimationFrame(step)
  }
  $('play').addEventListener('click', () => { if (playing) { stop();
  return } $('hint').hidden = true;
  $('card').hidden = true;
  if (cam.el < 80) cam.fx = cam.fy = 0;
  if (c >= P.c1 - .1) c = P.c0 + .3;
  playing = true;
  $('play').textContent = 'Pause';
  $('play').setAttribute('aria-pressed', 'true');
  run() })
  const glide = (to, ms = 700, then) => { const from = {}, t0 = performance.now();
  for (const k in to) from[k] = cam[k];
  const step = now => { const f = lim((now - t0) / ms, 0, 1), s = f * f * (3 - 2 * f);
  for (const k in to) cam[k] = from[k] + (to[k] - from[k]) * s;
  draw();
  if (f < 1) requestAnimationFrame(step);
  else { then && then();
  sharpen() } };
  requestAnimationFrame(step) }
  $('above').addEventListener('click', () => { $('hint').hidden = true;
  const up = cam.el < 80;
  $('above').textContent = up ? 'From the side' : 'From above';
  if (up) { cam.auto = false;
  glide({ az: -90, el: 89, d: 42, fx: c > P.c0 + 30 ? -16 : 0, fy: 0 }) } else { const now = { ...cam };
  follow();
  const to = { az: cam.az, el: cam.el, d: cam.d, fx: cam.fx, fy: 0 };
  Object.assign(cam, now);
  glide(to, 700, () => { cam.auto = true }) } })

  // drag turns the view, a drag with two fingers, the right button or shift moves it, wheel and pinch come closer
  const touch = new Map();
  let moved = 0
  const shift = (dx, dy) => { const a = cam.az * Math.PI / 180, k = cam.d / canvas.clientHeight * .56, up = dy * k / Math.max(Math.sin(cam.el * Math.PI / 180), .35);
  cam.fx += dx * k * Math.sin(a) - up * Math.cos(a);
  cam.fy += -dx * k * Math.cos(a) - up * Math.sin(a);
  cam.fx = lim(cam.fx, P.c0 - c - 5, 12);
  cam.fy = lim(cam.fy, -14, 14) }
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId);
  touch.set(e.pointerId, [e.clientX, e.clientY]);
  moved = 0;
  $('hint').hidden = true })
  canvas.addEventListener('pointermove', e => {
    const p = touch.get(e.pointerId);
    if (!p) return
    cam.auto = false;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    moved += Math.abs(dx) + Math.abs(dy)
    if (touch.size === 1) { if (e.shiftKey || e.buttons === 2 || cam.el > 80) shift(dx, dy);
    else { cam.az -= dx * .28;
    cam.el = lim(cam.el + dy * .22, 6, 89) } } else {
      const o = [...touch.entries()].find(q => q[0] !== e.pointerId)[1], was = Math.hypot(p[0] - o[0], p[1] - o[1]), is = Math.hypot(e.clientX - o[0], e.clientY - o[1]);
      cam.d = lim(cam.d * was / Math.max(is, 1), 4, 220);
      shift(dx / 2, dy / 2)
    }
    touch.set(e.pointerId, [e.clientX, e.clientY]);
    if (moved > 6) $('card').hidden = true;
    draw()
  })
  const up = e => { if (touch.delete(e.pointerId) && moved < 5 && e.type === 'pointerup') card(e, under(e.clientX, e.clientY - canvas.getBoundingClientRect().top));
  sharpen() }
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('contextmenu', e => e.preventDefault())
  canvas.addEventListener('wheel', e => { e.preventDefault();
  $('hint').hidden = true;
  cam.auto = false;
  cam.d = lim(cam.d * Math.exp(lim(e.deltaY, -120, 120) * .0016), 4, 220);
  draw() }, { passive: false })
  addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' && e.key !== ' ') return;
  const s = { ArrowRight: 3, ArrowLeft: -3 }[e.key];
  if (s) { touched();
  set(c + s);
  sharpen() } else if (e.key === ' ') { e.preventDefault();
  $('play').click() } })
  addEventListener('resize', draw);
  $('about-open').addEventListener('click', () => { $('about').hidden = false });
  $('about-close').addEventListener('click', () => { $('about').hidden = true });
  $('about').addEventListener('click', e => { if (e.target === $('about')) $('about').hidden = true })
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault();
  location.reload() })

  // the outer turns first, they are what the closed scroll shows
  const small = async i => { P.chunks[i].small = await Promise.all([picture(`s${two(i)}q`), picture(`i${two(i)}q`)]) }
  await Promise.all([0, 1, 2].filter(i => i < P.chunks.length).map(small))
  ;
  const others = async () => {
    for (let i = 3; i < P.chunks.length; i += 3) {
      await Promise.all([i, i + 1, i + 2].filter(j => j < P.chunks.length).map(j => small(j).catch(() => {})))
      draw()
    }
    sharpen()
  }
  others()
  const want = new URLSearchParams(location.hash.slice(1));
  if (want.get('m')) set(P.c0 + 100 * parseFloat(want.get('m')))
  document.body.classList.add('ready');
  frame()
  if (!want.get('m') && !matchMedia('(prefers-reduced-motion: reduce)').matches) { const t0 = performance.now(), first = now => { if (playing || $('hint').hidden) return;
  const f = lim((now - t0 - 500) / 7000, 0, 1), s = f * f * (3 - 2 * f);
  set(P.c0 + .3 + 44 * s);
  if (f < 1) requestAnimationFrame(first) };
  requestAnimationFrame(first) }
  window.unroll = { cam, set, draw, under }
})().catch(e => { document.getElementById('wait').textContent = 'The scroll could not be loaded: ' + e.message })

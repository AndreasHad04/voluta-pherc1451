/* the strip, its layers, and the way back from a place on it to the scan */
(async function () {
  const REPO = 'https://github.com/AndreasHad04/voluta-pherc1451'
  const $ = id => document.getElementById(id)
  const got = async (url, tries = 4) => {              // a file that did not come is asked for again
    for (let i = 1; ; i++) {
      try {
        const r = await fetch(url)
        if (r.ok || r.status === 404) return r
        throw new Error(`${r.status} ${url}`)
      } catch (e) {
        if (i === tries) throw e
        await new Promise(ok => setTimeout(ok, 300 * 3 ** (i - 1)))
      }
    }
  }
  const load = f => got(f).then(r => r.ok ? r.json() : null).catch(() => null)
  const [P, X, M] = await Promise.all(['turns.json', 'second.json', 'marks.json'].map(load))
  const mul = P.mul, off = P.off                       // the strip lies on a coarser level of the scan, people get full resolution coordinates
  const full = p => p.map(v => Math.round(v * mul + off))
  const box = v => ({ step: P.step, ...v, W: v.w * 16 / P.shrink, H: v.h * 16 / P.shrink })
  const turns = Object.entries(P.turns).map(([t, v]) => box({ ...v, t: +t, name: 't' + t.padStart(3, '0') })).sort((a, b) => b.t - a.t)
  const shown = [...turns].sort((a, b) => Math.abs(a.t % 2) - Math.abs(b.t % 2))      // where torn edges overlap the strip shows the even turn
  const byNumber = Object.fromEntries(turns.map(v => [v.t, v]))
  const LOW = turns[turns.length - 1].t, HIGH = turns[0].t
  const extra = X ? X.sheets.map(box) : []

  const top = Math.ceil(Math.log2(Math.max(P.width, P.height)))
  const pyramid = (name, ext, tiles) => {
    const s = { width: P.width, height: P.height, tileSize: P.tile, tileOverlap: 0, minLevel: 0, maxLevel: top, getTileUrl: (l, x, y) => `${name}_files/${l}/${x}_${y}.${ext}` }
    if (!tiles) return s
    const there = Object.fromEntries(Object.entries(tiles).map(([l, n]) => [l, new Set(n)]))
    return { ...s, getTileUrl: s.getTileUrl, tileExists: (l, x, y) => !!there[l] && there[l].has(`${x}_${y}`), hasTransparency: () => true }
  }
  const viewer = OpenSeadragon({
    id: 'view', drawer: 'canvas', showNavigationControl: false, showNavigator: true, navigatorId: 'strip',
    maxZoomPixelRatio: 4, minZoomImageRatio: 0.9, visibilityRatio: 0.3, animationTime: 0.6, imageLoaderLimit: 12, maxImageCacheCount: 900,
    gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: true }, gestureSettingsTouch: { clickToZoom: false, dblClickToZoom: true }
  })
  const add = o => new Promise((ok, no) => viewer.addTiledImage({ ...o, success: e => ok(e.item), error: no }))
  const scan = await add({ tileSource: pyramid('scan', 'jpg') })
  const ink = await add({ tileSource: pyramid('ink', 'jpg'), compositeOperation: 'multiply', opacity: 0.85 })

  const toView = (x, y) => scan.imageToViewportCoordinates(x, y)
  const toImage = p => scan.viewportToImageCoordinates(p)

  const label = (v, text, kind) => {
    const e = document.createElement('div')
    e.className = kind
    e.textContent = text
    v.label = e
    viewer.addOverlay({ element: e, location: toView(v.x + 6, v.y), placement: OpenSeadragon.Placement.BOTTOM_LEFT, checkResize: false })
  }
  for (const v of turns) label(v, v.t, 'turn')
  const steps = [[0.1, '1 mm'], [0.2, '2 mm'], [0.5, '5 mm'], [1, '1 cm'], [2, '2 cm'], [5, '5 cm'], [10, '10 cm'], [20, '20 cm'], [50, '50 cm'], [100, '1 m']]
  const labels = () => {
    const k = scan.viewportToImageZoom(viewer.viewport.getZoom(true))    // screen pixels a picture pixel
    for (const v of turns) v.label.style.visibility = v.W * k > 30 || (v.t % 10 === 0 && v.W * k > 2.6) ? 'visible' : 'hidden'
    for (const v of extra) if (v.label) v.label.style.visibility = $('second').checked && v.W * k > 40 ? 'visible' : 'hidden'
    const cm = k * 1e4 / P.um, [n, name] = steps.filter(s => s[0] * cm <= 170).pop() || steps[0]
    $('ruler').firstElementChild.style.width = n * cm + 'px'
    $('ruler').lastElementChild.textContent = name
  }
  viewer.addHandler('update-viewport', labels)

  const nodes = {}
  const keep = (box, key, make) => box[key] ||= make().catch(e => {      // and never remembered as missing
    delete box[key]
    throw e
  })
  const coords = v => keep(nodes, v.part ? `${v.name}_${v.part}` : v.name, () => got(`coords/${v.part ? `${v.name}_${v.part}` : v.name}.bin`).then(r => r.arrayBuffer()).then(b => new Int16Array(b)))
  const cols = v => Math.ceil(v.w * 16 / v.step)
  const rows = v => Math.ceil(v.h * 16 / v.step)

  const grid = async v => ({ c: await coords(v), n: cols(v), m: rows(v), step: v.step })
  const further = (a, b) => a && b && a.map((q, k) => 2 * q - b[k])          // one step on in the same direction
  const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  // The sheet between four nodes in a row, t runs from the second to the third. A page keeps every fourth node of a turn, there it is bent like the nodes around it,
  // and past an edge it can go on a little, because the mesh has up to three more nodes there. With every node at hand it is straight, as in locate.py
  function between(four, t, kept, past) {
    let [a, b, c, d] = four
    if (!kept) return b && c && b.map((q, k) => q + t * (c[k] - q))
    if (!t) return b
    if (past && !b && t > 0.2) b = further(c, d)
    if (past && !c && t < 0.8) c = further(four[1], a)
    if (!b || !c) return null
    if (!a || apart(a, b) > 1.6 * P.step) a = further(b, c)
    if (!d || apart(c, d) > 1.6 * P.step) d = further(c, b)
    const w = [t * (2 * t - t * t - 1) / 2, (2 + t * t * (3 * t - 5)) / 2, t * (1 + t * (4 - 3 * t)) / 2, t * t * (t - 1) / 2]
    return b.map((q, k) => w[0] * a[k] + w[1] * q + w[2] * c[k] + w[3] * d[k])
  }
  function sheet(g, i, j, past) {                      // scan coordinate at row i and node j of a grid, whole or in between, null off the papyrus
    const i0 = Math.floor(i), j0 = Math.floor(j), around = [-1, 0, 1, 2], kept = g.step > 16
    const node = (a, b) => {
      const k = 3 * (a * g.n + b)
      return a >= 0 && b >= 0 && a < g.m && b < g.n && g.c[k] >= 0 ? [g.c[k], g.c[k + 1], g.c[k + 2]] : null
    }
    return between(around.map(a => between(around.map(b => node(i0 + a, j0 + b)), j - j0, kept, past)), i - i0, kept, past)
  }
  const place = (v, g, x, y) => sheet(g, (y - v.y) * P.shrink / g.step, (x - v.x) * P.shrink / g.step, true)      // scan coordinate at a picture pixel

  const over = (v, x, y) => x >= v.x && x <= v.x + v.W && y >= v.y && y <= v.y + v.H
  async function find(x, y) {                          // with the second layers switched on they lie on top
    for (const v of [...($('second').checked ? extra : []), ...shown]) {
      if (!over(v, x, y)) continue
      const p = place(v, await grid(v), x, y)
      if (p) return { v, p, x, y }
    }
    return null
  }

  const title = v => v.name.length > 4 ? `Turn ${v.t}, second layer ${v.name.slice(4)}` : `Turn ${v.t}`
  let hover = 0
  new OpenSeadragon.MouseTracker({
    element: viewer.container,
    moveHandler: async e => {
      const q = toImage(viewer.viewport.pointFromPixel(e.position)), me = ++hover
      const f = await find(q.x, q.y)
      if (me !== hover) return
      const p = f && full(f.p)
      $('where').textContent = f ? `${title(f.v).toLowerCase()}   z ${p[0]}  y ${p[1]}  x ${p[2]}` : ''
    }
  }).setTracking(true)

  let pin = null
  const link = f => {
    const u = new URL(location.href), p = full(f.p)
    u.hash = `z=${p[0]}&y=${p[1]}&x=${p[2]}&zoom=${viewer.viewport.getZoom().toPrecision(4)}&turn=${f.v.name.replace(/^t0*/, '')}`
    u.hash += `&ink=${$('ink').value}`
    return u.href
  }
  function show(f) {
    if (pin) viewer.removeOverlay(pin)
    pin = document.createElement('div')
    pin.className = 'pin'
    viewer.addOverlay({ element: pin, location: toView(f.x, f.y), checkResize: false })
    const mesh = `${P.scroll}_${f.v.name}`, dir = f.v.name.length > 4 ? 'second_layers' : 'turns'
    const at = full(f.p).join(', '), [r0, c0] = f.v.at || [0, 0], [r, c] = f.node || [r0 + Math.round((f.y - f.v.y) * P.shrink / 16), c0 + Math.round((f.x - f.v.x) * P.shrink / 16)]
    const more = f.v.name.length > 4 ? [] : [...new Set(extra.filter(v => v.t === f.v.t && over(v, f.x, f.y)).map(v => v.name))]
    $('card').innerHTML = `<b>${f.head || title(f.v)}</b>${(f.lines || []).map(q => `<div>${q}</div>`).join('')}<div>${f.mm > ON ? 'nearest place' : 'scan'} (z, y, x) <code>${at}</code></div><div>mesh <a target="_blank" rel="noopener" href="${REPO}/tree/main/${dir}/${mesh}">${mesh}</a>, row ${r}, column ${c}</div>${more.length ? `<div>second layer beside it: ${more.join(', ')}</div>` : ''}`
    for (const [name, text] of [['Copy coordinate', at], ['Copy link', link(f)]]) {
      const b = document.createElement('button')
      b.textContent = name
      b.onclick = () => navigator.clipboard.writeText(text).then(() => note('Copied'))
      $('card').append(b)
    }
    $('card').hidden = false
    history.replaceState(null, '', link(f))
  }
  viewer.addHandler('canvas-click', async e => {
    if (!e.quick) return
    const q = toImage(viewer.viewport.pointFromPixel(e.position)), f = await find(q.x, q.y)
    if (f) show(f)
    else $('card').hidden = true
  })

  let timer
  const note = t => {
    $('note').textContent = t
    $('note').classList.add('on')
    clearTimeout(timer)
    timer = setTimeout(() => $('note').classList.remove('on'), Math.max(2600, 60 * t.length))
  }

  const toTurn = t => {
    const v = byNumber[t]
    if (!v) return note(`There are turns ${LOW} to ${HIGH}`)
    viewer.viewport.fitBounds(scan.imageToViewportRectangle(v.x - 40, v.y - 260, v.W + 80, v.H + 330))
  }
  const ON = 0.08, VOXEL = P.um / P.shrink / 1000      // mm. Nearer than ON a place is on the sheet, the next sheet is 0.1 to 0.2 mm away
  function closest(g, p) {                             // the closest node of a grid, then the closest place between the nodes around it
    const c = g.c, far = (z, y, x) => (z - p[0]) ** 2 + (y - p[1]) ** 2 + (x - p[2]) ** 2
    let d = Infinity, m = -1
    for (let k = 0; k < c.length; k += 3) {
      if (c[k] < 0) continue
      const e = far(c[k], c[k + 1], c[k + 2])
      if (e < d) [d, m] = [e, k]
    }
    if (m < 0) return null
    const look = past => {
      let b = { d, i: Math.floor(m / 3 / g.n), j: m / 3 % g.n, p: [c[m], c[m + 1], c[m + 2]] }
      for (const s of [8, 64]) {                       // eighths of a step, then 64ths
        const { i, j } = b
        for (let u = -8; u <= 8; u++) {
          for (let w = -8; w <= 8; w++) {
            const q = sheet(g, i + u / s, j + w / s, past), e = q ? far(...q) : Infinity
            if (e < b.d) b = { d: e, i: i + u / s, j: j + w / s, p: q }
          }
        }
      }
      return { ...b, mm: Math.sqrt(b.d) * VOXEL }
    }
    const b = look(false), e = g.step > 16 && b.mm > ON ? look(true) : b
    return e.mm <= ON ? e : b                          // past an edge the sheet is a guess, it counts only when the place lies right on it
  }
  const onStrip = (v, g, b) => ({ x: v.x + b.j * g.step / P.shrink, y: v.y + b.i * g.step / P.shrink })
  function outside(g, p, q) {                          // is p further out than q, seen from the middle of this turn at that height
    let n = 0, y = 0, x = 0
    for (let k = 0; k < g.c.length; k += 3) {
      if (g.c[k] < 0 || Math.abs(g.c[k] - p[0]) > 60) continue
      n++
      y += g.c[k + 1]
      x += g.c[k + 2]
    }
    return Math.hypot(p[1] - y / n, p[2] - x / n) > Math.hypot(q[1] - y / n, q[2] - x / n)
  }
  const high = (v, p) => p[0] > v.z[0] - 300 && p[0] < v.z[1] + 300
  // The turns round about a place by their distance, on the kept nodes. Two turns lie about 0.08 mm apart or more for every turn between them,
  // so a turn that is far away also tells which others can't be near, and those are not loaded
  async function nearest(p, list) {
    const near = []
    let left = list.filter(v => high(v, p)), next = left[left.length >> 1]
    while (next) {
      const v = next, g = await grid(v), b = closest(g, p)
      if (b) near.push({ v, ...b, ...onStrip(v, g, b), out: outside(g, p, b.p) })
      near.sort((a, b) => a.mm - b.mm)
      left = left.filter(q => q !== v && near.every(a => 0.08 * (Math.abs(q.t - a.v.t) - 1) < a.mm + near[0].mm + 0.3))
      const guess = near.length ? near[0].v.t + (near[0].out ? 5 : -5) * near[0].mm : v.t      // about five turns to a millimetre
      next = left.sort((a, b) => Math.abs(a.t - guess) - Math.abs(b.t - guess))[0]
    }
    return near
  }

  // The finer files, where a page has them: every node of each turn, and one list of flat round patches of 16 x 16 steps that says which turns can't be near
  const unzip = async f => {
    const r = typeof DecompressionStream === 'undefined' ? null : await got(f)
    if (!r || !r.ok) return null
    const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, 2)
    return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b      // some servers unpack it on the way
  }
  let patches = null, wholes = {}
  const whole = v => keep(wholes, v.t, () => unzip(`fine/${v.name}.bin.gz`).then(b => {
    if (!b) return null
    const [m, n] = new Uint16Array(b, 0, 2), u = new Uint8Array(b, 4), s = m * n, c = new Int16Array(3 * s)
    for (let q = 0; q < 3; q++) {                      // z, y and x as second differences, the low bytes, then the high ones
      for (let k = 0; k < s; k++) {
        const e = u[2 * q * s + k] | u[(2 * q + 1) * s + k] << 8, left = k % n > 0, up = k >= n, i = 3 * k + q
        c[i] = (e >> 1 ^ -(e & 1)) + (left ? c[i - 3] : 0) + (up ? c[i - 3 * n] : 0) - (left && up ? c[i - 3 * n - 3] : 0)
      }
    }
    for (let k = 0; k < s; k++) if (!u[6 * s + k]) c[3 * k] = -1
    return { c, n, m, step: 16, mark: u.slice(6 * s) }      // the mark of every node, 0 where there is none, 4 where the count is in doubt
  }))
  async function exact(p) {                            // the same as nearest, on every node. Null on a page without the finer files
    const b = await (patches ||= unzip('fine/patches.bin.gz').then(q => q && new Int16Array(q)).catch(e => {
      patches = null
      throw e
    }))
    if (!b) return null
    const least = new Map(), near = []
    for (let k = 0; k < b.length; k += 9) {            // turn, middle, normal times 32000, half thickness, half width
      const z = p[0] - b[k + 1], y = p[1] - b[k + 2], x = p[2] - b[k + 3], up = Math.abs(z * b[k + 4] + y * b[k + 5] + x * b[k + 6]) / 32000
      const far = Math.hypot(Math.max(0, up - b[k + 7]), Math.max(0, Math.sqrt(Math.max(0, z * z + y * y + x * x - up * up)) - b[k + 8]))
      if (!(least.get(b[k]) <= far)) least.set(b[k], far)
    }
    if (Object.keys(wholes).length > 20) wholes = {}   // a big turn takes 8 MB of memory
    for (const [t, far] of [...least].sort((a, b) => a[1] - b[1])) {
      if (near.length && far * VOXEL > near[0].mm + ON) break
      const v = byNumber[t], g = v && await whole(v), q = g && closest(g, p)
      if (!q) return null
      near.push({ v, ...q, node: [Math.round(q.i), Math.round(q.j)], mark: g.mark[Math.round(q.i) * g.n + Math.round(q.j)], doubt: g.mark[Math.round(q.i) * g.n + Math.round(q.j)] === 4 })
      near.sort((a, b) => a.mm - b.mm)
    }
    Object.assign(near[0], onStrip(near[0].v, { step: 16 }, near[0]))      // the strip has the nodes of the mesh
    return near
  }
  async function pieces(p, f) {                        // the pieces of second layers a place lies on: at that height, on a turn round about, on the same side of the scroll as f
    const there = extra.filter(v => {
      const T = byNumber[v.t], side = T && (v.x + v.W / 2 - T.x) / T.W - (f.x - f.v.x) / f.v.W
      return T && p[0] > v.z[0] - 10 && p[0] < v.z[1] + 10 && Math.abs(v.t - f.v.t) <= 12 && Math.abs(side - Math.round(side)) * T.W < v.W / 2 + T.W / 4
    })
    const near = await Promise.all(there.map(async v => {
      const g = await grid(v), b = closest(g, p)
      return b && { v, ...b, ...onStrip(v, g, b) }
    }))
    return near.filter(b => b && b.mm <= ON)
  }
  async function doubtful(f) {                         // is the node orange in the picture of the doubtful places, one pixel to a node. The finer files have the mark itself
    if (f.doubt !== undefined) return f.doubt
    if (!M || f.v.name.length > 4) return false
    const x = Math.round(f.x * M.scale), y = Math.round(f.y * M.scale), r = await got(`marks/${Math.floor(x / M.part)}.png`)
    if (!r.ok) return false
    const g = document.createElement('canvas').getContext('2d')
    g.drawImage(await createImageBitmap(await r.blob(), x % M.part, y, 1, 1), 0, 0)
    const [red, green, , there] = g.getImageData(0, 0, 1, 1).data
    return there > 0 && red > 240 && green > 80 && green < 140
  }
  const other = v => v.name.length > 4 ? `second layer ${v.name.replace(/^t0*/, '')}` : `turn ${v.t}`
  function words(f, g, sure, doubt) {                  // the answer as one line, and the same for the card
    const far = q => `${sure ? '' : 'about '}${q.toFixed(2)} mm`, lines = [], wide = `${f.mm.toFixed(f.mm < 1 ? 2 : 1)} mm`
    if (f.mm >= 0.6) return { note: `The nearest sheet, ${other(f.v)}, is ${wide} away`, head: `The nearest sheet is ${other(f.v)}`, lines: [`It is ${wide} away.`] }
    const on = f.mm <= ON, head = on ? title(f.v) : 'On none of my turns', away = `The nearest is ${other(f.v)}, ${far(f.mm)} away`
    const next = !g || g.mm - f.mm >= ON ? '' : other(g.v) + (g.mm - f.mm < 0.005 ? ' is just as near' : ` is only ${far(g.mm - f.mm)} further`)
    if (!on) lines.push(`${away}.`)
    if (next) lines.push(`${next[0].toUpperCase()}${next.slice(1)}.`)
    if (doubt) lines.push('The number is in doubt here.')
    if (!sure) lines.push('locate.py in the repository is exact.')
    return { note: (on ? head + (next && `, ${next}`) : `${head}. ${away}`) + (doubt ? ', the number is in doubt here' : '') + (!sure ? '. locate.py in the repository is exact' : ''), head, lines }
  }
  let asked = 0
  const lost = () => note("The files for that place didn't load. Try it again")
  async function toPoint(z, y, x, zoom, name, order, rough) {
    const me = ++asked, p = [z, y, x].map(v => (v - off) / mul), want = [...turns, ...extra].filter(v => v.name.replace(/^t0*/, '') === String(name))
    if (!turns.some(v => high(v, p))) return note('No sheet at that height')
    note('Looking for that place')
    let near = want.length ? await nearest(p, want) : [], sure = near.length > 0 && near[0].mm <= ON      // a link names its turn
    if (rough && !sure && near.length && near[0].mm < 1.5) return toPoint(...full(near[0].p), zoom, name)      // a rough place of that turn
    if (!sure) {
      near = await exact(p).catch(() => null)
      sure = !!near
      near = near || await nearest(p, turns)
      near = [...near, ...await pieces(p, near[0])].sort((a, b) => a.mm - b.mm)
    }
    const [f, g] = near, said = words(f, g, sure, await doubtful(f).catch(() => false))
    if (me !== asked) return
    if (f.mm <= ON && f.mark === 2) said.lines.push('The sheet has a hole here, the surface only bridges it.')
    if (f.mm <= ON && f.mark === 3) said.lines.push('The sheet is stretched here on the flat picture.')
    if (f.v.name.length > 4) await seconds(true)
    viewer.viewport.zoomTo(zoom || scan.imageToViewportZoom(1), null, true)
    viewer.viewport.panTo(toView(f.x, f.y), true)
    show({ ...f, ...said })
    note(order ? `Read as ${order}. ${said.note}` : said.note)
  }
  async function typed(n) {                            // the page asks for z y x, VC3D shows x y z. Inside a scroll both can lie near a sheet, so the other reading is always offered
    const back = [...n].reverse(), far = async q => {
      const p = q.map(v => (v - off) / mul)
      if (!turns.some(v => high(v, p))) return 99
      const near = await exact(p).catch(() => null) || await nearest(p, turns)
      return near.length ? near[0].mm : 99
    }
    note('Looking for that place')
    const mine = ++asked, turned = await far(n) > 1 && await far(back) < 0.3
    if (mine !== asked) return
    await toPoint(...(turned ? back : n), 0, 0, turned ? 'x y z' : '')
    if (mine + 1 !== asked || n[0] === n[2] || $('card').hidden || !turned && await far(back).catch(() => 99) > 1 || mine + 1 !== asked) return
    const line = document.createElement('div'), b = document.createElement('button'), [now, then, q] = turned ? ['x y z', 'z y x', n] : ['z y x', 'x y z', back]
    line.textContent = `Read as ${now}. ${turned ? 'In the order of this page' : 'In the order of VC3D'} it's another place.`
    b.textContent = `Read it as ${then}`
    b.onclick = () => toPoint(...q, 0, 0, then).catch(lost)
    line.className = 'order'
    $('card').querySelector('button').before(line)
    $('card').append(b)
  }
  function threeNumbers(s) {                           // 18550 8397 7716, or 18,550 8,397 7,716
    const w = s.replace(/[()[\]]/g, ' ').trim().split(/[\s;]+|,\s+/).map(q => q.replace(/,$/, '')).filter(Boolean)
    const thousands = w.length > 1 && w.every(q => /^\d{1,3}(,\d{3})+(\.\d+)?$|^\d+(\.\d+)?$/.test(q))
    return ((thousands ? w.join(' ').replace(/,/g, '') : s).match(/\d+(\.\d+)?/g) || []).map(Number)
  }
  $('tools').addEventListener('submit', e => {
    e.preventDefault()
    const n = threeNumbers($('goto').value)
    if (n.length === 1) toTurn(n[0])
    else if (n.length === 3) typed(n).catch(lost)
    else note('A turn number, or z y x')
  })

  const layers = () => {
    const paper = $('scan').checked
    ink.setOpacity(paper ? $('ink').value / 100 : 1)
    scan.setOpacity(paper ? 1 : 0)
    if (veil) veil.setOpacity($('second').checked && paper ? 0.65 : 0)
    if (upper) upper.setOpacity($('second').checked && paper ? 1 : 0)
    if (upperInk) upperInk.setOpacity($('second').checked ? paper ? $('ink').value / 100 : 1 : 0)
    document.body.classList.toggle('white', !paper)
  }
  $('ink').addEventListener('input', layers)
  $('scan').addEventListener('change', layers)
  let upperInk = null
  let upper = null, veil = null                         // the second layers and the dark sheet under them that dims the strip
  const darkness = () => {
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = Math.max(1, Math.round(1024 * P.height / P.width))
    const g = c.getContext('2d')
    g.fillStyle = '#0e0e0e'
    g.fillRect(0, 0, c.width, c.height)
    return c.toDataURL()
  }
  async function seconds(on) {
    $('second').checked = on
    if (on && !upper) {
      for (const v of extra) {                         // b, c, d of one turn often begin at one place, so their names stand side by side
        label(v, v.name.replace(/^t0*/, ''), 'turn over')
        v.label.style.marginLeft = 26 * (v.name.charCodeAt(4) - 98) + 'px'
      }
      veil = await new Promise(ok => viewer.addSimpleImage({ url: darkness(), x: 0, y: 0, width: 1, opacity: 0, success: e => ok(e.item), error: () => ok(null) }))
      upper = await add({ tileSource: pyramid('second', 'webp', X.tiles) })
      upperInk = await add({ tileSource: pyramid('second_ink', 'webp', X.tiles), compositeOperation: 'multiply', opacity: 0.85 })
    }
    layers()
    labels()
  }
  if (extra.length) {
    $('second').parentElement.hidden = false
    $('second').addEventListener('change', () => seconds($('second').checked))
  }
  let marks = null
  const doubt = async () => {
    if (!marks) {
      marks = []
      for (let i = 0; i < M.parts; i++) {
        const w = Math.min(M.part, M.width - i * M.part)
        marks.push(await new Promise(ok => viewer.addSimpleImage({ url: `marks/${i}.png`, x: i * M.part / M.scale / P.width, y: 0, width: w / M.scale / P.width, success: e => ok(e.item), error: () => ok(null) })))
      }
    }
    marks.forEach(b => b && b.setOpacity($('doubt').checked ? 1 : 0))
    $('key').hidden = !$('doubt').checked
  }
  if (M) {
    $('doubt').parentElement.hidden = false
    $('doubt').addEventListener('change', doubt)
  }

  const walk = by => {
    const c = toImage(viewer.viewport.getCenter()).x
    const near = turns.reduce((a, b) => Math.abs(b.x + b.W / 2 - c) < Math.abs(a.x + a.W / 2 - c) ? b : a)
    let t = near.t + by
    while (!byNumber[t] && t > LOW && t < HIGH) t += by
    toTurn(Math.max(LOW, Math.min(HIGH, t)))
  }
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return
    if (e.key === 'Escape') $('about').hidden = true
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    e.stopPropagation()
    walk(e.key === 'ArrowRight' ? -1 : 1)
  }, true)
  $('prev').onclick = () => walk(1)
  $('next').onclick = () => walk(-1)
  $('about-open').onclick = () => { $('about').hidden = false }
  $('about-close').onclick = () => { $('about').hidden = true }
  $('about').onclick = e => { if (e.target === $('about')) $('about').hidden = true }

  const h = new URLSearchParams(location.hash.slice(1))
  if (h.has('ink')) {
    $('ink').value = h.get('ink')
    layers()
  }
  if (h.has('z')) toPoint(+h.get('z'), +h.get('y'), +h.get('x'), +h.get('zoom') || 0, h.get('turn') || 0, '', h.has('about')).catch(lost)
  else if (h.has('turn')) toTurn(+h.get('turn'))
  else {                                               // open on the whole strip, then fly down to a page of it
    const v = viewer.viewport, s = [v.zoomSpring, v.centerSpringX, v.centerSpringY], w = P.open
    v.goHome(true)
    setTimeout(() => {
      s.forEach(q => { q.animationTime = 3.2 })
      const k = Math.min(w[2], w[3] * v.getAspectRatio())      // on a narrow screen less of the length, so that the height fills it
      v.fitBounds(scan.imageToViewportRectangle(w[0] + (w[2] - k) / 2, w[1], k, w[3]))
      setTimeout(() => s.forEach(q => { q.animationTime = 0.6 }), 3300)
    }, 1300)
  }
  labels()
  window.viewer = viewer
  window.strip = { find, show, seconds, doubt, turns, extra, scan }
})()

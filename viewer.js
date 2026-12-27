/* the strip, its layers, and the way back from a place on it to the scan */
(async function () {
  const REPO = 'https://github.com/AndreasHad04/voluta-pherc1451'
  const $ = id => document.getElementById(id)
  const load = f => fetch(f).then(r => r.ok ? r.json() : null).catch(() => null)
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
  const coords = v => nodes[v.part ? `${v.name}_${v.part}` : v.name] ||= fetch(`coords/${v.part ? `${v.name}_${v.part}` : v.name}.bin`).then(r => r.arrayBuffer()).then(b => new Int16Array(b))
  const cols = v => Math.ceil(v.w * 16 / v.step)
  const rows = v => Math.ceil(v.h * 16 / v.step)

  function place(v, c, x, y) {                         // scan coordinate at a picture pixel, null off the papyrus
    const px = v.step / P.shrink                       // picture pixels between two kept nodes
    const j = (x - v.x) / px, i = (y - v.y) / px, n = cols(v)
    const j0 = Math.floor(j), i0 = Math.floor(i)
    if (i0 < 0 || j0 < 0 || i0 + 1 >= rows(v) || j0 + 1 >= n) return null
    const out = [0, 0, 0]
    let sum = 0
    for (const [a, b, w] of [[i0, j0, (1 - i + i0) * (1 - j + j0)], [i0, j0 + 1, (1 - i + i0) * (j - j0)], [i0 + 1, j0, (i - i0) * (1 - j + j0)], [i0 + 1, j0 + 1, (i - i0) * (j - j0)]]) {
      const k = 3 * (a * n + b)
      if (c[k] < 0) continue
      sum += w
      for (let q = 0; q < 3; q++) out[q] += w * c[k + q]
    }
    return sum > 0.3 ? out.map(q => q / sum) : null
  }

  const over = (v, x, y) => x >= v.x && x <= v.x + v.W && y >= v.y && y <= v.y + v.H
  async function find(x, y) {                          // with the second layers switched on they lie on top
    for (const v of [...($('second').checked ? extra : []), ...shown]) {
      if (!over(v, x, y)) continue
      const p = place(v, await coords(v), x, y)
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
    const at = full(f.p).join(', '), [r0, c0] = f.v.at || [0, 0], r = r0 + Math.round((f.y - f.v.y) * P.shrink / 16), c = c0 + Math.round((f.x - f.v.x) * P.shrink / 16)
    const more = f.v.name.length > 4 ? [] : [...new Set(extra.filter(v => v.t === f.v.t && over(v, f.x, f.y)).map(v => v.name))]
    $('card').innerHTML = `<b>${title(f.v)}</b><div>scan (z, y, x) <code>${at}</code></div><div>mesh <a target="_blank" rel="noopener" href="${REPO}/tree/main/${dir}/${mesh}">${mesh}</a>, row ${r}, column ${c}</div>${more.length ? `<div>second layer beside it: ${more.join(', ')}</div>` : ''}`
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
    timer = setTimeout(() => $('note').classList.remove('on'), 2600)
  }

  const toTurn = t => {
    const v = byNumber[t]
    if (!v) return note(`There are turns ${LOW} to ${HIGH}`)
    viewer.viewport.fitBounds(scan.imageToViewportRectangle(v.x - 40, v.y - 260, v.W + 80, v.H + 330))
  }
  async function nearest(z, y, x, list) {              // on every turn near by the closest kept node, then the closest place between the nodes around it
    let near = []
    for (const v of list) {
      if (z < v.z[0] - 300 || z > v.z[1] + 300) continue
      const c = await coords(v), n = cols(v), px = v.step / P.shrink
      let d = Infinity, m = -1
      for (let k = 0; k < c.length; k += 3) {
        if (c[k] < 0) continue
        const e = (c[k] - z) ** 2 + (c[k + 1] - y) ** 2 + (c[k + 2] - x) ** 2
        if (e < d) [d, m] = [e, k]
      }
      if (m >= 0) near.push({ v, c, px, d, p: [c[m], c[m + 1], c[m + 2]], x: v.x + m / 3 % n * px, y: v.y + Math.floor(m / 3 / n) * px })
    }
    const reach = Math.sqrt(Math.min(...near.map(b => b.d))) + 1000 * P.shrink / P.um       // one millimetre more than the closest node
    near = near.filter(b => Math.sqrt(b.d) <= reach)
    for (const b of near) {
      for (const s of [8, 64]) {                       // eighths of a node, then 64ths
        const x0 = b.x, y0 = b.y
        for (let i = -8; i <= 8; i++) {
          for (let j = -8; j <= 8; j++) {
            const q = place(b.v, b.c, x0 + j * b.px / s, y0 + i * b.px / s)
            const d = q ? (q[0] - z) ** 2 + (q[1] - y) ** 2 + (q[2] - x) ** 2 : Infinity
            if (d < b.d) Object.assign(b, { d, p: q, x: x0 + j * b.px / s, y: y0 + i * b.px / s })
          }
        }
      }
    }
    return near.sort((a, b) => a.d - b.d)
  }
  async function toPoint(z, y, x, zoom, name) {
    note('Looking for that place')
    ;[z, y, x] = [z, y, x].map(v => (v - off) / mul)
    const want = [...turns, ...extra].filter(v => v.name.replace(/^t0*/, '') === String(name))
    if (want.length && want[0].name.length > 4) await seconds(true)
    const [f, g] = await nearest(z, y, x, want.length ? want : turns)
    if (!f) return note('No sheet at that height')
    viewer.viewport.zoomTo(zoom || scan.imageToViewportZoom(1), null, true)
    viewer.viewport.panTo(toView(f.x, f.y), true)
    show(f)
    const mm = Math.sqrt(f.d) * P.um / P.shrink / 1000
    const also = g && (Math.sqrt(g.d) - Math.sqrt(f.d)) * P.um / P.shrink < 30 ? `, turn ${g.v.t} is right beside it` : ''
    note(mm < 0.6 ? title(f.v) + also : `The nearest sheet, turn ${f.v.t}, is ${mm.toFixed(1)} mm away`)
  }
  $('tools').addEventListener('submit', e => {
    e.preventDefault()
    const n = ($('goto').value.match(/\d+(\.\d+)?/g) || []).map(Number)
    if (n.length === 1) toTurn(n[0])
    else if (n.length === 3) toPoint(...n)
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
  if (h.has('z')) toPoint(+h.get('z'), +h.get('y'), +h.get('x'), +h.get('zoom') || 0, h.get('turn') || 0)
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

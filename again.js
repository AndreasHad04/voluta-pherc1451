// Over a bad line a file may not come or break off. It is asked for again, later each time and by a new address, because
// Safari doesn't fetch the same one twice.
(() => {
  const to = (u, n) => n ? `${u}${u.includes('?') ? '&' : '?'}again=${n}` : u
  const plain = window.fetch.bind(window)
  window.fetch = async (u, o) => {
    if (typeof u !== 'string' || o) return plain(u, o)
    for (let n = 0; ; n++) {
      try {
        const r = await plain(to(u, n))
        if (!r.ok && (r.status < 500 || n === 5)) return r
        if (r.ok) return new Response(await r.arrayBuffer(), {status: 200, headers: r.headers})   // read here: half a file counts as none
      } catch (e) { if (n === 5) throw e }
      await new Promise(ok => setTimeout(ok, 200 * 2 ** n))
    }
  }
  const plan = (n, f) => n < 6 && setTimeout(f, 250 * 2 ** n)
  // the pictures of the page itself
  addEventListener('error', e => {
    const i = e.target
    if (i.tagName !== 'IMG' || !i.getAttribute('src')) return
    const n = +(i.dataset.again || 0) + 1, u = i.dataset.first ||= i.getAttribute('src')
    i.dataset.again = n
    plan(n, () => { i.src = to(u, n) })
  }, true)
  // a picture in the style of an element says nothing when it fails, so it is asked for once more beside it
  const small = () => document.querySelectorAll('[style*="background-image"]:not([data-seen])').forEach(e => {
    const u = (e.style.backgroundImage.match(/url\("?([^")]+)/) || [])[1], i = new Image()
    let n = 0
    e.dataset.seen = 1
    i.onerror = () => plan(++n, () => { i.src = to(u, n) })
    i.onload = () => { if (n) e.style.backgroundImage = `url("${i.src}")` }
    if (u) i.src = u
  })
  for (const s of [2, 6, 15]) setTimeout(small, 1000 * s)
  if (!window.OpenSeadragon) return
  OpenSeadragon.DEFAULT_SETTINGS.timeout = 120000
  // every kind of tile source has its own copy of these two
  const start = c => {
    const me = c.userData
    let n = 0
    const ask = () => {
      if (me.off) return
      const i = me.image = new Image()
      i.onload = () => me.off || c.finish(i)
      i.onerror = () => me.off || (n++ < 5 ? setTimeout(ask, 250 * 2 ** n) : c.finish(null, null, 'the picture did not come'))
      i.src = to(c.src, n)
    }
    ask()
  }
  const stop = c => {
    c.userData.off = true
    const i = c.userData.image
    if (i) i.onload = i.onerror = null
  }
  for (const k of Object.keys(OpenSeadragon)) {
    if (/TileSource$/.test(k) && OpenSeadragon[k].prototype) Object.assign(OpenSeadragon[k].prototype, {downloadTileStart: start, downloadTileAbort: stop})
  }
})()

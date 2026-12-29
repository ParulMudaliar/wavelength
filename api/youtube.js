// Turns a finished route into a list that opens in YouTube Music.
//   ?title=…&artist=…  finds one song and returns its video id
//   ?ids=a,b,c         returns the link that opens those songs in order
// Searches are free but limited to about 100 a day, so found songs are cached and a day's limit is reported plainly.
const norm = (s) => String(s || '').normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const plain = (s) => String(s || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
// Indian song names are spelled many ways in English letters, so close spellings count
const near = (a, b) => {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 4) return false
  const row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let last = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1))
      last = keep
    }
  }
  return row[b.length] <= Math.max(1, Math.floor(Math.max(a.length, b.length) / 4))
}
const share = (want, text) => {
  const have = norm(text).split(' ')
  const w = norm(want).split(' ').filter(Boolean)
  return w.length ? w.filter((x) => have.some((h) => near(x, h))).length / w.length : 0
}
const OTHER = /\b(cover|karaoke|instrumental|remix|mashup|reaction|slowed|reverb|8d|jukebox|status|ringtone|tutorial|dance|bgm|teaser|trailer|promo|live|concert|unplugged|nightcore|sped up)\b/g

export const choose = (items, title, artist) => {
  const own = norm(title)
  const scored = items.map((v) => {
    const name = plain(v.snippet.title)
    const channel = plain(v.snippet.channelTitle)
    const topic = / - Topic$/.test(channel)
    const song = share(title, name)
    const singer = Math.max(share(artist, name), share(artist, channel), share(artist, plain(v.snippet.description)))
    const wrong = [...norm(name).matchAll(OTHER)].filter((m) => !own.includes(m[0])).length
    return { id: v.id.videoId, song, singer, ok: song >= 0.6 && singer >= 0.5 && !wrong, score: song * 3 + singer * 2 + (topic ? 1.5 : 0) + (/\bofficial\b/i.test(name) ? 0.3 : 0) - (/\blyric/i.test(name) ? 0.3 : 0) }
  })
  return scored.filter((x) => x.ok).sort((a, b) => b.score - a.score)[0]?.id || ''
}

async function link(ids, res) {
  // YouTube answers this address with a ready made list, and YouTube Music opens the same list. It isn't an official
  // feature, so if the list can't be read, the songs still open in YouTube itself
  const address = `https://www.youtube.com/watch_videos?video_ids=${ids.join(',')}`
  let list = ''
  try {
    const r = await fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0' } })
    list = /[?&]list=(TL[\w-]+)/.exec(decodeURIComponent(r.headers.get('location') || ''))?.[1] || ''
  } catch (e) {
    console.error(e.message)
  }
  res.setHeader('Cache-Control', 'no-store')
  return res.json(list ? { url: `https://music.youtube.com/watch?v=${ids[0]}&list=${list}`, music: true } : { url: address, music: false })
}

export default async function handler(req, res) {
  // Only Wavelength's own pages may spend the daily searches
  const site = req.headers['sec-fetch-site']
  if (site && site !== 'same-origin') return res.status(403).json({ error: 'closed' })
  if (req.query.ids) {
    const ids = String(req.query.ids).split(',')
    if (ids.length > 20 || !ids.every((x) => /^[\w-]{11}$/.test(x))) return res.status(400).json({ error: 'bad ids' })
    return link(ids, res)
  }
  const title = String(req.query.title || '').slice(0, 120).trim()
  const artist = String(req.query.artist || '').slice(0, 80).trim()
  if (!title || !artist) return res.status(400).json({ error: 'title and artist needed' })
  const key = process.env.YOUTUBE_API_KEY
  if (!key) return res.status(503).json({ error: 'setup' })
  try {
    const q = new URLSearchParams({ part: 'snippet', type: 'video', videoCategoryId: '10', maxResults: '8', q: `${title} ${artist}` })
    const r = await fetch(`https://www.googleapis.com/youtube/v3/search?${q}`, { signal: AbortSignal.timeout(7000), headers: { 'X-goog-api-key': key } })
    const d = await r.json()
    if (!r.ok) {
      const why = d.error?.errors?.[0]?.reason || d.error?.status || ''
      console.error('YouTube search', r.status, why)
      const limit = r.status === 429 || /quota|limit/i.test(why)
      return res.status(limit ? 429 : 502).json({ error: limit ? 'limit' : /key|accessNotConfigured|forbidden|denied/i.test(why + d.error?.message) ? 'setup' : 'failed' })
    }
    // Google allows results to be kept for up to 30 days
    res.setHeader('Cache-Control', 's-maxage=2500000')
    return res.json({ id: choose(d.items || [], title, artist) })
  } catch (e) {
    console.error(e.message)
    return res.status(502).json({ error: 'failed' })
  }
}

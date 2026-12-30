// How many playlists of one language each song appears in: /api/languages?l=Tamil
// People name playlists loosely, so "Tamil hits" can hold Telugu songs. Comparing these counts shows where a song belongs.
export const LANGS = ['Hindi', 'Tamil', 'Telugu', 'Punjabi', 'English', 'Malayalam', 'Kannada', 'Bengali', 'Marathi', 'Korean', 'Spanish']
const norm = (s) => String(s || '').normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
// The page builds the same key in app.js, so change both together
export const songKey = (title, artist) => `${norm(String(title).replace(/\s*[([].*$/, '') || title).slice(0, 24)}|${norm(artist).slice(0, 6)}`
export const names = (text) => LANGS.filter((l) => new RegExp(`\\b${l}\\b`, 'i').test(text))

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function deezer(path) {
  for (let i = 0; i < 4; i++) {
    try {
      const d = await fetch(`https://api.deezer.com/${path}`, { signal: AbortSignal.timeout(6000) }).then((r) => r.json())
      if (d.data) return d.data
    } catch { /* tried again below */ }
    await wait(900 * (i + 1))
  }
  return []
}

export async function count(l, ask = deezer) {
  const lists = new Map()
  await Promise.all([`${l} hits`, `${l} love songs`, `${l} sad songs`, `${l} party`, `${l} songs`, `best ${l}`, `new ${l}`, `${l} melody`, `${l} movie songs`, `Anirudh ${l}`, `Rahman ${l}`].map(async (q) => {
    const found = await ask(`search/playlist?limit=15&q=${encodeURIComponent(q)}`)
    // "Hindi/Tamil" says nothing about either language
    found.filter((p) => p.nb_tracks >= 15 && names(p.title).join() === l).slice(0, 4).forEach((p) => lists.set(p.id, p))
  }))
  const songs = {}
  const ids = [...lists.keys()].slice(0, 36)
  let i = 0
  await Promise.all([0, 1, 2, 3, 4].map(async () => {
    while (i < ids.length) {
      const seen = new Set((await ask(`playlist/${ids[i++]}/tracks?limit=99`)).map((t) => songKey(t.title, t.artist?.name)))
      for (const k of seen) songs[k] = (songs[k] || 0) + 1
    }
  }))
  return { lists: ids.length, songs }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  const l = LANGS.find((x) => x === req.query.l)
  if (!l) return res.status(400).json({ error: 'Unknown language' })
  const d = await count(l)
  // too little to judge by is worse than no check at all
  if (d.lists < 8) return res.status(502).json({ error: 'Not enough playlists' })
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=2592000')
  return res.json(d)
}

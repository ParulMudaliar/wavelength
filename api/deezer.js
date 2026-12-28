// Read only catalog lookups the concept needs: artist and playlist search, similar artists, and a playlist's songs.
const ALLOWED = /^(search\/(artist|playlist)\?limit=\d{1,2}&q=[^&]{1,300}|artist\/\d+\/related\?limit=\d{1,2}|playlist\/\d+\/tracks\?limit=\d{1,2})$/

export default async function handler(req, res) {
  const path = String(req.query.path || '')
  if (!ALLOWED.test(path)) return res.status(400).json({ error: 'Unsupported lookup' })
  try {
    const r = await fetch(`https://api.deezer.com/${path}`)
    const data = await r.json()
    if (!r.ok || data.error) return res.status(502).json({ error: 'Catalog lookup failed' })
    // Song previews expire after about 15 minutes, so playlists are cached for less than that
    res.setHeader('Cache-Control', `s-maxage=${path.startsWith('playlist') ? 300 : 86400}`)
    return res.json(data)
  } catch {
    return res.status(502).json({ error: 'Catalog lookup failed' })
  }
}

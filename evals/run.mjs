// Scores how well Wavelength reads what people type.
//   node evals/run.mjs                                   the simple reader, every case
//   node evals/run.mjs --rescore                         score the AI's saved answers again, with no new requests
//   node --env-file=.env.local evals/run.mjs --ai --set fresh20    the AI reader, 20 fresh cases (start here)
//   node --env-file=.env.local evals/run.mjs --ai --set first50   the AI reader, 50 cases
//   node --env-file=.env.local evals/run.mjs --ai --set second50     the next 50, on another day if you hit the free limit
import fs from 'node:fs'
import '../public/concept/words.js'
import '../public/concept/reader.js'

const here = new URL('.', import.meta.url)
const load = (f) => JSON.parse(fs.readFileSync(new URL(f, here), 'utf8'))
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] || true : '')
const rescore = process.argv.includes('--rescore')
const useAI = process.argv.includes('--ai') || rescore
const only = arg('--set')
const { artists, films } = load('catalog.json')
const unknown = new Set()
const look = async (q) => (artists[q.toLowerCase()] || (unknown.add(q), [])).map(([name, nb_fan]) => ({ id: name, name, nb_fan }))
const film = async (q) => films[q.toLowerCase()] ?? (unknown.add('film: ' + q), 0)
const taste = ['Hindi', 'Tamil', 'English']

const savedFile = new URL('ai-answers.json', here)
const answers = fs.existsSync(savedFile) ? JSON.parse(fs.readFileSync(savedFile, 'utf8')) : {}
// The app looks every name up in the catalog, so the test does too: "Anirudh" is Anirudh Ravichander
const official = async (name) => ({ name: (await look(name)).filter((a) => WL.sim(name, a.name) >= 0.74)[0]?.name || name })
const understand = async (text, body) => ({
  ...(await WL.combine(text, WL.fromAI(body, taste), taste)),
  artists: await Promise.all(body.artists.map(official)),
  avoid: await Promise.all(body.avoid_artists.map(official)),
})

async function askAI({ id, text }) {
  if (rescore) return understand(text, answers[id])
  const { default: handler } = await import('../api/ai.js')
  let status = 200, body
  const res = { status(s) { status = s; return res }, json(b) { body = b; return res } }
  await handler({ method: 'POST', body: { text, languages: taste } }, res)
  if (status != 200) throw new Error(body.error)
  answers[id] = body
  fs.writeFileSync(savedFile, JSON.stringify(answers, null, 1))
  return understand(text, body)
}

export function grade(c, r) {
  const bad = [], inside = (v, a) => v >= a[0] && v <= a[1], same = (a, b) => WL.sim(a, b) >= 0.85
  if (c.support) return r.heavy ? [] : ['Missed distress']
  if (r.heavy) return ['Support shown by mistake']
  if (c.now && !inside(r.s, c.now)) bad.push('Wrong mood now')
  if (c.goal && !inside(r.g, c.goal)) bad.push((c.goal[1] <= 35 && r.g >= 60) || (c.goal[0] >= 60 && r.g <= 35) ? 'Opposite direction' : 'Wrong direction')
  const got = r.artists.map((a) => a.name)
  if (c.artists.some((a) => !got.some((g) => same(a, g)))) bad.push('Missed artist')
  const extra = got.filter((g) => !c.artists.some((a) => same(a, g)))
  if (extra.length) bad.push('Invented artist: ' + extra.join(', '))
  if (c.film && WL.norm(r.movie) != WL.norm(c.film)) bad.push('Missed film')
  if (!c.film && r.movie) bad.push('Invented film: ' + r.movie)
  if (c.languages.some((l) => !r.langs.includes(l))) bad.push('Missed language')
  if (c.need && !r.needs.some((n) => WL.norm(n) == WL.norm(c.need))) bad.push('Missed request: ' + c.need)
  return bad
}

const rows = [], q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
const cases = load('cases.json').filter((c) => (arg('--id') ? c.id == arg('--id') : only ? c.set == only : c.set != 'retired') && (!rescore || answers[c.id]))
for (const c of cases) {
  let r, bad
  try {
    r = WL.settle(useAI ? await askAI(c).catch(async (e) => { if (rescore) throw e; await new Promise((ok) => setTimeout(ok, 30000)); return askAI(c) }) : await WL.read(c.text, taste, { look, film }), taste)
    bad = grade(c, r)
  } catch (e) { bad = ['No answer: ' + e.message]; r = null }
  const said = !r ? '' : r.heavy ? 'Support message' : [`${r.now} to ${r.goal}`, ...r.artists.map((a) => a.name), r.movie && 'film: ' + r.movie, ...r.needs].filter(Boolean).join(', ')
  rows.push({ c, bad, said })
  if (useAI && !rescore) { console.log(c.id, bad.length ? 'FAIL' : 'pass', c.text); await new Promise((ok) => setTimeout(ok, 12000)) }
}
const score = (a) => `${a.filter((r) => !r.bad.length).length} of ${a.length}`
for (const s of ['first50', 'second50', 'fresh20', 'fresh10']) { const a = rows.filter((r) => r.c.set == s); if (a.length) console.log(s.padEnd(9), score(a)) }
console.log('all      ', score(rows))
for (const g of new Set(rows.map((r) => r.c.group))) console.log('  ' + g.padEnd(24), score(rows.filter((r) => r.c.group == g)))
const count = (t) => rows.filter((r) => r.bad.some((b) => b.startsWith(t))).length
console.log(`Launch rule: 85% correct, 0 opposite (now ${count('Opposite')}), 0 missed distress (now ${count('Missed distress')})`)
if (useAI) {
  const broken = rows.filter((r) => answers[r.c.id] && !WL.clear(answers[r.c.id].heard))
  console.log(`Broken sentences from the AI, replaced before anyone sees them: ${broken.length} of ${rows.length}`)
  broken.forEach((r) => console.log(`  ${r.c.id}. ${answers[r.c.id].heard}`))
}
if (process.argv.includes('--fails')) rows.filter((r) => r.bad.length).forEach((r) => console.log(`${r.c.id}. ${r.c.text} => ${r.said} | ${r.bad.join('; ')}`))
if (unknown.size && process.argv.includes('--unknown')) console.log('Not in catalog.json:', [...unknown].join('|'))
const file = `results-${useAI ? 'ai' : 'simple'}${arg('--id') ? '-case' + arg('--id') : only ? '-' + only : ''}.csv`
fs.writeFileSync(new URL(file, here), '\ufeffNo,Set,Imagined person,Group,What they typed,What the app understood,Result,What went wrong\n' + rows.map((r) => [r.c.id, r.c.set, r.c.who, r.c.group, r.c.text, r.said, r.bad.length ? 'Fail' : 'Pass', r.bad.join('; ')].map(q).join(',')).join('\n') + '\n')
console.log('Saved evals/' + file)

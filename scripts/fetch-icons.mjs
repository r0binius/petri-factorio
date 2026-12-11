// One-off: downloads item icons from the Factorio wiki into public/icons + public/icons.json.
import { mkdir, writeFile } from 'node:fs/promises'

const BASE = 'https://wiki.factorio.com'
const headers = { 'User-Agent': 'petri-factorio icon fetch (one-off)' }
const html = (await (await fetch(`${BASE}/Materials_and_recipes`, { headers })).text()).replace(/\s+/g, ' ')

const icons = new Map()
for (const [, name, file] of html.matchAll(/<img alt="([^"]+)" src="\/images\/thumb\/([\w.%()'-]+\.png)\/32px-/g)) {
  if (!icons.has(name)) icons.set(name, file)
}
if (icons.size < 100) throw new Error(`only ${icons.size} icons found, wiki markup changed?`)

await mkdir('public/icons', { recursive: true })
const list = []
for (const [name, file] of icons) {
  const out = decodeURIComponent(file).toLowerCase().replace(/[^a-z0-9.-]+/g, '-')
  const res = await fetch(`${BASE}/images/${file}`, { headers })
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/png')) { console.warn('skip', name, res.status); continue }
  await writeFile(`public/icons/${out}`, Buffer.from(await res.arrayBuffer()))
  list.push({ name, file: out })
  await new Promise(r => setTimeout(r, 100)) // be polite to the wiki
}
list.sort((a, b) => a.name.localeCompare(b.name))
await writeFile('public/icons.json', JSON.stringify(list))
console.log(`${list.length} icons`)

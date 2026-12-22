import { TICKS, arrivals, average, keep, node, round, sum } from './common.js'

const KEYS = 200
const HOT_KEY = KEYS - 1
const DB_CAPACITY = 20
const MAX_BACKLOG = 200

export default {
  id: 'cache',
  title: 'Cache',
  summary: 'Clients read 200 keys through a cache. A miss goes to the database, which answers 20 queries per tick and then fills the cache. LRU evicts the key unused for longest, LFU the key used least, FIFO the oldest key. TTL is how long an entry may live.',
  tryThis: [
    'Flush the cache and watch the database. New queries jump above its capacity, and response time rises until the cache fills again.',
    'Send half of all traffic to one key. After the first misses the hit rate goes up, because one key is easy to cache.',
    'Do that again with a TTL of 10. Each time the hot key expires, many requests miss at once. This is called a cache stampede.',
    'Set the skew to 0. With no popular keys the cache barely helps, and the database falls behind and starts to fail requests.',
    'Compare the policies at the default settings. LFU has the best hit rate here because popularity never changes, and FIFO has the worst.',
  ],
  params: [
    { id: 'policy', label: 'Eviction policy', type: 'select', options: ['LRU', 'LFU', 'FIFO'], default: 'LRU' },
    { id: 'size', label: 'Cache size (keys)', type: 'number', min: 5, max: 200, step: 5, default: 30 },
    { id: 'ttl', label: 'TTL (ticks)', type: 'number', min: 2, max: 120, step: 1, default: 60 },
    { id: 'skew', label: 'Popularity skew (0 = all keys equal)', type: 'number', min: 0, max: 2, step: 0.1, default: 1 },
    { id: 'rate', label: 'Requests per tick', type: 'number', min: 5, max: 60, step: 5, default: 30 },
  ],
  actions: [
    { type: 'flush', label: 'Flush the cache', targets: ['cache'] },
    { type: 'hot', label: 'Send half of all traffic to one key', targets: ['client'] },
  ],
  metrics: [
    { id: 'hitRate', label: 'Hit rate (last 5 ticks)', unit: '%' },
    { id: 'dbQueries', label: 'New database queries', unit: 'per tick' },
    { id: 'backlog', label: 'Queries waiting in the database', unit: 'queries' },
    { id: 'latency', label: 'Average response time', unit: 'ms' },
    { id: 'errors', label: 'Failed requests in total', unit: 'requests' },
  ],
  nodes: [
    { id: 'client', label: 'Clients', kind: 'client' },
    { id: 'cache', label: 'Cache', kind: 'cache' },
    { id: 'db', label: 'Database', kind: 'sql-db' },
  ],
  links: [
    { from: 'client', to: 'cache' },
    { from: 'cache', to: 'db' },
  ],
  run,
}

function* run(p, events, random) {
  let total = 0
  const cumulative = Array.from({ length: KEYS }, (_, k) => (total += 1 / (k + 1) ** p.skew))
  const cache = new Map() // insertion order is the eviction order for LRU and FIFO
  const backlog = []
  const recent = []
  let hot = false
  let overloaded = false
  let errors = 0

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    const errorsBefore = errors
    for (const { type } of events[t]) {
      if (type === 'flush') {
        notes.push(`Cache flushed: ${cache.size} keys gone.`)
        cache.clear()
      } else if (!hot) {
        hot = true
        notes.push('One key that nobody cared about now gets half of all traffic.')
      }
    }
    for (const [key, entry] of cache) if (entry.expires <= t) cache.delete(key)

    const count = arrivals(random, p.rate)
    let hits = 0
    const latencies = []
    for (let i = 0; i < count; i++) {
      const pick = random() * total
      const key = hot && random() < 0.5 ? HOT_KEY : cumulative.findIndex((c) => c > pick)
      const entry = cache.get(key)
      if (entry) {
        hits++
        latencies.push(1)
        entry.uses++
        if (p.policy === 'LRU') {
          cache.delete(key)
          cache.set(key, entry)
        }
      } else if (backlog.length < MAX_BACKLOG) backlog.push([key, t])
      else errors++
    }
    const misses = count - hits

    const batch = backlog.splice(0, DB_CAPACITY)
    for (const [key, asked] of batch) {
      latencies.push(20 + 100 * (t - asked))
      if (cache.has(key)) continue
      if (cache.size >= p.size) {
        const keys = [...cache.keys()]
        cache.delete(p.policy === 'LFU' ? keys.reduce((a, b) => (cache.get(b).uses < cache.get(a).uses ? b : a)) : keys[0])
      }
      cache.set(key, { expires: t + p.ttl, uses: 1 })
    }

    const waiting = backlog.length
    if (waiting > 0 !== overloaded && (!waiting || waiting >= DB_CAPACITY)) {
      overloaded = !overloaded
      notes.push(overloaded ? 'The database cannot keep up, so queries are waiting.' : 'The database caught up.')
    }
    keep(recent, [hits, count], 5)
    const hitRate = round((100 * sum(recent.map(([h]) => h))) / Math.max(1, sum(recent.map(([, c]) => c))), 1)
    yield {
      nodes: {
        client: node('ok', count / 60, `${count} requests`),
        cache: node(hitRate >= 40 ? 'ok' : 'warn', cache.size / p.size, `${cache.size} of ${p.size} keys`),
        db: node(
          errors > errorsBefore ? 'down' : waiting ? 'warn' : 'ok',
          (batch.length + waiting) / DB_CAPACITY,
          waiting ? `${waiting} waiting` : `${batch.length} queries`,
        ),
      },
      links: { 'client>cache': count, 'cache>db': misses },
      metrics: { hitRate, dbQueries: misses, backlog: waiting, latency: average(latencies), errors },
      note: notes.join(' ') || null,
    }
  }
}

import { TICKS, arrivals, below, each, keep, node, round, sum } from './common.js'

const KEYS = 1000
const CACHES = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6']

// FNV-1a, then a final mix so that similar names land far apart.
export function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

export default {
  id: 'consistent-hashing',
  title: 'Consistent hashing',
  summary: '1000 keys are spread over cache nodes. Modulo hashing picks node number hash(key) % node count. A hash ring puts nodes and keys on a circle, and each key belongs to the next node along it. Virtual nodes place each node on the ring many times. A key that moves is a miss on its new node until it is loaded again.',
  tryThis: [
    'Add cache 5 with modulo. About 80% of the keys move and the miss rate jumps.',
    'Add cache 5 with the hash ring. Only about 20% of the keys move, close to the share the new node should own.',
    'Use the hash ring with 1 virtual node. The busiest node holds far more than its share. Raise it to 100 and the load evens out.',
    'Remove a node with each method and compare the total misses.',
  ],
  params: [
    { id: 'method', label: 'Method', type: 'select', options: ['modulo', 'hash ring'], default: 'modulo' },
    { id: 'virtualNodes', label: 'Virtual nodes per node (ring only)', type: 'number', min: 1, max: 200, step: 1, default: 100 },
    { id: 'rate', label: 'Requests per tick', type: 'number', min: 10, max: 80, step: 5, default: 40 },
  ],
  actions: [
    { type: 'add', label: 'Add node', targets: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'] },
    { type: 'remove', label: 'Remove node', targets: ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'] },
  ],
  metrics: [
    { id: 'moved', label: 'Keys moved by the last change', unit: '%' },
    { id: 'imbalance', label: 'Busiest node compared to an even share', unit: 'x' },
    { id: 'missRate', label: 'Miss rate (last 5 ticks)', unit: '%' },
    { id: 'misses', label: 'Misses in total', unit: 'requests' },
  ],
  nodes: [
    { id: 'router', label: 'Router', kind: 'service' },
    { id: 'n1', label: 'Cache 1', kind: 'cache' },
    { id: 'n2', label: 'Cache 2', kind: 'cache' },
    { id: 'n3', label: 'Cache 3', kind: 'cache' },
    { id: 'n4', label: 'Cache 4', kind: 'cache' },
    { id: 'n5', label: 'Cache 5', kind: 'cache' },
    { id: 'n6', label: 'Cache 6', kind: 'cache' },
  ],
  links: [
    { from: 'router', to: 'n1' },
    { from: 'router', to: 'n2' },
    { from: 'router', to: 'n3' },
    { from: 'router', to: 'n4' },
    { from: 'router', to: 'n5' },
    { from: 'router', to: 'n6' },
  ],
  run,
}

function* run(p, events, random) {
  const salt = random()
  const keyHashes = Array.from({ length: KEYS }, (_, k) => hash(`${salt}key${k}`))

  function assign(active) {
    if (!active.length) return Array(KEYS).fill(null)
    if (p.method === 'modulo') return keyHashes.map((h) => active[h % active.length])
    const ring = active
      .flatMap((n) => Array.from({ length: p.virtualNodes }, (_, v) => ({ n, point: hash(`${salt}${n}-${v}`) })))
      .sort((a, b) => a.point - b.point)
    return keyHashes.map((h) => (ring.find((r) => r.point > h) ?? ring[0]).n)
  }

  let active = CACHES.slice(0, 4)
  let owner = assign(active)
  const stored = each(CACHES, (n) => new Set(owner.flatMap((o, k) => (o === n ? [k] : []))))
  const recent = []
  let moved = 0
  let totalMisses = 0

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    for (const { type, target: n } of events[t]) {
      if ((type === 'add') === active.includes(n)) continue
      active = type === 'add' ? [...active, n].sort() : active.filter((a) => a !== n)
      stored[n] = new Set()
      const before = owner
      owner = assign(active)
      moved = (100 * owner.filter((o, k) => o !== before[k]).length) / KEYS
      notes.push(`Cache ${n[1]} ${type === 'add' ? 'joined' : 'left'}: ${moved.toFixed(0)}% of keys changed node.`)
    }

    const count = arrivals(random, p.rate)
    const sent = each(CACHES, () => 0)
    let misses = 0
    for (let i = 0; i < count; i++) {
      const key = below(random, KEYS)
      const n = owner[key]
      if (n) sent[n]++
      if (!n || !stored[n].has(key)) {
        misses++
        if (n) stored[n].add(key)
      }
    }

    totalMisses += misses
    keep(recent, [misses, count], 5)
    const shares = each(CACHES, (n) => owner.filter((o) => o === n).length)
    const fair = KEYS / active.length
    const missRate = (100 * sum(recent.map(([m]) => m))) / Math.max(1, sum(recent.map(([, c]) => c)))
    yield {
      nodes: {
        router: node(missRate > 30 ? 'warn' : 'ok', count / 80, `${count} requests`),
        ...each(CACHES, (n) =>
          active.includes(n)
            ? node(shares[n] > 1.4 * fair ? 'warn' : 'ok', shares[n] / fair / 2, `${shares[n]} keys`)
            : node('down', 0, 'not in use'),
        ),
      },
      links: Object.fromEntries(CACHES.map((n) => [`router>${n}`, sent[n]])),
      metrics: {
        moved: round(moved, 1),
        imbalance: active.length ? round(Math.max(...Object.values(shares)) / fair, 2) : 0,
        missRate: round(missRate, 1),
        misses: totalMisses,
      },
      note: notes.join(' ') || null,
    }
  }
}

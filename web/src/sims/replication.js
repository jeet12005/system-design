import { TICKS, arrivals, average, below, keep, node, round, sum } from './common.js'

const KEYS = 50
const READS = 20
const SLOWDOWN = 5
const FAILOVER_TICKS = 6
const LINKS = [['client', 'db1'], ['client', 'db2'], ['client', 'db3'], ['db1', 'db2'], ['db1', 'db3'], ['db2', 'db3'], ['db3', 'db2']]

export default {
  id: 'replication',
  title: 'Database replication',
  summary: 'Writes go to the leader, which copies them to two followers. Reads go to the followers. Asynchronous mode confirms a write right away. Synchronous mode waits until every follower has it. If the leader dies, the most up to date follower takes over after 6 ticks.',
  tryThis: [
    'Kill the leader in asynchronous mode. The app was told those writes were saved, and some are gone.',
    'Kill the leader in synchronous mode. No confirmed writes are lost, but every write was slower before the failure.',
    'Slow one follower in asynchronous mode. Writes stay fast, and stale reads go up.',
    'Slow one follower in synchronous mode. Reads stay correct, but one slow machine now makes every write slow.',
  ],
  params: [
    { id: 'mode', label: 'Replication', type: 'select', options: ['asynchronous', 'synchronous'], default: 'asynchronous' },
    { id: 'delay', label: 'Replication delay (ticks)', type: 'number', min: 1, max: 15, step: 1, default: 3 },
    { id: 'writes', label: 'Writes per tick', type: 'number', min: 1, max: 10, step: 1, default: 4 },
  ],
  actions: [
    { type: 'kill', label: 'Kill the leader', targets: ['db1'] },
    { type: 'slow', label: 'Make a follower 5x slower', targets: ['db2', 'db3'] },
  ],
  metrics: [
    { id: 'stale', label: 'Stale reads (last 5 ticks)', unit: '%' },
    { id: 'writeLatency', label: 'Write response time', unit: 'ticks' },
    { id: 'lag', label: 'Writes the slowest follower is missing', unit: 'writes' },
    { id: 'failed', label: 'Writes refused or unconfirmed', unit: 'writes' },
    { id: 'lost', label: 'Confirmed writes lost', unit: 'writes' },
  ],
  nodes: [
    { id: 'client', label: 'App', kind: 'service' },
    { id: 'db1', label: 'Database 1', kind: 'sql-db' },
    { id: 'db2', label: 'Database 2', kind: 'sql-db' },
    { id: 'db3', label: 'Database 3', kind: 'sql-db' },
  ],
  links: LINKS.map(([from, to]) => ({ from, to })),
  run,
}

function* run(p, events, random) {
  let leader = 'db1'
  let followers = ['db2', 'db3']
  const log = [] // { key, written }
  let acked = 0 // how many log entries the client was told are saved
  let newest = {} // key -> log length right after its last acked write
  const applied = { db2: 0, db3: 0 }
  const inTransit = { db2: [], db3: [] }
  const delay = { db2: p.delay, db3: p.delay }
  const recent = []
  let writeLatency = 1
  let failed = 0
  let lost = 0
  let diedAt = null

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    const links = Object.fromEntries(LINKS.map(([a, b]) => [`${a}>${b}`, 0]))

    const send = (f) => {
      inTransit[f].push(Math.max(t + delay[f] + below(random, 2), inTransit[f].at(-1) ?? 0))
      links[`${leader}>${f}`]++
    }

    for (const { type, target } of events[t]) {
      if (type === 'slow' && delay[target] === p.delay) {
        delay[target] *= SLOWDOWN
        notes.push(`Database ${target[2]} now takes ${delay[target]} ticks to copy a write.`)
      } else if (type === 'kill' && diedAt === null) {
        diedAt = t
        leader = null
        failed += log.length - acked
        for (const f of followers) inTransit[f] = []
        notes.push('The leader died. Writes fail until a follower takes over.')
      }
    }

    if (diedAt !== null && t === diedAt + FAILOVER_TICKS) {
      leader = applied.db3 > applied.db2 ? 'db3' : 'db2'
      followers = followers.filter((f) => f !== leader)
      const gone = Math.max(0, acked - applied[leader])
      lost += gone
      log.length = applied[leader]
      acked = Math.min(acked, log.length)
      newest = Object.fromEntries(log.slice(0, acked).map(({ key }, i) => [key, i + 1]))
      for (let i = applied[followers[0]]; i < log.length; i++) send(followers[0])
      notes.push(`Database ${leader[2]} is the new leader. ${gone} confirmed writes are lost.`)
    }

    const writes = arrivals(random, p.writes)
    if (leader) {
      links[`client>${leader}`] = writes
      for (let i = 0; i < writes; i++) {
        log.push({ key: below(random, KEYS), written: t })
        followers.forEach(send)
      }
    } else failed += writes

    for (const f of followers) {
      while (inTransit[f][0] <= t) {
        inTransit[f].shift()
        applied[f]++
      }
    }

    const slowest = Math.min(...followers.map((f) => applied[f]))
    if (leader) {
      const confirmed = p.mode === 'asynchronous' ? log.length : slowest
      if (confirmed > acked) {
        writeLatency = average(log.slice(acked, confirmed).map(({ written }) => t - written + 1))
        for (; acked < confirmed; acked++) newest[log[acked].key] = acked + 1
      }
    }

    let stale = 0
    for (let i = 0; i < READS; i++) {
      const f = followers[i % followers.length]
      links[`client>${f}`]++
      if ((newest[below(random, KEYS)] ?? 0) > applied[f]) stale++
    }
    keep(recent, stale, 5)

    const nodes = { client: node(leader ? 'ok' : 'warn', writes / 10, `${writes} writes, ${READS} reads`) }
    if (diedAt !== null) nodes.db1 = node('down', 0, 'dead')
    if (leader) nodes[leader] = node('ok', writes / 10, 'leader')
    for (const f of followers) {
      const behind = log.length - applied[f]
      nodes[f] = node(behind > 20 ? 'warn' : 'ok', behind / 60, `${behind} writes behind`)
    }
    yield {
      nodes,
      links,
      metrics: {
        stale: round((100 * sum(recent)) / (READS * recent.length), 1),
        writeLatency,
        lag: log.length - slowest,
        failed,
        lost,
      },
      note: notes.join(' ') || null,
    }
  }
}

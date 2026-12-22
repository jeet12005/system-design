import { TICKS, arrivals, average, below, each, keep, node, sum } from './common.js'

const SPEED = { a: 4, b: 3, c: 2, d: 1 }
const SERVERS = Object.keys(SPEED)
const MAX_QUEUE = 50

export default {
  id: 'load-balancer',
  title: 'Load balancer',
  summary: 'A load balancer spreads requests over four servers. Server A finishes 4 requests per tick, B 3, C 2 and D only 1. A dead server keeps getting traffic until the health check notices it.',
  tryThis: [
    'Kill server B, then count how many requests fail before the health check notices. Try again with a longer delay.',
    'Do the same with least connections. More requests fail before the health check notices, because a dead server has no open connections and looks like the best choice.',
    'Change nothing and watch server D with round robin. It gets the same share as the fast servers and falls further behind. Least connections fixes this.',
    'Use round robin and kill the slow server D around tick 40. You lose its waiting requests, but response time drops for everyone else.',
  ],
  params: [
    { id: 'algorithm', label: 'Algorithm', type: 'select', options: ['round robin', 'least connections', 'random'], default: 'round robin' },
    { id: 'rate', label: 'Requests per tick', type: 'number', min: 1, max: 15, step: 1, default: 6 },
    { id: 'healthDelay', label: 'Health check delay (ticks)', type: 'number', min: 1, max: 30, step: 1, default: 8 },
  ],
  actions: [
    { type: 'kill', label: 'Kill server', targets: ['a', 'b', 'c', 'd'] },
    { type: 'revive', label: 'Revive server', targets: ['a', 'b', 'c', 'd'] },
  ],
  metrics: [
    { id: 'latency', label: 'Average response time', unit: 'ticks' },
    { id: 'waiting', label: 'Requests waiting', unit: 'requests' },
    { id: 'failedNow', label: 'Failed this tick', unit: 'requests' },
    { id: 'failed', label: 'Failed in total', unit: 'requests' },
  ],
  nodes: [
    { id: 'client', label: 'Clients', kind: 'client' },
    { id: 'lb', label: 'Load balancer', kind: 'load-balancer' },
    { id: 'a', label: 'Server A (4/tick)', kind: 'service' },
    { id: 'b', label: 'Server B (3/tick)', kind: 'service' },
    { id: 'c', label: 'Server C (2/tick)', kind: 'service' },
    { id: 'd', label: 'Server D (1/tick)', kind: 'service' },
  ],
  links: [
    { from: 'client', to: 'lb' },
    { from: 'lb', to: 'a' },
    { from: 'lb', to: 'b' },
    { from: 'lb', to: 'c' },
    { from: 'lb', to: 'd' },
  ],
  run,
}

function* run(p, events, random) {
  const queues = each(SERVERS, () => [])
  const alive = each(SERVERS, () => true)
  const looksAlive = each(SERVERS, () => true)
  const wrongFor = each(SERVERS, () => 0)
  const latencies = []
  let turn = 0
  let failed = 0

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    const failedBefore = failed
    for (const { type, target: s } of events[t]) {
      if (type === 'kill' && alive[s]) {
        alive[s] = false
        failed += queues[s].length
        notes.push(`Server ${s.toUpperCase()} died and lost ${queues[s].length} waiting requests. The load balancer does not know yet.`)
        queues[s] = []
      } else if (type === 'revive' && !alive[s]) {
        alive[s] = true
        notes.push(`Server ${s.toUpperCase()} is back.`)
      }
    }

    for (const s of SERVERS) {
      wrongFor[s] = alive[s] !== looksAlive[s] ? wrongFor[s] + 1 : 0
      if (wrongFor[s] > p.healthDelay) {
        looksAlive[s] = alive[s]
        wrongFor[s] = 0
        notes.push(`Health check: server ${s.toUpperCase()} is ${alive[s] ? 'healthy, sending traffic again' : 'down, no more traffic to it'}.`)
      }
    }

    const pool = SERVERS.filter((s) => looksAlive[s])
    const sent = each(SERVERS, () => 0)
    const count = arrivals(random, p.rate)
    for (let i = 0; i < count; i++) {
      if (!pool.length) {
        failed++
        continue
      }
      let s
      if (p.algorithm === 'round robin') s = pool[turn++ % pool.length]
      else if (p.algorithm === 'random') s = pool[below(random, pool.length)]
      else {
        const tieBreak = each(pool, random)
        s = pool.reduce((a, b) => (queues[b].length - queues[a].length || tieBreak[b] - tieBreak[a]) < 0 ? b : a)
      }
      sent[s]++
      if (alive[s] && queues[s].length < MAX_QUEUE) queues[s].push(t)
      else failed++
    }

    const nodes = {
      client: node('ok', count / 15, `${count} requests`),
      lb: node(pool.length ? 'ok' : 'down', count / 15, `${pool.length} of 4 in rotation`),
    }
    for (const s of SERVERS) {
      const busy = queues[s].length / SPEED[s]
      for (const arrived of queues[s].splice(0, SPEED[s])) keep(latencies, t - arrived + 1, 50)
      nodes[s] = alive[s]
        ? node(busy > 3 ? 'warn' : 'ok', busy, `${queues[s].length} waiting`)
        : node('down', 0, looksAlive[s] ? 'dead, still in rotation' : 'dead')
    }

    yield {
      nodes,
      links: { 'client>lb': count, ...Object.fromEntries(SERVERS.map((s) => [`lb>${s}`, sent[s]])) },
      metrics: {
        latency: average(latencies),
        waiting: sum(SERVERS.map((s) => queues[s].length)),
        failedNow: failed - failedBefore,
        failed,
      },
      note: notes.join(' ') || null,
    }
  }
}

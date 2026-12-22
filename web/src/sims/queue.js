import { TICKS, arrivals, each, node } from './common.js'

const WORKERS = ['w1', 'w2', 'w3']
const SPIKE_TICKS = 10
const SPIKE_SIZE = 8
const VISIBILITY_TIMEOUT = 6

export default {
  id: 'queue',
  title: 'Message queue',
  summary: 'A producer adds messages and three workers take them. A failed message is retried after a growing wait. When it is out of attempts it moves to the dead letter queue, where a person can look at it. If a worker dies, the queue hands its messages out again after 6 ticks.',
  tryThis: [
    'Kill one worker. Two workers handle 4 messages per tick, which looks like enough, but retries need capacity too and the backlog grows.',
    'Start a traffic spike. It lasts 10 ticks, but the backlog takes several times longer to clear, because only spare capacity can shrink it.',
    'Set the failure chance to 50 and attempts to 8. Retries double the work, so the workers fall behind on traffic they could handle before.',
    'Now set attempts to 1. The backlog is gone, but about half of all messages end up in the dead letter queue.',
  ],
  params: [
    { id: 'rate', label: 'Messages per tick', type: 'number', min: 1, max: 15, step: 1, default: 4 },
    { id: 'speed', label: 'Messages per tick, per worker', type: 'number', min: 1, max: 6, step: 1, default: 2 },
    { id: 'failure', label: 'Chance that an attempt fails (%)', type: 'number', min: 0, max: 90, step: 5, default: 10 },
    { id: 'attempts', label: 'Attempts before dead letter', type: 'number', min: 1, max: 8, step: 1, default: 3 },
  ],
  actions: [
    { type: 'kill', label: 'Kill worker', targets: ['w1', 'w2', 'w3'] },
    { type: 'restart', label: 'Restart worker', targets: ['w1', 'w2', 'w3'] },
    { type: 'spike', label: 'Spike: 8 extra per tick for 10 ticks', targets: ['producer'] },
  ],
  metrics: [
    { id: 'backlog', label: 'Messages waiting', unit: 'messages' },
    { id: 'age', label: 'Age of the oldest waiting message', unit: 'ticks' },
    { id: 'done', label: 'Finished this tick', unit: 'messages' },
    { id: 'retries', label: 'Attempts that failed this tick', unit: 'attempts' },
    { id: 'dead', label: 'Dead letters in total', unit: 'messages' },
  ],
  nodes: [
    { id: 'producer', label: 'Producer', kind: 'service' },
    { id: 'queue', label: 'Queue', kind: 'queue' },
    { id: 'w1', label: 'Worker 1', kind: 'worker' },
    { id: 'w2', label: 'Worker 2', kind: 'worker' },
    { id: 'w3', label: 'Worker 3', kind: 'worker' },
    { id: 'dlq', label: 'Dead letter queue', kind: 'queue' },
  ],
  links: [
    { from: 'producer', to: 'queue' },
    { from: 'queue', to: 'w1' },
    { from: 'queue', to: 'w2' },
    { from: 'queue', to: 'w3' },
    { from: 'queue', to: 'dlq' },
  ],
  run,
}

function* run(p, events, random) {
  const ready = []
  let delayed = [] // { at: tick it becomes ready, message }
  const holding = each(WORKERS, () => [])
  const alive = each(WORKERS, () => true)
  let spikeUntil = 0
  let dead = 0
  let behind = false

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    for (const { type, target } of events[t]) {
      if (type === 'spike') {
        spikeUntil = t + SPIKE_TICKS
        notes.push('Traffic spike.')
      } else if (type === 'kill' && alive[target]) {
        alive[target] = false
        delayed.push(...holding[target].map((message) => ({ at: t + VISIBILITY_TIMEOUT, message })))
        notes.push(`Worker ${target[1]} died holding ${holding[target].length} messages. They come back in ${VISIBILITY_TIMEOUT} ticks.`)
        holding[target] = []
      } else if (type === 'restart' && !alive[target]) {
        alive[target] = true
        notes.push(`Worker ${target[1]} is back.`)
      }
    }

    let done = 0
    let failed = 0
    let newDead = 0
    for (const w of WORKERS) {
      for (const message of holding[w]) {
        message.attempts++
        if (random() >= p.failure / 100) {
          done++
          continue
        }
        failed++
        if (message.attempts >= p.attempts) newDead++
        else delayed.push({ at: t + 2 ** message.attempts, message })
      }
      holding[w] = []
    }
    if (newDead && !dead) notes.push(`First dead letter: a message failed ${p.attempts} time${p.attempts > 1 ? 's' : ''}.`)
    dead += newDead

    ready.push(...delayed.filter((d) => d.at <= t).map((d) => d.message))
    delayed = delayed.filter((d) => d.at > t)
    const count = arrivals(random, p.rate) + (t < spikeUntil ? SPIKE_SIZE : 0)
    for (let i = 0; i < count; i++) ready.push({ created: t, attempts: 0 })

    // workers take turns, so a short queue is shared evenly
    for (let i = 0; i < p.speed; i++) {
      for (const w of WORKERS) if (alive[w] && ready.length) holding[w].push(ready.shift())
    }

    const backlog = ready.length
    if (behind !== backlog > 20 && (backlog > 20 || !backlog)) {
      behind = !behind
      notes.push(behind ? 'Messages arrive faster than the workers finish them.' : 'The backlog is gone.')
    }
    yield {
      nodes: {
        producer: node(t < spikeUntil ? 'warn' : 'ok', count / 20, `${count} new`),
        queue: node(backlog > 20 ? 'warn' : 'ok', backlog / 100, `${backlog} waiting`),
        dlq: node(newDead ? 'warn' : 'ok', dead / 50, `${dead} dead`),
        ...each(WORKERS, (w) =>
          alive[w] ? node('ok', holding[w].length / p.speed, `${holding[w].length} in progress`) : node('down', 0, 'dead'),
        ),
      },
      links: {
        'producer>queue': count,
        ...Object.fromEntries(WORKERS.map((w) => [`queue>${w}`, holding[w].length])),
        'queue>dlq': newDead,
      },
      metrics: { backlog, age: backlog ? t - Math.min(...ready.map((m) => m.created)) : 0, done, retries: failed, dead },
      note: notes.join(' ') || null,
    }
  }
}

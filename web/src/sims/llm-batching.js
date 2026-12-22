import { TICKS, arrivals, average, below, keep, node, round, sum } from './common.js'

const AVERAGE_LENGTH = 20
const BURST_SIZE = 20
const TICKS_PER_SECOND = 10

export default {
  id: 'llm-batching',
  title: 'LLM batching',
  summary: 'A model server writes answers one token at a time. A token is a piece of text, about three quarters of a word. A batch is a group of requests the GPU works on together. Static batching starts a group and waits for its longest answer. Continuous batching gives a free slot to the next request right away. Time to first token is how long a user waits before text appears. GPU use here means the share of batch slots doing useful work. This is a teaching model and its numbers are illustrative, not a benchmark.',
  tryThis: [
    'Compare static and continuous batching. With static, new requests wait while finished slots sit idle, because the longest answer holds the whole batch.',
    'Send a burst at tick 30 in each mode and compare the answers finished by the end.',
    'Use static batching and set the output length spread to 0. Every answer in a batch ends together, so no slot finishes early and time to first token improves.',
    'Use continuous batching with a burst, then raise the batch size to 32. The wait disappears. On a real GPU, bigger batches need more memory and slow each step a little.',
  ],
  params: [
    { id: 'mode', label: 'Batching', type: 'select', options: ['static', 'continuous'], default: 'static' },
    { id: 'batchSize', label: 'Batch size (slots)', type: 'number', min: 1, max: 32, step: 1, default: 8 },
    { id: 'spread', label: 'Output length spread (%)', type: 'number', min: 0, max: 95, step: 5, default: 90 },
    { id: 'rate', label: 'Requests per second', type: 'number', min: 0.5, max: 10, step: 0.5, default: 3 },
  ],
  actions: [
    { type: 'burst', label: 'Burst of 20 requests', targets: ['client'] },
  ],
  metrics: [
    { id: 'ttft', label: 'Time to first token (last 10 requests)', unit: 's' },
    { id: 'tokens', label: 'Tokens per second (last second)', unit: 'tokens/s' },
    { id: 'gpu', label: 'GPU use (last second)', unit: '%' },
    { id: 'waiting', label: 'Requests waiting', unit: 'requests' },
    { id: 'done', label: 'Answers finished', unit: 'requests' },
  ],
  nodes: [
    { id: 'client', label: 'Users', kind: 'client' },
    { id: 'queue', label: 'Request queue', kind: 'queue' },
    { id: 'gpu', label: 'Model server (GPU)', kind: 'model-server' },
  ],
  links: [
    { from: 'client', to: 'queue' },
    { from: 'queue', to: 'gpu' },
  ],
  run,
}

function* run(p, events, random) {
  const size = p.batchSize
  const isStatic = p.mode === 'static'
  const low = Math.round(AVERAGE_LENGTH * (1 - p.spread / 100))
  const high = 2 * AVERAGE_LENGTH - low
  const waiting = [] // { arrived, length }
  let slots = [] // tokens left for each request in the batch
  const firstTokenWaits = []
  const recentTokens = []
  let done = 0
  let mostlyIdle = false

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    let count = arrivals(random, p.rate / TICKS_PER_SECOND)
    for (const _ of events[t]) {
      count += BURST_SIZE
      notes.push(`Burst: ${BURST_SIZE} requests at once.`)
    }
    for (let i = 0; i < count; i++) waiting.push({ arrived: t, length: low + below(random, high - low + 1) })

    if (!isStatic || !slots.some(Boolean)) slots = slots.filter(Boolean)
    let started = 0
    if (!isStatic || !slots.length) {
      while (waiting.length && slots.length < size) {
        const { arrived, length } = waiting.shift()
        slots.push(length)
        keep(firstTokenWaits, (t - arrived + 1) / TICKS_PER_SECOND, 10)
        started++
      }
      if (started && isStatic) {
        mostlyIdle = false
        notes.push(`New batch of ${started}. Its longest answer needs ${Math.max(...slots)} tokens.`)
      }
    }

    const active = slots.filter(Boolean).length
    slots = slots.map((left) => Math.max(0, left - 1))
    done += active - slots.filter(Boolean).length
    keep(recentTokens, active, TICKS_PER_SECOND)
    if (isStatic && waiting.length && !mostlyIdle && active <= size / 4) {
      mostlyIdle = true
      notes.push(`${active} of ${size} slots busy, ${waiting.length} waiting. Nobody can join until this batch ends.`)
    }

    const perTick = sum(recentTokens) / recentTokens.length
    yield {
      nodes: {
        client: node('ok', count / 5, `${count} new`),
        queue: node(waiting.length > size ? 'warn' : 'ok', waiting.length / 30, `${waiting.length} waiting`),
        gpu: node(waiting.length && active <= size / 2 ? 'warn' : 'ok', active / size, `${active} of ${size} slots busy`),
      },
      links: { 'client>queue': count, 'queue>gpu': started },
      metrics: {
        ttft: average(firstTokenWaits),
        tokens: round(TICKS_PER_SECOND * perTick, 1),
        gpu: round((100 * perTick) / size, 1),
        waiting: waiting.length,
        done,
      },
      note: notes.join(' ') || null,
    }
  }
}

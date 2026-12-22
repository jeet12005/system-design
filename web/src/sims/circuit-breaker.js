import { TICKS, arrivals, average, keep, node, round } from './common.js'

const CAPACITY = 14
const MAX_QUEUE = 200
const TIMEOUT = 4

export default {
  id: 'circuit-breaker',
  title: 'Circuit breaker',
  summary: 'A service calls a dependency that handles 14 calls per tick. A call with no answer after 4 ticks times out and is retried. The breaker watches the results: closed lets calls through, open fails them at once, and half open sends one test call to see if the dependency is back.',
  tryThis: [
    'With the breaker off, break the dependency at tick 30 and fix it at tick 50. It never recovers: retries keep its queue full of calls that already timed out.',
    'Do the same with the breaker on. The queue empties while the breaker is open, and the service recovers.',
    'Turn the breaker off and set retries to 0. It recovers on its own, but only after it works through the old queue.',
    'Set the normal error rate to 20 and compare 0 retries with 3. Retries hide small random errors well. They only hurt when the dependency is overloaded.',
    'Set the normal error rate to 40 with the breaker on. It keeps opening on a dependency that mostly works, so more requests fail than with it off.',
  ],
  params: [
    { id: 'breaker', label: 'Circuit breaker', type: 'select', options: ['off', 'on'], default: 'off' },
    { id: 'retries', label: 'Retries per request', type: 'number', min: 0, max: 5, step: 1, default: 3 },
    { id: 'rate', label: 'Requests per tick', type: 'number', min: 1, max: 12, step: 1, default: 8 },
    { id: 'errors', label: 'Normal error rate (%)', type: 'number', min: 0, max: 40, step: 5, default: 5 },
    { id: 'cooldown', label: 'Breaker open time (ticks)', type: 'number', min: 3, max: 30, step: 1, default: 10 },
  ],
  actions: [
    { type: 'break', label: 'Break the dependency', targets: ['dependency'] },
    { type: 'fix', label: 'Fix the dependency', targets: ['dependency'] },
  ],
  metrics: [
    { id: 'success', label: 'Successful answers (last 5 ticks)', unit: 'per tick' },
    { id: 'calls', label: 'Calls sent to the dependency', unit: 'per tick' },
    { id: 'queued', label: 'Calls waiting in the dependency', unit: 'calls' },
    { id: 'wait', label: 'Time until the user gets an answer', unit: 'ticks' },
  ],
  nodes: [
    { id: 'client', label: 'Users', kind: 'client' },
    { id: 'service', label: 'Service', kind: 'service' },
    { id: 'breaker', label: 'Circuit breaker', kind: 'service' },
    { id: 'dependency', label: 'Dependency', kind: 'external' },
  ],
  links: [
    { from: 'client', to: 'service' },
    { from: 'service', to: 'breaker' },
    { from: 'breaker', to: 'dependency' },
  ],
  run,
}

function* run(p, events, random) {
  let broken = false
  const waiting = [] // calls inside the dependency
  let openCalls = [] // calls the service still expects an answer to
  let state = 'closed'
  let openedAt = 0
  let probe = null
  let results = []
  const finished = []
  let storm = false
  let wait = 0

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    for (const { type } of events[t]) {
      if ((type === 'break') !== broken) {
        broken = !broken
        notes.push(broken ? 'The dependency stopped answering.' : 'The dependency works again.')
      }
    }

    const answers = [] // { call, ok }
    for (const call of waiting.splice(0, broken ? 0 : CAPACITY)) {
      // a timed out call still costs the dependency work, but nobody is listening
      if (!call.timedOut) answers.push({ call, ok: random() >= p.errors / 100 })
    }
    const answered = new Set(answers.map((a) => a.call))
    openCalls = openCalls.filter((call) => !answered.has(call))
    for (const call of openCalls) {
      if (t - call.sent >= TIMEOUT) {
        call.timedOut = true
        answers.push({ call, ok: false })
      }
    }
    openCalls = openCalls.filter((call) => !call.timedOut)

    const outcomes = [] // { ok, waited }
    const toSend = []
    for (const { call, ok } of answers) {
      if (p.breaker === 'on') {
        if (state === 'closed') {
          keep(results, ok, 20)
          if (results.length >= 10 && results.filter((r) => !r).length >= results.length / 2) {
            state = 'open'
            openedAt = t
            notes.push('Too many failures: the breaker opened.')
          }
        } else if (call === probe) {
          probe = null
          results = []
          state = ok ? 'closed' : 'open'
          openedAt = t
          notes.push(ok ? 'The test call worked: the breaker closed.' : 'The test call failed: the breaker opened again.')
        }
      }
      if (ok || call.tries > p.retries) outcomes.push({ ok, waited: t - call.started })
      else toSend.push({ started: call.started, tries: call.tries + 1 })
    }
    if (state === 'open' && t - openedAt >= p.cooldown) {
      state = 'half open'
      notes.push('The breaker is half open and will send one test call.')
    }

    const count = arrivals(random, p.rate)
    for (let i = 0; i < count; i++) toSend.push({ started: t, tries: 1 })
    let sent = 0
    for (const { started, tries } of toSend) {
      if (state === 'open' || probe) {
        outcomes.push({ ok: false, waited: t - started })
        continue
      }
      sent++
      const call = { sent: t, started, tries, timedOut: false }
      openCalls.push(call)
      if (waiting.length < MAX_QUEUE) waiting.push(call)
      if (state === 'half open') probe = call
    }

    if (!storm && sent > CAPACITY && sent >= 2 * count) {
      storm = true
      notes.push(`Retry storm: ${count} new requests turned into ${sent} calls.`)
    } else if (sent <= count) storm = false
    keep(finished, { count, outcomes }, 5)
    const recent = finished.flatMap((f) => f.outcomes)
    const success = round(recent.filter((o) => o.ok).length / finished.length, 1)
    const health = success >= average(finished.map((f) => f.count)) / 2 ? 'ok' : 'warn'
    if (recent.length) wait = average(recent.map((o) => o.waited))
    const queued = waiting.length
    yield {
      nodes: {
        client: node(health, count / 12, `${count} requests`),
        service: node(health, openCalls.length / 100, `${openCalls.length} calls open`),
        breaker: node(
          { closed: 'ok', 'half open': 'warn', open: 'down' }[state],
          sent / 40,
          p.breaker === 'on' ? state : 'off, lets all through',
        ),
        dependency: broken
          ? node('down', queued / MAX_QUEUE, `broken, ${queued} waiting`)
          : node(queued > CAPACITY * TIMEOUT ? 'warn' : 'ok', (sent + queued) / CAPACITY / 2, `${queued} waiting`),
      },
      links: { 'client>service': count, 'service>breaker': toSend.length, 'breaker>dependency': sent },
      metrics: { success, calls: sent, queued, wait },
      note: notes.join(' ') || null,
    }
  }
}

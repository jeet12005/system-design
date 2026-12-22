import { TICKS, arrivals, node } from './common.js'

const BURST_TICKS = 4
const BURST_SIZE = 15
const API_CAPACITY = 15

export default {
  id: 'rate-limiter',
  title: 'Rate limiter',
  summary: 'A rate limiter sits in front of an API and rejects requests over the limit. A fixed window counts requests and resets on a schedule. A sliding window counts the most recent ticks. A token bucket refills steadily, and each request spends a token.',
  tryThis: [
    'Use the fixed window and burst at tick 38, just before the reset at tick 40. Twice the limit gets through in a few ticks.',
    'Repeat that burst with the sliding window. It never lets more than the limit through in any window length.',
    'Repeat it with the token bucket. A full bucket allows the burst, then the refill rate is the limit, so the peak lands between the other two.',
    'Set normal traffic to 10 and compare the fixed window with the token bucket. The fixed window sends everything at the start of each window. The bucket sends an even stream once its first tokens are gone.',
  ],
  params: [
    { id: 'algorithm', label: 'Algorithm', type: 'select', options: ['fixed window', 'sliding window', 'token bucket'], default: 'fixed window' },
    { id: 'limit', label: 'Limit per window (also the bucket size)', type: 'number', min: 5, max: 50, step: 1, default: 20 },
    { id: 'window', label: 'Window length (ticks)', type: 'number', min: 5, max: 40, step: 1, default: 20 },
    { id: 'rate', label: 'Normal requests per tick', type: 'number', min: 0, max: 10, step: 0.5, default: 0.5 },
  ],
  actions: [
    { type: 'burst', label: 'Burst: 15 extra per tick for 4 ticks', targets: ['client'] },
  ],
  metrics: [
    { id: 'allowed', label: 'Allowed this tick', unit: 'requests' },
    { id: 'rejected', label: 'Rejected this tick', unit: 'requests' },
    { id: 'recent', label: 'Allowed in the last window length', unit: 'requests' },
    { id: 'peak', label: 'Highest seen in any window length', unit: 'requests' },
  ],
  nodes: [
    { id: 'client', label: 'Clients', kind: 'client' },
    { id: 'limiter', label: 'Rate limiter', kind: 'rate-limiter' },
    { id: 'api', label: 'API', kind: 'service' },
  ],
  links: [
    { from: 'client', to: 'limiter' },
    { from: 'limiter', to: 'api' },
  ],
  run,
}

function* run(p, events, random) {
  const { limit, window } = p
  let used = 0
  let tokens = limit
  let recent = []
  let peak = 0
  let burstUntil = 0

  for (let t = 0; t < TICKS; t++) {
    const notes = []
    if (events[t].length) {
      burstUntil = t + BURST_TICKS
      notes.push('Traffic burst.')
    }
    const count = arrivals(random, p.rate) + (t < burstUntil ? BURST_SIZE : 0)
    if (t % window === 0) {
      if (p.algorithm === 'fixed window' && t) notes.push(`New window: the counter went from ${used} back to 0.`)
      used = 0
    }
    tokens = Math.min(limit, tokens + limit / window)
    recent = recent.filter((sent) => sent > t - window)

    let allowed = 0
    for (let i = 0; i < count; i++) {
      const ok = {
        'fixed window': used < limit,
        'sliding window': recent.length < limit,
        'token bucket': tokens >= 1,
      }[p.algorithm]
      if (!ok) break
      allowed++
      used++
      tokens--
      recent.push(t)
    }

    const left = {
      'fixed window': limit - used,
      'sliding window': limit - recent.length,
      'token bucket': Math.trunc(tokens),
    }[p.algorithm]
    if (recent.length > limit && limit >= peak) {
      notes.push(`${recent.length} requests got through in ${window} ticks, over the limit of ${limit}.`)
    }
    peak = Math.max(peak, recent.length)
    yield {
      nodes: {
        client: node('ok', count / 20, `${count} requests`),
        limiter: node(count > allowed ? 'warn' : 'ok', 1 - left / limit, `${left} of ${limit} left`),
        api: node(allowed >= API_CAPACITY ? 'warn' : 'ok', allowed / API_CAPACITY, `${allowed} requests`),
      },
      links: { 'client>limiter': count, 'limiter>api': allowed },
      metrics: { allowed, rejected: count - allowed, recent: recent.length, peak },
      note: notes.join(' ') || null,
    }
  }
}

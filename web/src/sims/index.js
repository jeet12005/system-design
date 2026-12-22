import { TICKS } from './common.js'
import loadBalancer from './load-balancer.js'
import rateLimiter from './rate-limiter.js'
import cache from './cache.js'
import queue from './queue.js'
import consistentHashing from './consistent-hashing.js'
import replication from './replication.js'
import circuitBreaker from './circuit-breaker.js'
import llmBatching from './llm-batching.js'

export const sims = [loadBalancer, rateLimiter, cache, queue, consistentHashing, replication, circuitBreaker, llmBatching]

// mulberry32: Math.random cannot be seeded, and replays need the same numbers every time.
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

// Seed 5 is a typical run that shows every "things to try" effect clearly.
export function simulate(sim, params, events, seed = 5) {
  const byTick = Array.from({ length: TICKS }, (_, t) => events.filter((e) => e.t === t))
  return {
    nodes: sim.nodes,
    links: sim.links,
    frames: [...sim.run(params, byTick, seeded(seed))].map((frame, t) => ({ t, ...frame })),
  }
}

export const TICKS = 120

export const sum = (values) => values.reduce((a, b) => a + b, 0)
export const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits
export const average = (values) => (values.length ? round(sum(values) / values.length, 2) : 0)
export const each = (ids, make) => Object.fromEntries(ids.map((id) => [id, make(id)]))
export const node = (state, load, text) => ({ state, load: round(Math.min(1, load), 3), text })
export const below = (random, n) => Math.floor(random() * n)

export function keep(list, item, max) {
  list.push(item)
  if (list.length > max) list.shift()
}

// Random count that averages `rate`.
export function arrivals(random, rate) {
  let count = 0
  for (let i = 0; i < 100; i++) if (random() < rate / 100) count++
  return count
}

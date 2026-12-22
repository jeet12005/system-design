export function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback
  } catch {
    return fallback
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private windows can refuse storage. The app still works without it.
  }
}

export const progress = () => load('sd:progress', { explored: {}, solved: {} })

export function mark(what, id) {
  const p = progress()
  p[what][id] = true
  save('sd:progress', p)
}

import { useEffect, useState } from 'react'

export const NODE_W = 148
export const NODE_H = 56

export function useWidth(ref) {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref])
  return width
}

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const PAD_Y = 52

// Turns grid cells into pixel centers, dropping empty columns and rows.
export function placeOnGrid(nodes, width) {
  const cols = [...new Set(nodes.map((n) => n.col))].sort((a, b) => a - b)
  const rows = [...new Set(nodes.map((n) => n.row))].sort((a, b) => a - b)
  const cellW = Math.min(230, Math.max(NODE_W + 34, width / cols.length))
  const cellH = 112
  const total = Math.max(width, cellW * cols.length)
  const left = (total - cellW * cols.length) / 2
  return {
    width: total,
    height: rows.length * cellH - (cellH - NODE_H) + PAD_Y * 2,
    nodes: nodes.map((n) => ({
      ...n,
      x: left + cellW * (cols.indexOf(n.col) + 0.5),
      y: PAD_Y + NODE_H / 2 + cellH * rows.indexOf(n.row),
    })),
  }
}

const SIDES = [[1, 0], [-1, 0], [0, -1], [0, 1]]
const REACHES = [28, 48, 80, 130]
const SAMPLES = 20

function pointAt([a, b, c, d], t) {
  const u = 1 - t
  const mix = (i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]
  return [mix(0), mix(1)]
}

const halfWidth = (n) => (n.w ?? NODE_W) / 2
const inside = ([x, y], n, pad) => Math.abs(x - n.x) < halfWidth(n) + pad && Math.abs(y - n.y) < NODE_H / 2 + pad

// Tries a curve between every pair of sides and keeps the one that is short and
// stays clear of other nodes and of curves already drawn.
export function routeEdges(nodes, edges) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]))
  const routes = []
  const drawn = []
  const distance = (e) => Math.hypot(byId[e.from].x - byId[e.to].x, byId[e.from].y - byId[e.to].y)
  const order = edges.map((_, i) => i).sort((i, j) => distance(edges[i]) - distance(edges[j]))

  for (const i of order) {
    const from = byId[edges[i].from]
    const to = byId[edges[i].to]
    const others = nodes.filter((n) => n !== from && n !== to)
    let best = { cost: Infinity }
    for (const s of SIDES) {
      for (const e of SIDES) {
        for (const reach of REACHES) {
          const start = [from.x + s[0] * halfWidth(from), from.y + (s[1] * NODE_H) / 2]
          const end = [to.x + e[0] * halfWidth(to), to.y + (e[1] * NODE_H) / 2]
          const curve = [
            start,
            [start[0] + s[0] * reach, start[1] + s[1] * reach],
            [end[0] + e[0] * reach, end[1] + e[1] * reach],
            end,
          ]
          const points = Array.from({ length: SAMPLES + 1 }, (_, k) => pointAt(curve, k / SAMPLES))
          let cost = reach * 0.3
          for (let k = 1; k <= SAMPLES; k++) {
            const p = points[k]
            cost += Math.hypot(p[0] - points[k - 1][0], p[1] - points[k - 1][1])
            if (others.some((n) => inside(p, n, 7))) cost += 400
            if (k < SAMPLES && (inside(p, from, -1) || inside(p, to, -1))) cost += 400
            if (k > 2 && k < SAMPLES - 2 && drawn.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 9)) cost += 14
          }
          if (cost < best.cost) best = { cost, curve, points }
        }
      }
    }
    drawn.push(...best.points.slice(3, -3))
    const [a, b, c, d] = best.curve
    const lengths = [0]
    best.points.forEach((p, k) => {
      if (k) lengths.push(lengths[k - 1] + Math.hypot(p[0] - best.points[k - 1][0], p[1] - best.points[k - 1][1]))
    })
    routes[i] = { curve: best.curve, points: best.points, lengths, d: `M${a} C${b} ${c} ${d}` }
  }
  return routes
}

// The point a given fraction of the way along a route, at an even pace.
export function along({ curve, lengths }, fraction) {
  const target = fraction * lengths[SAMPLES]
  let k = 1
  while (k < SAMPLES && lengths[k] < target) k++
  return pointAt(curve, (k - 1 + (target - lengths[k - 1]) / (lengths[k] - lengths[k - 1])) / SAMPLES)
}

// Finds the spot nearest the middle of a curve where a label covers no node.
export function labelSpot(route, text, nodes, width) {
  const half = text.length * 3.4 + 8
  for (const lift of [0, -16, 16, -30, 30, -44, 44]) {
    for (const k of [10, 8, 12, 6, 14, 4, 16]) {
      const x = Math.min(width - half, Math.max(half, route.points[k][0]))
      const y = route.points[k][1] + lift
      const clear = nodes.every((n) => Math.abs(x - n.x) > halfWidth(n) + half || Math.abs(y - n.y) > NODE_H / 2 + 12)
      if (clear && y > 12) return [x, y]
    }
  }
  return route.points[10]
}

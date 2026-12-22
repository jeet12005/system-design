import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons.jsx'
import { Node } from './Diagram.jsx'
import { along, prefersReducedMotion, routeEdges, useWidth } from './layout.js'

const NODES = [
  { id: 'users', kind: 'client', label: 'Users', col: 0, row: 1 },
  { id: 'lb', kind: 'load-balancer', label: 'Load balancer', col: 1, row: 1 },
  { id: 'a', kind: 'service', label: 'Server A', col: 2, row: 0 },
  { id: 'b', kind: 'service', label: 'Server B', col: 2, row: 1 },
  { id: 'c', kind: 'service', label: 'Server C', col: 2, row: 2 },
  { id: 'db', kind: 'sql-db', label: 'Database', col: 3, row: 1 },
]
const SERVERS = ['a', 'b', 'c']
const EDGES = [
  { from: 'users', to: 'lb' },
  ...SERVERS.map((s) => ({ from: 'lb', to: s })),
  ...SERVERS.map((s) => ({ from: s, to: 'db' })),
]
const PER_SECOND = 9
const SERVER_LIMIT = 5
const CHECK_EVERY = 1.6
const HOP = 0.75

export default function Hero() {
  const box = useRef()
  const dots = useRef()
  const width = useWidth(box)
  const [down, setDown] = useState({})
  const [known, setKnown] = useState({})
  const [paused, setPaused] = useState(prefersReducedMotion)
  const world = useRef({ time: 0, nextSend: 0, nextCheck: CHECK_EVERY, turn: 0, packets: [], accepted: { a: [], b: [], c: [] } })

  const narrow = width < 560
  const { nodes, routes } = useMemo(() => {
    const nodes = NODES.map((n) =>
      narrow
        ? { ...n, w: 112, x: (width * (n.row + 0.5)) / 3, y: 36 + n.col * 100 }
        : { ...n, x: (width * (n.col + 0.5)) / 4, y: 60 + n.row * 110 },
    )
    return { nodes, routes: width ? routeEdges(nodes, EDGES) : [] }
  }, [width, narrow])

  useLayoutEffect(() => {
    if (paused || !routes.length) return
    const w = world.current
    let frame
    let last = performance.now()
    const route = (from, to) => routes[EDGES.findIndex((e) => e.from === from && e.to === to)]

    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      w.time += dt
      if (w.time >= w.nextSend) {
        w.nextSend = w.time + 1 / PER_SECOND
        w.packets.push({ from: 'users', to: 'lb', at: 0 })
      }
      if (w.time >= w.nextCheck) {
        w.nextCheck = w.time + CHECK_EVERY
        setKnown(down)
      }
      for (const p of w.packets) {
        p.at += dt / (p.failed ? 0.6 : HOP)
        if (p.at < 1) continue
        if (p.failed || p.to === 'db') p.done = true
        else if (p.to === 'lb') {
          const pool = SERVERS.filter((s) => !known[s])
          if (pool.length) Object.assign(p, { from: 'lb', to: pool[w.turn++ % pool.length], at: 0 })
          else Object.assign(p, { failed: true, at: 0 })
        } else {
          const accepted = (w.accepted[p.to] = w.accepted[p.to].filter((t) => w.time - t < 1))
          if (down[p.to] || accepted.length >= SERVER_LIMIT) Object.assign(p, { failed: true, at: 0 })
          else {
            accepted.push(w.time)
            Object.assign(p, { from: p.to, to: 'db', at: 0 })
          }
        }
      }
      w.packets = w.packets.filter((p) => !p.done)
      ;[...dots.current.children].forEach((dot, i) => {
        const p = w.packets[i]
        dot.style.display = p ? '' : 'none'
        if (!p) return
        const [x, y] = along(route(p.from, p.to), p.failed ? 1 : p.at)
        dot.setAttribute('transform', `translate(${x} ${y + (p.failed ? p.at * 14 : 0)})`)
        dot.setAttribute('class', p.failed ? 'mini failed' : 'mini')
      })
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [paused, routes, down, known])

  const alive = SERVERS.filter((s) => !down[s]).length
  const unnoticed = SERVERS.some((s) => down[s] && !known[s])
  const returning = SERVERS.some((s) => !down[s] && known[s])
  const story = paused
    ? 'Paused. Press play to send traffic.'
    : unnoticed
      ? 'That server stopped answering. Requests sent to it fail until the next health check.'
      : returning
        ? 'It is back up. The load balancer will use it again after the next health check.'
        : [
            'No servers are left, so every request fails. Click one to bring it back.',
            'One server gets all the traffic and drops what it cannot handle.',
            'The health check caught it. Two servers now share the work.',
            'Three servers share the work evenly. Click one to take it down.',
          ][alive]

  return (
    <div className="hero-live">
      <div className="stage" ref={box} style={{ height: narrow ? 372 : 340 }}>
        <svg className="wires" aria-hidden="true">
          {routes.map((r, i) => (
            <path key={i} className={`edge ${known[EDGES[i].to] || known[EDGES[i].from] ? 'cut' : ''}`} d={r.d} />
          ))}
          <g ref={dots}>
            {Array.from({ length: 40 }, (_, i) => (
              <g key={i} style={{ display: 'none' }}>
                <circle r="4.5" />
                <path d="M-4 -4L4 4M4 -4L-4 4" />
              </g>
            ))}
          </g>
        </svg>
        {width > 0 &&
          nodes.map((n) =>
            SERVERS.includes(n.id) ? (
              <Node
                key={n.id}
                node={n}
                state={down[n.id] ? 'down' : alive === 1 ? 'warn' : undefined}
                className="calm"
                active={!paused && !down[n.id]}
                aria-pressed={!!down[n.id]}
                aria-label={`${n.label}, ${down[n.id] ? 'down. Bring it back' : 'running. Take it down'}`}
                onClick={() => setDown({ ...down, [n.id]: !down[n.id] })}
              >
                {(down[n.id] || alive === 1) && <small className="node-note">{down[n.id] ? 'down' : 'overloaded'}</small>}
              </Node>
            ) : (
              <Node key={n.id} node={n} className="calm" active={!paused && n.id === 'lb'} disabled />
            ),
          )}
      </div>
      <div className="hero-story">
        <button className="icon-button" onClick={() => setPaused(!paused)} aria-label={paused ? 'Play' : 'Pause'}>
          <Icon kind={paused ? 'play' : 'pause'} size={18} />
        </button>
        <p aria-live="polite">{story}</p>
      </div>
    </div>
  )
}

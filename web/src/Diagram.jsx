import { useLayoutEffect, useRef } from 'react'
import { Icon } from './icons.jsx'
import { along, prefersReducedMotion } from './layout.js'

export function Arrowheads() {
  return (
    <defs>
      <marker id="arrow" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M1 1l6 3-6 3" fill="none" stroke="context-stroke" strokeWidth="1.4" />
      </marker>
    </defs>
  )
}

export function Node({ node, state, active, children, className = '', style, ...rest }) {
  return (
    <button
      type="button"
      className={`node ${className}`}
      data-state={state}
      data-active={active || undefined}
      style={{ transform: `translate(${node.x}px, ${node.y}px) translate(-50%, -50%)`, width: node.w, ...style }}
      {...rest}
    >
      <Icon kind={node.kind} size={20} />
      <span className="node-label">{node.label}</span>
      {children}
    </button>
  )
}

// One message moving along a route. Filled going out, hollow coming back.
export function Packet({ route, reverse, blocked, paused, speed, onArrive }) {
  const dot = useRef()
  const trail = useRef()
  const progress = useRef(0)
  const latest = useRef()

  useLayoutEffect(() => {
    latest.current = { route, speed, onArrive }
    draw()
  })

  function draw() {
    const p = progress.current
    const eased = (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) ** 2) * (blocked ? 0.82 : 1)
    const [x, y] = along(latest.current.route, reverse ? 1 - eased : eased)
    dot.current.setAttribute('transform', `translate(${x} ${y})`)
    trail.current.setAttribute('stroke-dasharray', reverse ? `0 ${1 - eased} ${eased} 1` : `${eased} 1`)
    if (blocked && p === 1) dot.current.dataset.blocked = true
  }

  // Layout effect, so the frame is cancelled before the refs are cleared on unmount.
  useLayoutEffect(() => {
    if (paused || progress.current === 1) return
    let frame
    let last
    const duration = 550 + route.lengths.at(-1) * 2.2
    const tick = (now) => {
      const elapsed = prefersReducedMotion() ? Infinity : now - (last ?? now)
      last = now
      progress.current = Math.min(1, progress.current + (elapsed * latest.current.speed) / duration)
      draw()
      if (progress.current === 1) latest.current.onArrive()
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [paused])

  return (
    <>
      <path ref={trail} className="trail" d={route.d} pathLength="1" />
      <g ref={dot} className={reverse ? 'packet reply' : 'packet'}>
        <circle r="7" />
        <path className="packet-x" d="M-6 -6L6 6M6 -6L-6 6" />
      </g>
    </>
  )
}

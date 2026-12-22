import { useEffect, useMemo, useRef, useState } from 'react'
import { blocks } from './content.js'
import { Icon } from './icons.jsx'
import { Arrowheads } from './Diagram.jsx'
import { along, prefersReducedMotion, routeEdges, useWidth } from './layout.js'
import { sims, simulate } from './sims/index.js'

const TICKS_PER_SECOND = 5
const TRAVEL = 2.5 // ticks a dot spends on a link

export default function Sims({ id }) {
  const sim = sims.find((s) => s.id === id)
  if (sim) return <Player key={id} sim={sim} />
  return (
    <>
      <h1>Simulations</h1>
      <p className="lead">Each one is a small running system. Change its settings, break parts of it, and watch what happens.</p>
      {id && <p>There is no simulation called "{id}".</p>}
      <ul className="sim-list">
        {sims.map((s) => (
          <li key={s.id}><a href={`#/sims/${s.id}`}><strong>{s.title}</strong><span className="summary">{s.summary}</span></a></li>
        ))}
      </ul>
    </>
  )
}

// Columns follow how far a node is from where traffic enters.
function arrange(run, width) {
  const depth = {}
  const entries = run.nodes.filter((n) => !run.links.some((l) => l.to === n.id))
  let layer = (entries.length ? entries : run.nodes.slice(0, 1)).map((n) => n.id)
  for (let d = 0; layer.length; d++) {
    layer.forEach((id) => (depth[id] = d))
    layer = [...new Set(run.links.filter((l) => layer.includes(l.from) && depth[l.to] === undefined).map((l) => l.to))]
  }
  const columns = []
  for (const n of run.nodes) (columns[depth[n.id] ?? 0] ??= []).push(n)
  const tallest = Math.max(...columns.map((c) => c.length))
  const nodeW = width < 560 ? 136 : 172
  const total = Math.max(width, columns.length * (nodeW + 48))
  const cell = Math.min(340, total / columns.length)
  const rowH = tallest > 4 ? 82 : 104
  const height = tallest * rowH + 48
  const left = (total - cell * columns.length) / 2
  return {
    width: total,
    height,
    nodes: columns.flatMap((column, c) =>
      column.map((n, r) => ({
        ...n,
        w: nodeW,
        x: left + cell * (c + 0.5),
        y: height / 2 + (r - (column.length - 1) / 2) * rowH,
      })),
    ),
  }
}

const withUnit = (value, unit) => {
  const text = value.toLocaleString('en-US', { maximumFractionDigits: 1 })
  if (value === 1) unit = unit.replace(/s$/, '')
  return unit === '%' || unit === 'x' ? text + unit : `${text} ${unit}`
}

function Player({ sim }) {
  const [params, setParams] = useState(() => Object.fromEntries(sim.params.map((p) => [p.id, p.default])))
  const [events, setEvents] = useState([])
  const [tick, setTick] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [hover, setHover] = useState(null)
  const time = useRef(0)
  const scroller = useRef()
  const dots = useRef()
  const charts = useRef()
  const width = useWidth(scroller)

  const run = useMemo(() => simulate(sim, params, events), [sim, params, events])
  const plan = useMemo(() => arrange(run, width), [run, width])
  const routes = useMemo(() => routeEdges(plan.nodes, run.links), [plan])
  const end = run.frames.length - 1
  const perDot = useMemo(
    () => Math.max(1, Math.ceil(Math.max(...run.frames.flatMap((f) => Object.values(f.links))) / 8)),
    [run],
  )

  // Dots depend only on the time, so scrubbing backward shows exactly what was there.
  function draw() {
    const pool = dots.current?.children
    if (!pool) return
    let used = 0
    for (let t = Math.max(0, Math.floor(time.current - TRAVEL)); t <= time.current; t++) {
      run.links.forEach((l, i) => {
        const count = Math.ceil((run.frames[t].links[`${l.from}>${l.to}`] ?? 0) / perDot)
        for (let k = 0; k < count && used < pool.length; k++) {
          const p = (time.current - t - k / count) / TRAVEL
          if (p < 0 || p > 1) continue
          const [x, y] = along(routes[i], p)
          pool[used].setAttribute('transform', `translate(${x} ${y})`)
          pool[used++].style.display = ''
        }
      })
    }
    for (; used < pool.length; used++) pool[used].style.display = 'none'
    charts.current?.style.setProperty('--played', time.current / end)
  }
  useEffect(draw)

  useEffect(() => {
    if (!playing) return
    let frame
    let last = performance.now()
    const loop = (now) => {
      time.current = Math.min(end, time.current + (Math.min(100, Math.max(0, now - last)) / 1000) * TICKS_PER_SECOND * speed)
      last = now
      if (!prefersReducedMotion()) draw()
      setTick(Math.floor(time.current))
      if (time.current >= end) setPlaying(false)
      else frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [playing, run, routes, speed])

  function seek(t) {
    time.current = Math.max(0, Math.min(end, t))
    setTick(time.current)
  }

  function stepTo(t) {
    setPlaying(false)
    seek(t)
  }

  function toggle() {
    if (!playing && tick >= end) seek(0)
    setPlaying(!playing)
  }

  function act(type, target) {
    setEvents([...events, { t: tick, type, target }])
    setPlaying(true)
  }

  const name = (id) => run.nodes.find((n) => n.id === id).label
  const frame = run.frames[tick]
  // The simulation reports spare nodes as down, but they have not failed.
  const stateOf = (id) => (frame.nodes[id].text === 'not in use' ? 'idle' : frame.nodes[id].state)
  const note = run.frames.slice(0, tick + 1).findLast((f) => f.note)
  const lesson = blocks.filter((b) => b.simulation === sim.id)

  return (
    <div className="sim">
      <a className="up" href="#/sims">All simulations</a>
      <h1>{sim.title}</h1>
      <p className="lead">{sim.summary}</p>

      <div className="sim-grid">
        <div className="sim-main">
          <div className="scroller" ref={scroller}>
            {width > 0 && (
              <div className="stage" style={{ width: plan.width, height: plan.height }}>
                <svg className="wires" aria-hidden="true">
                  <Arrowheads />
                  {routes.map((r, i) => {
                    const { from, to } = run.links[i]
                    const ends = [stateOf(from), stateOf(to)]
                    const look = ends.includes('down') ? 'cut' : ends.includes('idle') ? 'idle' : ''
                    return <path key={i} className={`edge ${look}`} d={r.d} markerEnd="url(#arrow)" />
                  })}
                  <g ref={dots} className="mini">
                    {Array.from({ length: 160 }, (_, i) => <circle key={i} r="4" style={{ display: 'none' }} />)}
                  </g>
                </svg>
                {plan.nodes.map((n) => {
                  const { load, text } = frame.nodes[n.id]
                  const state = stateOf(n.id)
                  return (
                    <div
                      key={n.id}
                      className="node sim-node calm"
                      data-state={state}
                      data-active={(playing && load > 0 && state !== 'down') || undefined}
                      style={{ width: n.w, transform: `translate(${n.x}px, ${n.y}px) translate(-50%, -50%)` }}
                    >
                      <span className="fill" style={{ transform: `scaleX(${load})` }} />
                      <Icon kind={n.kind} />
                      <span className="node-label">{n.label}<small>{text}</small></span>
                      {['warn', 'down'].includes(state) && <span className="state-mark"><Icon kind={state === 'down' ? 'cross' : 'alert'} size={13} /></span>}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          <p className="sim-note" aria-live="polite">{note && `Tick ${note.t}: ${note.note}`}</p>

          <div className="controls">
            <button className="icon-button" onClick={() => stepTo(tick - 1)} disabled={tick === 0} aria-label="Back one tick"><Icon kind="back" size={18} /></button>
            <button className="icon-button big" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
              <Icon kind={playing ? 'pause' : tick >= end ? 'restart' : 'play'} />
            </button>
            <button className="icon-button" onClick={() => stepTo(tick + 1)} disabled={tick >= end} aria-label="Forward one tick"><Icon kind="forward" size={18} /></button>
            <input
              type="range"
              min="0"
              max={end}
              value={tick}
              aria-label="Time"
              aria-valuetext={`Tick ${tick} of ${end}`}
              onChange={(e) => stepTo(+e.target.value)}
            />
            <strong className="tick">Tick {tick}</strong>
            <div className="choices" role="group" aria-label="Speed">
              {[0.5, 1, 2].map((s) => <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}x</button>)}
            </div>
          </div>
          <p className="muted">
            {perDot === 1 ? 'Each dot is one request or message.' : `Each dot is up to ${perDot} requests or messages.`} The shaded part of a box is how loaded it is.
          </p>
        </div>

        <div className="dials">
          {sim.actions.length > 0 && (
            <section>
              <h2>Do something</h2>
              {sim.actions.map((a) => (
                <div key={a.type} className="field">
                  <span>{a.label}</span>
                  <div className="targets">
                    {a.targets.map((target) => (
                      <button
                        key={target}
                        className="button small"
                        disabled={tick >= end}
                        aria-label={`${a.label}: ${name(target)}`}
                        onClick={() => act(a.type, target)}
                      >
                        {name(target)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {events.length > 0 && (
                <p className="muted">
                  {events.map((e, i) => (
                    <span key={i} className="event">Tick {e.t}: {sim.actions.find((a) => a.type === e.type).label}, {name(e.target)}</span>
                  ))}
                  <button className="link-button" onClick={() => setEvents([])}>Undo all of these</button>
                </p>
              )}
            </section>
          )}
          <section>
            <h2>Settings</h2>
            {sim.params.map((p) =>
              p.type === 'select' ? (
                <label key={p.id} className="field">
                  <span>{p.label}</span>
                  <select value={params[p.id]} onChange={(e) => setParams({ ...params, [p.id]: e.target.value })}>
                    {p.options.map((o) => <option key={o}>{o}</option>)}
                  </select>
                </label>
              ) : (
                <label key={p.id} className="field">
                  <span>{p.label} <output>{params[p.id]}</output></span>
                  <input
                    type="range"
                    min={p.min}
                    max={p.max}
                    step={p.step}
                    value={params[p.id]}
                    onChange={(e) => setParams({ ...params, [p.id]: +e.target.value })}
                  />
                </label>
              ),
            )}
          </section>
        </div>
      </div>

      <div className="charts" ref={charts} onPointerLeave={() => setHover(null)}>
        {sim.metrics.map((m) => (
          <Chart
            key={m.id}
            metric={m}
            values={run.frames.map((f) => f.metrics[m.id])}
            tick={tick}
            hover={hover !== null && hover <= tick ? hover : null}
            setHover={setHover}
            events={events}
          />
        ))}
      </div>

      <section className="try">
        <h2>Things to try</h2>
        <ol>{sim.tryThis.map((x) => <li key={x}>{x}</li>)}</ol>
        {lesson.map((b) => <p key={b.id}><a href={`#/blocks/${b.id}`}>Read about it: {b.title}</a></p>)}
      </section>
    </div>
  )
}

const W = 300
const H = 96

function Chart({ metric, values, tick, hover, setHover, events }) {
  const top = Math.max(...values)
  const power = 10 ** Math.floor(Math.log10(top))
  const max = top > 0 ? [1, 2, 2.5, 5, 10].find((n) => n * power >= top) * power : 1
  const x = (t) => (t / (values.length - 1)) * W
  const y = (v) => H - (v / max) * H
  const line = values.map((v, t) => `${x(t)} ${y(v)}`).join('L')
  const at = hover ?? tick

  return (
    <figure className="chart">
      <figcaption>
        {metric.label}
        <strong>{withUnit(values[at], metric.unit)}{hover !== null && <span className="muted"> at tick {hover}</span>}</strong>
      </figcaption>
      <div className="plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={`${metric.label}: ${withUnit(values[tick], metric.unit)} at tick ${tick}`}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            setHover(Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (values.length - 1))))
          }}
        >
          {[0, 0.5, 1].map((g) => <path key={g} className="grid" d={`M0 ${H * g}H${W}`} />)}
          {events.map((e, i) => <path key={i} className="event-line" d={`M${x(e.t)} 0V${H}`} />)}
          <g className="played" style={{ clipPath: 'inset(-4px calc((1 - var(--played)) * 100%) -4px 0) view-box' }}>
            <path className="area" d={`M0 ${H}L${line}L${W} ${H}Z`} />
            <path className="series" d={`M${line}`} />
          </g>
          {hover !== null && <path className="crosshair" d={`M${x(hover)} 0V${H}`} />}
        </svg>
        <span className="point" style={{ left: `${(x(at) / W) * 100}%`, top: `${(y(values[at]) / H) * 100}%` }} />
        <span className="y-max muted">{max.toLocaleString('en-US')}</span>
        <span className="y-min muted">0</span>
      </div>
    </figure>
  )
}

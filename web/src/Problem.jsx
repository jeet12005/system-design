import { useEffect, useMemo, useRef, useState } from 'react'
import { blocks, KIND_NAMES } from './content.js'
import { mark } from './storage.js'
import { Icon } from './icons.jsx'
import { Arrowheads, Node, Packet } from './Diagram.jsx'
import { labelSpot, placeOnGrid, prefersReducedMotion, routeEdges, useWidth } from './layout.js'

const joins = (edge, a, b) => (edge.from === a && edge.to === b) || (edge.from === b && edge.to === a)

export default function Problem({ problem }) {
  const scroller = useRef()
  const drawer = useRef()
  const width = useWidth(scroller)
  const [flow, setFlow] = useState(problem.flows[0])
  const [step, setStep] = useState(-1)
  const [run, setRun] = useState(0)
  const [mode, setMode] = useState('pause') // play, step (stop after this one), or pause
  const [arrived, setArrived] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [selected, setSelected] = useState(null)
  const [hovered, setHovered] = useState(null)
  const [down, setDown] = useState(null)

  const grid = useMemo(() => placeOnGrid(problem.nodes, width), [problem, width])
  const routes = useMemo(() => routeEdges(grid.nodes, problem.edges), [grid, problem])
  const byId = Object.fromEntries(problem.nodes.map((n) => [n.id, n]))
  const edgeOf = (s) => problem.edges.findIndex((e) => joins(e, s.from, s.to))

  const now = flow.steps[step]
  const last = flow.steps.length - 1
  const edge = now ? edgeOf(now) : -1
  const stuck = now && down && (now.from === down || now.to === down)
  const active = now && (arrived ? (now.to === down ? null : now.to) : now.from)
  const inFlow = new Set(flow.steps.flatMap((s) => [s.from, s.to]))
  const used = new Set(flow.steps.slice(0, Math.max(0, step)).map(edgeOf))

  function go(next, nextMode) {
    setStep(next)
    setArrived(false)
    setRun((r) => r + 1)
    setMode(nextMode)
  }

  function play() {
    if (mode === 'play') setMode('pause')
    else if (step === -1 || (step === last && arrived)) go(0, 'play')
    else if (stuck && arrived) go(step + 1, 'play')
    else setMode('play')
  }

  const forward = () => step < last && go(step + 1, 'step')
  const back = () => step > 0 && go(step - 1, 'step')

  function arrive() {
    setArrived(true)
    if (stuck || step === last) setMode('pause')
    else if (mode === 'step') setMode('pause')
    if (step === last) mark('explored', problem.id)
  }

  useEffect(() => {
    if (mode !== 'play' || !arrived) return
    const timer = setTimeout(() => go(step + 1, 'play'), (900 + now.text.length * 28) / speed)
    return () => clearTimeout(timer)
  }, [mode, arrived, step, speed])

  // A step out of a dead part never starts, so it counts as finished right away.
  useEffect(() => {
    if (now && !arrived && now.from === down) arrive()
  }, [run, down])

  useEffect(() => {
    const el = scroller.current
    if (edge < 0 || el.scrollWidth <= el.clientWidth) return
    const [x] = routes[edge].points[10]
    el.scrollTo({ left: x - el.clientWidth / 2, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [run])

  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowRight') forward()
      else if (e.key === 'ArrowLeft') back()
      else if (e.key === ' ' && !e.target.closest('button, a, summary')) play()
      else if (e.key === 'Escape' && selected) close()
      else return
      e.preventDefault()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  useEffect(() => {
    if (selected) drawer.current.focus({ preventScroll: true })
  }, [selected])

  function open(id) {
    setSelected(id)
    setMode('pause')
  }

  function close() {
    setSelected(null)
    document.getElementById(`node-${selected}`)?.focus({ preventScroll: true })
  }

  const labelled = problem.edges
    .map((e, i) => i)
    .filter((i) => {
      const focus = hovered ?? (edge < 0 ? selected : null)
      return i === edge || (focus && [problem.edges[i].from, problem.edges[i].to].includes(focus))
    })
  const node = byId[selected]

  return (
    <div className={node ? 'problem with-drawer' : 'problem'}>
      <div className="title-row">
        <div>
          <h1>{problem.title}</h1>
          <p className="lead">{problem.summary}</p>
        </div>
        <a className="button primary" href={`#/problems/${problem.id}/practice`}>Build it yourself</a>
      </div>

      <div className="choices flows" role="group" aria-label="Flow">
        {problem.flows.map((f) => (
          <button
            key={f.id}
            aria-pressed={f === flow}
            onClick={() => {
              setFlow(f)
              go(0, 'play')
            }}
          >
            {f.title}
          </button>
        ))}
      </div>

      <div className="scroller" ref={scroller}>
        <div className="stage" style={{ width: grid.width, height: grid.height }}>
          <svg className="wires" aria-hidden="true">
            <Arrowheads />
            {width > 0 && routes.map((r, i) => {
              const e = problem.edges[i]
              const cut = down === e.from || down === e.to
              return (
                <path
                  key={i}
                  d={r.d}
                  markerEnd="url(#arrow)"
                  className={`edge ${used.has(i) ? 'used' : ''} ${cut ? 'cut' : ''} ${labelled.includes(i) && i !== edge ? 'used' : ''}`}
                />
              )
            })}
            {width > 0 && now && now.from !== down && (
              <Packet
                key={run}
                route={routes[edge]}
                reverse={problem.edges[edge].from !== now.from}
                blocked={now.to === down}
                paused={mode === 'pause'}
                speed={speed}
                onArrive={arrive}
              />
            )}
          </svg>
          {width > 0 && [...grid.nodes].sort((a, b) => a.col - b.col || a.row - b.row).map((n) => (
            <Node
              key={n.id}
              id={`node-${n.id}`}
              node={n}
              className={`${now && !inFlow.has(n.id) ? 'aside' : ''} ${selected === n.id ? 'selected' : ''}`}
              state={down === n.id ? 'down' : undefined}
              active={active === n.id}
              aria-label={`${n.label}, ${KIND_NAMES[n.kind]}${down === n.id ? ', down' : ''}. Show details`}
              onClick={() => open(n.id)}
              onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered(n.id)}
              onPointerLeave={() => setHovered(null)}
            >
              {down === n.id && <small className="node-note">down</small>}
            </Node>
          ))}
          <svg className="wires labels" aria-hidden="true">
            {width > 0 && labelled.map((i) => {
              const text = problem.edges[i].label
              const [x, y] = labelSpot(routes[i], text, grid.nodes, grid.width)
              return (
                <text key={i} x={x} y={y} className={i === edge ? 'edge-label now' : 'edge-label'}>{text}</text>
              )
            })}
          </svg>
        </div>
      </div>

      <div className="player">
        <div className="now">
          <div className="controls">
            <button className="icon-button" onClick={back} disabled={step < 1} aria-label="Previous step"><Icon kind="back" size={18} /></button>
            <button className="icon-button big" onClick={play} aria-label={mode === 'play' ? 'Pause' : 'Play'}>
              <Icon kind={mode === 'play' ? 'pause' : step === last && arrived ? 'restart' : 'play'} />
            </button>
            <button className="icon-button" onClick={forward} disabled={step === last} aria-label="Next step"><Icon kind="forward" size={18} /></button>
            <div className="choices" role="group" aria-label="Speed">
              {[0.5, 1, 2].map((s) => (
                <button key={s} aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s}x</button>
              ))}
            </div>
          </div>
          <div className="step-text" aria-live="polite">
            {now ? (
              <>
                <p className="muted">
                  {byId[now.from].label} to {byId[now.to].label}
                  {down && (
                    <> · <button className="link-button" onClick={() => setDown(null)}>Bring {byId[down].label} back</button></>
                  )}
                </p>
                {stuck && arrived ? (
                  <p className="now-text"><strong className="bad"><Icon kind="cross" size={16} /> {byId[down].label} is down.</strong> {byId[down].fails}</p>
                ) : (
                  <p className="now-text">{now.text}</p>
                )}
              </>
            ) : (
              <>
                <p className="muted">Filled dots are requests going out. Hollow dots are replies coming back.</p>
                <p className="now-text">Press play to follow a request, or click any part to see what it does.</p>
              </>
            )}
          </div>
        </div>
        <ol className="steps">
          {flow.steps.map((s, i) => (
            <li key={i}>
              <button aria-current={i === step ? 'step' : undefined} className={i < step ? 'past' : ''} onClick={() => go(i, 'step')}>
                {s.text}
              </button>
            </li>
          ))}
        </ol>
      </div>

      {node && (
        <aside className="drawer" ref={drawer} tabIndex={-1} aria-label={`${node.label} details`}>
          <div className="drawer-head">
            <span data-active className="drawer-icon" key={node.id}><Icon kind={node.kind} size={40} /></span>
            <button className="icon-button" onClick={close} aria-label="Close details"><Icon kind="cross" size={16} /></button>
          </div>
          <h2>{node.label}</h2>
          <p className="muted">{KIND_NAMES[node.kind]}</p>
          <h3>What it does</h3>
          <p>{node.what}</p>
          <h3>Why it is here</h3>
          <p>{node.why}</p>
          <h3>How it fails</h3>
          <p>{node.fails}</p>
          <button className="button" aria-pressed={down === node.id} onClick={() => setDown(down === node.id ? null : node.id)}>
            {down === node.id ? 'Bring it back' : 'Take it down'}
          </button>
          <h3>Alternatives</h3>
          <dl>
            {node.alternatives.map((a) => (
              <div key={a.name}><dt>{a.name}</dt><dd>{a.tradeoff}</dd></div>
            ))}
          </dl>
          <h3>Connections</h3>
          <ul className="plain">
            {problem.edges.filter((e) => e.from === node.id || e.to === node.id).map((e) => {
              const other = byId[e.from === node.id ? e.to : e.from]
              return (
                <li key={other.id}>
                  {e.from === node.id ? 'To' : 'From'} <button className="link-button" onClick={() => open(other.id)}>{other.label}</button>: {e.label}
                </li>
              )
            })}
          </ul>
          {blocks.some((b) => b.kinds.includes(node.kind)) && (
            <>
              <h3>Learn the building block</h3>
              <ul className="plain">
                {blocks.filter((b) => b.kinds.includes(node.kind)).map((b) => (
                  <li key={b.id}><a href={`#/blocks/${b.id}`}>{b.title}</a></li>
                ))}
              </ul>
            </>
          )}
        </aside>
      )}

      <Lesson problem={problem} />
    </div>
  )
}

function Lesson({ problem: p }) {
  return (
    <div className="lesson">
      <section>
        <h2>Requirements</h2>
        <div className="two">
          <div><h3>What it must do</h3><ul>{p.requirements.functional.map((r) => <li key={r}>{r}</li>)}</ul></div>
          <div><h3>How well it must do it</h3><ul>{p.requirements.nonFunctional.map((r) => <li key={r}>{r}</li>)}</ul></div>
        </div>
      </section>
      <section>
        <h2>Estimates</h2>
        <dl className="estimates">
          {p.estimates.map((e) => (
            <div key={e.label}><dt>{e.label}</dt><dd><strong>{e.value}</strong><span className="muted">{e.how}</span></dd></div>
          ))}
        </dl>
      </section>
      <section>
        <h2>API</h2>
        <dl className="api">
          {p.api.map((a) => (
            <div key={a.method + a.path}><dt><code><b>{a.method}</b> {a.path}</code></dt><dd>{a.does}</dd></div>
          ))}
        </dl>
      </section>
      <section>
        <h2>Data model</h2>
        <div className="two">
          {p.dataModel.map((t) => (
            <div key={t.name}>
              <h3><code>{t.name}</code></h3>
              <ul className="fields">{t.fields.map((f) => <li key={f}><code>{f}</code></li>)}</ul>
              <p className="muted">{t.note}</p>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h2>Deep dives</h2>
        <div>{p.deepDives.map((d) => <div key={d.title} className="dive"><h3>{d.title}</h3><p>{d.body}</p></div>)}</div>
      </section>
      <section>
        <h2>Tradeoffs</h2>
        <dl>
          {p.tradeoffs.map((t) => (
            <div key={t.choice}><dt>{t.choice} <span className="muted">instead of</span> {t.instead}</dt><dd>{t.because}</dd></div>
          ))}
        </dl>
      </section>
      <section>
        <h2>Terms</h2>
        <dl>{p.terms.map((t) => <div key={t.term}><dt>{t.term}</dt><dd>{t.meaning}</dd></div>)}</dl>
      </section>
      <section>
        <h2>Sources</h2>
        <ul className="plain">{p.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
      </section>
      <section>
        <h2>Your turn</h2>
        <div>
          <p>{p.practice.prompt}</p>
          <a className="button primary" href={`#/problems/${p.id}/practice`}>Build it yourself</a>
        </div>
      </section>
    </div>
  )
}

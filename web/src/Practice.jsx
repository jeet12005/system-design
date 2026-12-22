import { useEffect, useMemo, useRef, useState } from 'react'
import { KIND_NAMES } from './content.js'
import { grade } from './grade.js'
import { load, mark, save } from './storage.js'
import { Icon } from './icons.jsx'
import { Node, Packet } from './Diagram.jsx'
import { NODE_H, NODE_W, placeOnGrid, routeEdges, useWidth } from './layout.js'

const MIN_WIDTH = 860
const MIN_HEIGHT = 560

function shuffle(list) {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

const joined = ([a, b], [c, d]) => (a === c && b === d) || (a === d && b === c)

export default function Practice({ problem }) {
  const storageKey = `sd:practice:${problem.id}`
  const pieces = useMemo(
    () => Object.fromEntries([...problem.nodes, ...problem.practice.distractors].map((n) => [n.id, n])),
    [problem],
  )
  const fresh = () => ({ order: shuffle(Object.keys(pieces)), at: {}, links: [], hints: 0 })
  const [work, setWork] = useState(() => {
    const saved = load(storageKey, null)
    // Lessons can change between visits, so saved work only counts if the pieces still match.
    const matches = saved && saved.order.length === Object.keys(pieces).length && saved.order.every((id) => pieces[id])
    return matches ? saved : fresh()
  })
  const [drag, setDrag] = useState(null) // {type: 'new' | 'move' | 'link', id, x, y, dx, dy, moved}
  const [selected, setSelected] = useState(null) // piece id, or [a, b] for a connection
  const [linking, setLinking] = useState(null)
  const [result, setResult] = useState(null)
  const [showKey, setShowKey] = useState(false)
  const [message, setMessage] = useState('')
  const [tour, setTour] = useState(-1)
  const [confirming, setConfirming] = useState(false)

  const scroller = useRef()
  const canvas = useRef()
  const results = useRef()
  const dragged = useRef(false)
  const width = useWidth(scroller)

  const key = useMemo(() => placeOnGrid(problem.nodes, Math.max(width, MIN_WIDTH)), [problem, width])
  const placed = Object.keys(work.at)
  const size = {
    width: Math.max(width, MIN_WIDTH, showKey ? key.width : 0, ...placed.map((id) => work.at[id].x + NODE_W / 2 + 12)),
    height: Math.max(MIN_HEIGHT, showKey ? key.height : 0),
  }

  useEffect(() => save(storageKey, work), [work])
  useEffect(() => {
    if (result) results.current.scrollIntoView({ block: 'nearest' })
  }, [result])

  function edit(change) {
    setWork((w) => ({ ...w, ...change(w) }))
    setResult(null)
    setTour(-1)
  }

  const clamp = (x, y) => ({
    x: Math.min(size.width - NODE_W / 2 - 4, Math.max(NODE_W / 2 + 4, x)),
    y: Math.min(size.height - NODE_H / 2 - 4, Math.max(NODE_H / 2 + 4, y)),
  })

  function place(id, x, y) {
    edit((w) => ({ at: { ...w.at, [id]: clamp(x, y) } }))
    setSelected(id)
    setMessage(`${pieces[id].label} placed.`)
  }

  function placeAnywhere(id) {
    const step = NODE_W + 40
    const startX = scroller.current.scrollLeft + NODE_W / 2 + 24
    const perRow = Math.max(1, Math.floor((width - 24) / step))
    for (let i = 0; ; i++) {
      const x = startX + (i % perRow) * step
      const y = 60 + Math.floor(i / perRow) * 96
      const free = placed.every((p) => Math.abs(work.at[p].x - x) >= NODE_W || Math.abs(work.at[p].y - y) >= NODE_H + 8)
      if (free || y > size.height) return place(id, x, y)
    }
  }

  function connect(a, b) {
    setLinking(null)
    if (a === b) return
    if (work.links.some((l) => joined(l, [a, b]))) return setMessage('Those two are already connected.')
    edit((w) => ({ links: [...w.links, [a, b]] }))
    setMessage(`Connected ${pieces[a].label} and ${pieces[b].label}.`)
  }

  function remove() {
    if (Array.isArray(selected)) {
      edit((w) => ({ links: w.links.filter((l) => !joined(l, selected)) }))
      setMessage('Connection removed.')
    } else {
      edit((w) => {
        const { [selected]: _, ...at } = w.at
        return { at, links: w.links.filter((l) => !l.includes(selected)) }
      })
      setMessage(`${pieces[selected].label} went back to the list.`)
    }
    setSelected(null)
    setLinking(null)
    canvas.current.focus({ preventScroll: true })
  }

  const toCanvas = (e) => {
    const box = canvas.current.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  function startDrag(e, type, id) {
    dragged.current = false
    if (e.button !== 0 || showKey) return
    const p = toCanvas(e)
    const from = type === 'move' ? work.at[id] : p
    // A touch captures its target, which would hide what the finger is over.
    e.target.releasePointerCapture?.(e.pointerId)
    setDrag({ type, id, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, dx: from.x - p.x, dy: from.y - p.y })
  }

  useEffect(() => {
    if (!drag) return
    const move = (e) => {
      if (!dragged.current && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5) return
      dragged.current = true
      if (drag.type === 'move') {
        const p = toCanvas(e)
        edit((w) => ({ at: { ...w.at, [drag.id]: clamp(p.x + drag.dx, p.y + drag.dy) } }))
      }
      setDrag({ ...drag, x: e.clientX, y: e.clientY, moved: true })
    }
    const up = (e) => {
      setDrag(null)
      if (!dragged.current) return
      setTimeout(() => (dragged.current = false)) // after the click that follows a drag
      const under = document.elementFromPoint(e.clientX, e.clientY)
      if (drag.type === 'new' && scroller.current.contains(under)) {
        const p = toCanvas(e)
        place(drag.id, p.x, p.y)
      }
      if (drag.type === 'link') {
        const target = under?.closest('[data-piece]')
        if (target) connect(drag.id, target.dataset.piece)
      }
    }
    const cancel = () => setDrag(null)
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', cancel)
    return () => {
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', cancel)
    }
  })

  function clickPiece(id) {
    if (dragged.current || showKey) return
    if (linking) connect(linking, id)
    else setSelected(id)
  }

  function onKeyDown(e) {
    if (showKey) return
    const id = typeof selected === 'string' ? selected : null
    const move = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[e.key]
    if (e.key === 'Escape') {
      setLinking(null)
      setSelected(null)
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) remove()
    else if (id && !linking && e.key.toLowerCase() === 'c' && !e.metaKey && !e.ctrlKey) setLinking(id)
    else if (id && move) edit((w) => ({ at: { ...w.at, [id]: clamp(w.at[id].x + move[0], w.at[id].y + move[1]) } }))
    else return
    e.preventDefault()
  }

  function check() {
    const graded = grade(problem, placed, work.links)
    setResult(graded)
    setSelected(null)
    setLinking(null)
    if (graded.solved) mark('solved', problem.id)
  }

  function reset() {
    setWork(fresh())
    setResult(null)
    setShowKey(false)
    setSelected(null)
    setLinking(null)
    setTour(-1)
    setConfirming(false)
    setMessage('Canvas cleared.')
  }

  // In key view the user's own pieces slide to where the key has them.
  const { shown, links } = useMemo(() => {
    if (!showKey) {
      return { shown: placed.map((id) => ({ ...pieces[id], ...work.at[id] })), links: work.links.map((pair) => ({ pair })) }
    }
    const extras = problem.practice.distractors.filter((d) => work.at[d.id]).map((d) => ({ ...d, ...work.at[d.id], extra: true }))
    return {
      shown: [...key.nodes.map((n) => ({ ...n, missed: !work.at[n.id] })), ...extras],
      links: problem.edges.map((e) => ({
        pair: [e.from, e.to],
        missed: !work.links.some((l) => joined(l, [e.from, e.to])),
      })),
    }
  }, [showKey, work, key])
  const routes = useMemo(() => {
    const nodes = shown.filter((n) => !n.extra)
    return routeEdges(nodes, links.map(({ pair: [from, to] }) => ({ from, to })))
  }, [shown, links])

  const label = (id) => pieces[id].label
  const steps = problem.flows[0].steps.filter((s) => work.links.some((l) => joined(l, [s.from, s.to])))
  const step = steps[tour]
  const stepLink = step && work.links.findIndex((l) => joined(l, [step.from, step.to]))

  const pieceMark = (n) => {
    if (showKey) return n.missed ? 'missed' : undefined
    if (!result) return undefined
    return result.wrong.some((d) => d.id === n.id) ? 'wrong' : 'right'
  }
  const wires = canvas.current?.getBoundingClientRect()

  return (
    <div className="practice">
      <div className="title-row">
        <div>
          <h1>Build it: {problem.title}</h1>
          <p className="lead">{problem.practice.prompt}</p>
        </div>
        <a className="button" href={`#/problems/${problem.id}`}>Back to the lesson</a>
      </div>
      <details className="needs" open={innerWidth > 700}>
        <summary>Requirements</summary>
        <ul className="two">
          {[...problem.requirements.functional, ...problem.requirements.nonFunctional].map((r) => <li key={r}>{r}</li>)}
        </ul>
      </details>

      <div className="workbench">
        <section className="palette" aria-label="Pieces">
          <h2>Pieces</h2>
          <p className="muted">Not all of them belong.</p>
          <ul>
            {work.order.filter((id) => !work.at[id]).map((id) => (
              <li key={id}>
                <button
                  className={drag?.moved && drag.id === id ? 'piece lifted' : 'piece'}
                  disabled={showKey}
                  onPointerDown={(e) => startDrag(e, 'new', id)}
                  onClick={() => !dragged.current && placeAnywhere(id)}
                >
                  <Icon kind={pieces[id].kind} />
                  {label(id)}
                </button>
              </li>
            ))}
          </ul>
          {placed.length === work.order.length && <p>You placed everything.</p>}
        </section>

        <div>
          <div className="bench-bar">
            <div className="choices" role="group" aria-label="View">
              <button aria-pressed={!showKey} onClick={() => setShowKey(false)}>My design</button>
              <button
                aria-pressed={showKey}
                onClick={() => {
                  setShowKey(true)
                  setSelected(null)
                  setLinking(null)
                  setTour(-1)
                }}
              >
                Show the key
              </button>
            </div>
            <div className="selection">
              <span role="status">
                {showKey
                  ? 'Solid parts are ones you had. Dashed parts are ones you did not.'
                  : linking
                    ? `Pick the piece to connect to ${label(linking)}.`
                    : Array.isArray(selected)
                      ? `${label(selected[0])} to ${label(selected[1])}`
                      : selected
                        ? label(selected)
                        : message}
              </span>
              {linking && <button className="button small" onClick={() => setLinking(null)}>Cancel</button>}
              {!linking && typeof selected === 'string' && selected && (
                <button className="button small" onClick={() => setLinking(selected)}>Connect</button>
              )}
              {!linking && selected && <button className="button small" onClick={remove}>Remove</button>}
            </div>
          </div>

          <div className="scroller bench" ref={scroller}>
            <div
              className={`stage canvas ${showKey ? 'key-view' : ''} ${linking || drag?.type === 'link' ? 'linking' : ''}`}
              ref={canvas}
              style={size}
              tabIndex={-1}
              role="group"
              aria-label="Canvas"
              onKeyDown={onKeyDown}
              onPointerDown={(e) => {
                if (e.target === canvas.current || e.target.classList.contains('wires')) {
                  setSelected(null)
                  setLinking(null)
                }
              }}
            >
              <svg className="wires">
                {routes.map((r, i) => {
                  const { pair, missed } = links[i]
                  const status = !showKey && result?.edges[i]?.status
                  const picked = Array.isArray(selected) && joined(selected, pair)
                  const [x, y] = r.points[10]
                  const pick = () => setSelected(pair)
                  return (
                    <g
                      key={(showKey ? 'key ' : '') + pair.join(' ')}
                      className={`link ${picked ? 'picked' : ''} ${status || ''} ${missed ? 'missed' : ''}`}
                      {...(!showKey && {
                        tabIndex: 0,
                        role: 'button',
                        'aria-label': `Connection from ${label(pair[0])} to ${label(pair[1])}${status ? `, ${status}` : ''}`,
                        onClick: pick,
                        onFocus: pick,
                      })}
                    >
                      <path className="hit" d={r.d} />
                      <path className="edge" d={r.d} pathLength={missed || status === 'wrong' ? undefined : 1} />
                      {status && (
                        <g className="badge" transform={`translate(${x} ${y})`}>
                          <circle r="8" />
                          <path d={status === 'wrong' ? 'M-3 -3L3 3M3 -3L-3 3' : 'M-3.5 0L-1 3L4 -3'} />
                        </g>
                      )}
                    </g>
                  )
                })}
                {drag?.type === 'link' && drag.moved && (
                  <path
                    className="rubber"
                    d={`M${work.at[drag.id].x + NODE_W / 2} ${work.at[drag.id].y}L${drag.x - wires.left} ${drag.y - wires.top}`}
                  />
                )}
                {step && (
                  <Packet
                    key={tour}
                    route={routes[stepLink]}
                    reverse={work.links[stepLink][0] !== step.from}
                    speed={1.3}
                    onArrive={() => setTimeout(() => setTour((t) => (t === tour ? t + 1 : t)), 700)}
                  />
                )}
              </svg>
              {width > 0 && shown.map((n) => (
                <div key={n.id} className="slot">
                  <Node
                    node={n}
                    data-piece={n.id}
                    className={`${drag?.type === 'move' && drag.id === n.id ? 'held' : ''} ${selected === n.id || linking === n.id ? 'selected' : ''} ${n.extra ? 'extra' : ''}`}
                    state={pieceMark(n)}
                    active={step?.to === n.id}
                    aria-label={`${n.label}, ${KIND_NAMES[n.kind]}${{ right: ', correct', wrong: ', does not belong', missed: ', you missed this' }[pieceMark(n)] ?? ''}`}
                    aria-pressed={selected === n.id}
                    onPointerDown={(e) => startDrag(e, 'move', n.id)}
                    onClick={() => clickPiece(n.id)}
                    onFocus={() => !linking && !showKey && !drag && setSelected(n.id)}
                  >
                    {['right', 'wrong'].includes(pieceMark(n)) && (
                      <span className="mark"><Icon kind={pieceMark(n) === 'wrong' ? 'cross' : 'check'} size={12} /></span>
                    )}
                  </Node>
                  {!showKey && (
                    <span
                      className="handle"
                      style={{ transform: `translate(${n.x + NODE_W / 2}px, ${n.y}px) translate(-50%, -50%)` }}
                      onPointerDown={(e) => startDrag(e, 'link', n.id)}
                    />
                  )}
                </div>
              ))}
              {placed.length === 0 && !showKey && (
                <p className="empty">
                  Drag a piece here, or click it to place it. Drag from the dot on a piece's edge to connect it to another.
                </p>
              )}
            </div>
          </div>
          <p className="muted keys">
            Keyboard: Tab to a piece, arrow keys move it, C connects it, Delete removes it. The direction you draw a connection does not matter.
          </p>

          {step && <p className="now-text tour" aria-live="polite">{step.text}</p>}

          <div className="actions">
            <button className="button primary" onClick={check} disabled={!placed.length || showKey}>Check my design</button>
            {work.hints < problem.practice.hints.length && (
              <button className="button" onClick={() => setWork({ ...work, hints: work.hints + 1 })}>
                {work.hints ? 'Next hint' : 'Get a hint'}
              </button>
            )}
            {confirming ? (
              <span className="confirm">
                Clear everything? <button className="button" onClick={reset}>Clear</button>
                <button className="button" autoFocus onClick={() => setConfirming(false)}>Keep it</button>
              </span>
            ) : (
              <button className="button" onClick={() => setConfirming(true)}>Start over</button>
            )}
          </div>

          <div aria-live="polite">
            {work.hints > 0 && (
              <>
                <h2>Hints</h2>
                <ol className="hints">{problem.practice.hints.slice(0, work.hints).map((h) => <li key={h}>{h}</li>)}</ol>
              </>
            )}
          </div>

          {result && !showKey && (
            <section className="results" ref={results} aria-live="polite">
              <h2>{result.solved ? 'That design works' : 'Not there yet'}</h2>
              <p>
                {result.right.length} of {result.right.length + result.missing.length} pieces and{' '}
                {result.requiredEdges - result.missingEdges.length} of {result.requiredEdges} connections are in place.
              </p>
              {result.solved && tour === -1 && (
                <button className="button" onClick={() => setTour(0)}>Send a request through it</button>
              )}
              {result.wrong.length > 0 && (
                <>
                  <h3>Pieces that do not belong</h3>
                  <dl>{result.wrong.map((d) => <div key={d.id}><dt>{d.label}</dt><dd>{d.whyNot}</dd></div>)}</dl>
                </>
              )}
              {result.edges.some((e) => e.status === 'wrong') && (
                <>
                  <h3>Connections that do not belong</h3>
                  <ul>
                    {work.links.filter((_, i) => result.edges[i].status === 'wrong').map(([a, b]) => (
                      <li key={a + b}>{label(a)} and {label(b)} do not talk directly in this design.</li>
                    ))}
                  </ul>
                </>
              )}
              {result.edges.some((e) => e.status === 'accepted') && (
                <>
                  <h3>Also fine</h3>
                  <dl>
                    {work.links.map(([a, b], i) => result.edges[i].status === 'accepted' && (
                      <div key={a + b}><dt>{label(a)} and {label(b)}</dt><dd>{result.edges[i].note}</dd></div>
                    ))}
                  </dl>
                </>
              )}
              {result.missing.length > 0 && (
                <details>
                  <summary>{result.missing.length} missing {result.missing.length === 1 ? 'piece' : 'pieces'}: show which</summary>
                  <ul>{result.missing.map((id) => <li key={id}>{label(id)}</li>)}</ul>
                </details>
              )}
              {result.missingEdges.length > 0 && (
                <details>
                  <summary>{result.missingEdges.length} missing {result.missingEdges.length === 1 ? 'connection' : 'connections'}: show which</summary>
                  <ul>{result.missingEdges.map(([a, b]) => <li key={a + b}>{label(a)} and {label(b)}</li>)}</ul>
                </details>
              )}
            </section>
          )}
        </div>
      </div>

      {drag?.type === 'new' && drag.moved && (
        <div className="ghost" style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -50%)` }}>
          <Icon kind={pieces[drag.id].kind} />
          <span className="node-label">{label(drag.id)}</span>
        </div>
      )}
    </div>
  )
}

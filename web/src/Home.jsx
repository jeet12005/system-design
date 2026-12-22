import { useState } from 'react'
import { blocks, KIND_NAMES, problems } from './content.js'
import { load, progress, save } from './storage.js'
import { along, placeOnGrid, routeEdges } from './layout.js'
import { Icon } from './icons.jsx'
import Hero from './Hero.jsx'

// The problem's real diagram in miniature. Hovering the row sends its first flow through.
function Thumb({ problem }) {
  const grid = placeOnGrid(problem.nodes, 0)
  const routes = routeEdges(grid.nodes, problem.edges)
  const path = problem.flows[0].steps
    .flatMap(({ from, to }) => {
      const i = problem.edges.findIndex((e) => (e.from === from && e.to === to) || (e.from === to && e.to === from))
      const hop = [0, 0.33, 0.66, 1].map((t) => along(routes[i], t))
      return problem.edges[i].from === from ? hop : hop.reverse()
    })
    .join(' L')
  return (
    <svg className="thumb" viewBox={`0 0 ${grid.width} ${grid.height}`} aria-hidden="true">
      {routes.map((r, i) => <path key={i} d={r.d} />)}
      {grid.nodes.map((n) => <rect key={n.id} x={n.x - 40} y={n.y - 26} width="80" height="52" rx="10" />)}
      <circle r="17" style={{ offsetPath: `path("M${path}")`, animationDuration: `${problem.flows[0].steps.length * 0.6}s` }} />
    </svg>
  )
}

export default function Home() {
  const [filter, setFilter] = useState(() => load('sd:filter', { text: '', level: 'all' }))
  const { explored, solved } = progress()
  const change = (part) => {
    const next = { ...filter, ...part }
    setFilter(next)
    save('sd:filter', next)
  }
  const words = filter.text.toLowerCase().split(/\s+/).filter(Boolean)
  const shown = problems.filter((p) => {
    const text = [p.title, p.summary, ...p.nodes.map((n) => `${n.label} ${KIND_NAMES[n.kind]}`)].join(' ').toLowerCase()
    return (filter.level === 'all' || p.difficulty === filter.level) && words.every((w) => text.includes(w))
  })
  const count = (record) => problems.filter((p) => record[p.id]).length

  return (
    <>
      <section className="hero">
        <div>
          <h1>Learn system design by watching it run</h1>
          <p className="lead">
            Pick a system, follow a request through every part, break things, then build it yourself.
          </p>
          <p className="muted">
            {count(explored)} of {problems.length} explored, {count(solved)} solved in practice
          </p>
        </div>
        <Hero />
      </section>

      <section className="filters" aria-label="Filter problems">
        <input
          type="search"
          placeholder="Search problems or components"
          aria-label="Search problems or components"
          value={filter.text}
          onChange={(e) => change({ text: e.target.value })}
        />
        <div className="choices" role="group" aria-label="Difficulty">
          {['all', 'easy', 'medium', 'hard'].map((level) => (
            <button key={level} aria-pressed={filter.level === level} onClick={() => change({ level })}>
              {level[0].toUpperCase() + level.slice(1)}
            </button>
          ))}
        </div>
      </section>

      {[['software', 'Software systems'], ['ai', 'AI systems']].map(([track, title]) => {
        const list = shown.filter((p) => p.track === track)
        return (
          <section key={track} className="track">
            <h2>{title}</h2>
            {list.length === 0 && <p className="muted">Nothing here matches your filters.</p>}
            <ul className="problems">
              {list.map((p) => (
                <li key={p.id}>
                  <a href={`#/problems/${p.id}`}>
                    <Thumb problem={p} />
                    <span>
                      <strong>{p.title}</strong>
                      <span className="summary">{p.summary}</span>
                      <span className="meta">
                        <span className="level">{p.difficulty}</span>
                        {explored[p.id] && <span className="done"><Icon kind="check" size={14} />Explored</span>}
                        {solved[p.id] && <span className="done"><Icon kind="check" size={14} />Solved</span>}
                      </span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <section className="more">
        {blocks.length > 0 && (
          <div>
            <h2><a href="#/blocks">Building blocks</a></h2>
            <p>The {blocks.length} parts these systems are made of, and when to reach for each one.</p>
          </div>
        )}
        <div>
          <h2><a href="#/sims">Simulations</a></h2>
          <p>Turn the dials on a running system, take servers down, and watch the numbers react.</p>
        </div>
      </section>
    </>
  )
}

import { blocks, KIND_NAMES, problems } from './content.js'
import { Icon } from './icons.jsx'

const GROUPS = ['networking', 'compute', 'data', 'messaging', 'reliability', 'ai']
const groupName = (g) => (g === 'ai' ? 'AI' : g[0].toUpperCase() + g.slice(1))

export default function Blocks({ id }) {
  if (!blocks.length) return <p>No building blocks have been written yet.</p>
  const block = blocks.find((b) => b.id === id)

  return (
    <div className={block ? 'split reading' : 'split'}>
      <nav className="side" aria-label="Building blocks">
        {GROUPS.filter((g) => blocks.some((b) => b.group === g)).map((g) => (
          <div key={g}>
            <h2>{groupName(g)}</h2>
            <ul>
              {blocks.filter((b) => b.group === g).map((b) => (
                <li key={b.id}>
                  <a href={`#/blocks/${b.id}`} aria-current={b === block ? 'page' : undefined}>
                    <Icon kind={b.kinds[0]} size={18} />{b.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      {block ? <Block key={block.id} block={block} /> : (
        <div>
          <h1>Building blocks</h1>
          <p className="lead">Every system in this app is made from these parts. Pick one to see how it works and when it is worth having.</p>
        </div>
      )}
    </div>
  )
}

function Block({ block: b }) {
  const users = problems
    .map((p) => ({ ...p, uses: p.nodes.filter((n) => b.kinds.includes(n.kind)) }))
    .filter((p) => p.uses.length)
  return (
    <article className="article">
      <a className="up" href="#/blocks">All building blocks</a>
      {b.kinds.length > 0 && (
        <div className="block-icons" data-active>
          {b.kinds.map((k) => <figure key={k}><Icon kind={k} size={56} /><figcaption className="muted">{KIND_NAMES[k]}</figcaption></figure>)}
        </div>
      )}
      <h1>{b.title}</h1>
      <p className="lead">{b.summary}</p>
      {b.simulation && <a className="button primary" href={`#/sims/${b.simulation}`}>Try the simulation</a>}
      <h2>How it works</h2>
      <p>{b.how}</p>
      <h2>When to use it</h2>
      <ul>{b.whenToUse.map((x) => <li key={x}>{x}</li>)}</ul>
      <h2>What goes wrong</h2>
      <ul>{b.pitfalls.map((x) => <li key={x}>{x}</li>)}</ul>
      <h2>Options</h2>
      <dl>{b.options.map((o) => <div key={o.name}><dt>{o.name}</dt><dd>{o.tradeoff}</dd></div>)}</dl>
      {users.length > 0 && (
        <>
          <h2>Systems that use it</h2>
          <ul className="plain">
            {users.map((p) => (
              <li key={p.id}><a href={`#/problems/${p.id}`}>{p.title}</a> <span className="muted">as {p.uses.map((n) => n.label).join(', ')}</span></li>
            ))}
          </ul>
        </>
      )}
      <h2>Sources</h2>
      <ul className="plain">{b.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
    </article>
  )
}

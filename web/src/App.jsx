import { useEffect, useRef, useSyncExternalStore } from 'react'
import { blocks, problems } from './content.js'
import Home from './Home.jsx'
import Problem from './Problem.jsx'
import Practice from './Practice.jsx'
import Blocks from './Blocks.jsx'
import Sims from './Sims.jsx'

const subscribe = (onChange) => {
  addEventListener('hashchange', onChange)
  return () => removeEventListener('hashchange', onChange)
}

export default function App() {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const main = useRef()
  const first = useRef(true)
  const [section, id, mode] = hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
  const problem = section === 'problems' && problems.find((p) => p.id === id)

  useEffect(() => {
    document.title = [problem ? problem.title : { blocks: 'Building blocks', sims: 'Simulations' }[section], 'System design']
      .filter(Boolean)
      .join(', ')
    if (first.current) {
      first.current = false
      return
    }
    scrollTo(0, 0)
    main.current.focus({ preventScroll: true })
  }, [hash])

  let page
  if (problem && mode === 'practice') page = <Practice key={id} problem={problem} />
  else if (problem) page = <Problem key={id} problem={problem} />
  else if (section === 'problems' && id) page = <p>There is no problem called "{id}". <a href="#/">See all problems</a></p>
  else if (section === 'blocks') page = <Blocks id={id} />
  else if (section === 'sims') page = <Sims id={id} />
  else page = <Home />

  const current = (name) => (name === (['blocks', 'sims'].includes(section) ? section : 'problems') ? 'page' : undefined)
  return (
    <>
      <button className="skip" onClick={() => main.current.focus()}>Skip to content</button>
      <header className="top">
        <a className="brand" href="#/">System design</a>
        <nav aria-label="Main">
          <a href="#/" aria-current={current('problems')}>Problems</a>
          {blocks.length > 0 && <a href="#/blocks" aria-current={current('blocks')}>Building blocks</a>}
          <a href="#/sims" aria-current={current('sims')}>Simulations</a>
        </nav>
      </header>
      <main ref={main} tabIndex={-1}>{page}</main>
    </>
  )
}

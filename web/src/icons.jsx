// Parts with an "a-" class move while the icon is inside something marked data-active.
// The motion shows what that kind of component does.
const i = (n) => ({ '--i': n })

const KINDS = {
  client: <><circle cx="9.5" cy="8" r="3.8" /><path d="M2.5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5" /><path className="a-step" style={i(0)} d="M16.5 5.5a4 4 0 0 1 0 5" /><path className="a-step" style={i(1)} d="M19 3.5a7 7 0 0 1 0 9" /></>,
  dns: <><path d="M12 3v18" /><path className="a-nudge" d="M12 5h7l2 2.5-2 2.5h-7z" /><path className="a-nudge-back" d="M12 12H5l-2 2.5L5 17h7z" /></>,
  cdn: <><circle cx="12" cy="12" r="4" /><path d="M12 8V5M12 16v3M8 12H5M16 12h3" /><g className="solid">{[[12, 3.5], [20.5, 12], [12, 20.5], [3.5, 12]].map(([x, y], n) => <circle key={n} className="a-step" style={i(n)} cx={x} cy={y} r="1.6" />)}</g></>,
  'load-balancer': <><circle cx="4.5" cy="12" r="1.7" />{[5, 12, 19].map((y, n) => <g key={n} className="a-step" style={i(n)}><path d={`M6.5 12C12 12 11 ${y} 17.5 ${y}`} /><circle cx="19.3" cy={y} r="1.7" /></g>)}</>,
  'api-gateway': <><path d="M8 4v5M8 15v5M16 4v5M16 15v5M5 4h6M13 4h6" /><path className="a-pass" d="M3 12h16M16 9.5l3 2.5-3 2.5" /></>,
  auth: <><rect x="5" y="11" width="14" height="9" rx="1.5" /><path className="a-lift" d="M8 11V8a4 4 0 0 1 8 0v3" /><path d="M12 14.5v2" /></>,
  'rate-limiter': <><path d="M4 9l2 11h12l2-11" /><g className="solid">{[8.5, 12, 15.5].map((x, n) => <circle key={n} className="a-drop" style={i(n)} cx={x} cy="16" r="1.5" />)}</g><path d="M3 9h18" strokeDasharray="4 3" /></>,
  service: <><rect x="4" y="4" width="16" height="7" rx="1.5" /><rect x="4" y="13" width="16" height="7" rx="1.5" /><path className="a-step" style={i(0)} d="M7.5 7.5h.01" strokeWidth="2.4" /><path className="a-step" style={i(1)} d="M7.5 16.5h.01" strokeWidth="2.4" /><path d="M12 7.5h5M12 16.5h5" /></>,
  websocket: <><path className="a-nudge" d="M4 8.5h16M16.5 5L20 8.5 16.5 12" /><path className="a-nudge-back" d="M20 15.5H4M7.5 12L4 15.5 7.5 19" /></>,
  worker: <g className="a-spin"><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M12 7V4" transform={`rotate(${a} 12 12)`} />)}</g>,
  scheduler: <><circle cx="12" cy="12" r="8.5" /><path d="M12 12h3.5" /><path className="a-spin" d="M12 12V6.5" /></>,
  cache: <><rect x="4" y="4" width="16" height="16" rx="1.5" /><g className="solid">{[[6.5, 6.5], [13, 6.5], [6.5, 13], [13, 13]].map(([x, y], n) => <rect key={n} className="a-step" style={i(n)} x={x} y={y} width="4.5" height="4.5" />)}</g></>,
  'sql-db': <><ellipse cx="12" cy="6" rx="7.5" ry="2.8" /><path d="M4.5 6v12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8V6" /><path className="a-step" style={i(0)} d="M4.5 10c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /><path className="a-step" style={i(1)} d="M4.5 14c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8" /></>,
  'nosql-db': <><path d="M8 4C5 4 6 7 6 9s-1 3-2.5 3C5 12 6 13 6 15s-1 5 2 5M16 4c3 0 2 3 2 5s1 3 2.5 3c-1.5 0-2.5 1-2.5 3s1 5-2 5" />{[8.5, 12, 15.5].map((y, n) => <path key={y} className="a-step" style={i(n)} d={`M10 ${y}h4`} />)}</>,
  'object-storage': <><path d="M4 10l2 10h12l2-10z" /><rect className="a-drop" x="9.5" y="3.5" width="5" height="4" /></>,
  'search-index': <><path d="M4 5h16M4 10h5M4 15h4M4 20h7" /><g className="a-scan"><circle cx="14.5" cy="13" r="3.8" /><path d="M17.3 15.8L21 19.5" /></g></>,
  queue: <><path d="M3 6h18M3 18h18" /><g className="solid">{[5, 10.5, 16].map((x, n) => <rect key={x} className="a-shift" style={i(n)} x={x} y="9" width="3" height="6" />)}</g></>,
  stream: <>{[7, 12, 17].map((y, n) => <path key={y} className="a-flow" style={i(n)} d={`M3 ${y}h18`} strokeDasharray="5 3" />)}</>,
  monitoring: <><path d="M3.5 4v16h17" /><path className="a-draw" pathLength="1" d="M6.5 15l3.5-5 3.5 3 5.5-7" /></>,
  external: <><path d="M12 5H5v14h14v-7" /><path className="a-out" d="M12 12l8-8M14.5 4H20v5.5" /></>,
  llm: <><path d="M4 4h16v12h-9l-4 4v-4H4z" />{[[7, 8.5, 3], [11.5, 8.5, 5], [7, 12, 5], [13.5, 12, 3]].map(([x, y, w], n) => <path key={n} className="a-step" style={i(n)} d={`M${x} ${y}h${w}`} />)}</>,
  'embedding-model': <><path d="M3 7h6M3 12h6M3 17h6M11 12h3M12.7 10l2 2-2 2" /><path d="M18 3.5h-1v17h1M20 3.5h1v17h-1" /><g className="solid">{[7, 12, 17].map((y, n) => <circle key={y} className="a-step" style={i(n)} cx="19" cy={y} r="1.2" />)}</g></>,
  'model-server': <><rect x="6" y="6" width="12" height="12" rx="1.5" /><rect className="a-blink" x="9.5" y="9.5" width="5" height="5" /><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3" /></>,
  'vector-db': <><circle className="a-ping" cx="10" cy="13" r="6" /><g className="solid"><circle cx="10" cy="13" r="1.7" />{[[7, 10], [13, 15], [10, 17.5], [19, 5], [20, 16], [15, 4]].map(([x, y], n) => <circle key={n} cx={x} cy={y} r="1.2" className={n < 3 ? 'a-step' : ''} style={i(n)} />)}</g></>,
  reranker: <><path className="a-swap-down" d="M4 6h8" /><path d="M4 12h12" /><path className="a-swap-up" d="M4 18h16" /></>,
  'feature-store': <><rect x="3.5" y="4" width="17" height="16" rx="1.5" /><path d="M3.5 9h17M9 4v16" />{[12.5, 16.5].map((y, n) => <path key={y} className="a-step" style={i(n)} d={`M12 ${y}h5.5`} />)}</>,
  guardrail: <><path d="M12 3l7.5 3v5.5c0 4.5-3.2 7.8-7.5 9.5-4.3-1.7-7.5-5-7.5-9.5V6z" /><path className="a-draw" pathLength="1" d="M8.5 12l2.5 2.5 4.5-5" /></>,
  play: <path d="M7 4.5v15l12-7.5z" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="2.5" />,
  back: <path d="M17 5v14L8 12zM6 5v14" />,
  forward: <path d="M7 5v14l9-7zM18 5v14" />,
  restart: <path d="M5 12a7 7 0 1 0 2-5M7 3v4h4" />,
  alert: <path d="M12 5v9M12 18.5v.01" strokeWidth="3" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" strokeWidth="2.5" />,
  cross: <path d="M6 6l12 12M18 6L6 18" strokeWidth="2.5" />,
}

export function Icon({ kind, size = 22 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      {KINDS[kind]}
    </svg>
  )
}

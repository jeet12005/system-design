const problemFiles = import.meta.glob('../../content/problems/*.json', { eager: true, import: 'default' })
const blockFiles = import.meta.glob('../../content/blocks.json', { eager: true, import: 'default' })

const LEVELS = ['easy', 'medium', 'hard']

export const problems = Object.values(problemFiles).sort(
  (a, b) => LEVELS.indexOf(a.difficulty) - LEVELS.indexOf(b.difficulty) || a.title.localeCompare(b.title),
)
export const blocks = Object.values(blockFiles)[0] ?? []

export const KIND_NAMES = {
  client: 'Client', dns: 'DNS', cdn: 'CDN', 'load-balancer': 'Load balancer', 'api-gateway': 'API gateway',
  auth: 'Auth', 'rate-limiter': 'Rate limiter', service: 'Service', websocket: 'WebSocket server',
  worker: 'Worker', scheduler: 'Scheduler', cache: 'Cache', 'sql-db': 'SQL database', 'nosql-db': 'NoSQL database',
  'object-storage': 'Object storage', 'search-index': 'Search index', queue: 'Queue', stream: 'Event stream',
  monitoring: 'Monitoring', external: 'External system', llm: 'Large language model',
  'embedding-model': 'Embedding model', 'model-server': 'Model server', 'vector-db': 'Vector database',
  reranker: 'Reranker', 'feature-store': 'Feature store', guardrail: 'Guardrail',
}

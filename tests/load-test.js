import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { createDatabase } from '../server/db/database.js'
import { createApp } from '../server/main.js'

const args = new Map(
  process.argv.slice(2).map((argument) => {
    const [key, ...rest] = argument.replace(/^--/, '').split('=')
    return [key, rest.length ? rest.join('=') : true]
  }),
)

const requestedUrl = args.get('url') || process.env.BASE_URL
const requests = Number(args.get('requests') || 240)
const concurrency = Number(args.get('concurrency') || 12)
const rounds = Number(args.get('rounds') || 3)
const port = Number(args.get('port') || 3000)
const seedRealDatabase = args.has('seed-real-db')
const requestedDatabase = args.get('database')
const outputPath = resolve(
  String(args.get('output') || 'reports/load-test.json'),
)

const schema = JSON.stringify({
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  required: ['name', 'email'],
  properties: {
    id: { type: 'integer' },
    name: { type: 'string', minLength: 1 },
    email: { type: 'string', format: 'email' },
  },
})
const data = JSON.stringify({
  id: 42,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
})
const scenarios = [
  { name: 'health', path: '/health' },
  {
    name: 'schema-validation',
    path: '/api/validate/schema',
    body: { content: schema },
  },
  { name: 'data-validation', path: '/api/validate', body: { schema, data } },
]

let baseUrl
let database
let server
let temporaryDirectory
let databasePath
let shouldCloseServer = false

function percentile(values, fraction) {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[
    Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)
  ]
}

function summarize(values) {
  const average = values.reduce((sum, value) => sum + value, 0) / values.length
  return {
    samples: values.length,
    minMs: Number(Math.min(...values).toFixed(2)),
    p50Ms: Number(percentile(values, 0.5).toFixed(2)),
    p95Ms: Number(percentile(values, 0.95).toFixed(2)),
    p99Ms: Number(percentile(values, 0.99).toFixed(2)),
    maxMs: Number(Math.max(...values).toFixed(2)),
    averageMs: Number(average.toFixed(2)),
  }
}

async function tryExistingServer(url) {
  try {
    const response = await fetch(`${url}/health`)
    return response.ok
  } catch {
    return false
  }
}

async function startServer() {
  if (requestedUrl) {
    baseUrl = requestedUrl.replace(/\/$/, '')
    if (await tryExistingServer(baseUrl)) {
      databasePath = requestedDatabase
        ? resolve(String(requestedDatabase))
        : resolve('server/db/json-tool.sqlite')
      return
    }
  }

  if (seedRealDatabase && !requestedDatabase) {
    throw new Error('--seed-real-db requires an explicit --database=path')
  }

  if (requestedDatabase) {
    databasePath = resolve(String(requestedDatabase))
    const runningUrl = `http://127.0.0.1:${port}`
    if (await tryExistingServer(runningUrl)) {
      baseUrl = runningUrl
      if (seedRealDatabase) {
        const seedDatabaseConnection = createDatabase(databasePath)
        seedDatabase(seedDatabaseConnection)
        seedDatabaseConnection.close()
      }
      return
    }
  } else {
    temporaryDirectory = mkdtempSync(join(tmpdir(), 'jsontool-load-test-'))
    databasePath = join(temporaryDirectory, 'load-test.sqlite')
  }

  database = createDatabase(databasePath)

  if (seedRealDatabase || !requestedDatabase) {
    seedDatabase(database)
  }

  server = createApp(database).listen(requestedDatabase ? port : 0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  baseUrl = `http://127.0.0.1:${address.port}`
  shouldCloseServer = true
}

function seedDatabase(targetDatabase) {
  targetDatabase.exec('BEGIN')
  try {
    const insertSchema = targetDatabase.prepare(
      'INSERT INTO schemas (link) VALUES (?)',
    )
    const insertHistory = targetDatabase.prepare(
      'INSERT INTO schema_history (schema_id, content, label) VALUES (?, ?, ?)',
    )
    const findSchema = targetDatabase.prepare(
      'SELECT id FROM schemas WHERE link = ?',
    )
    for (let schemaIndex = 1; schemaIndex <= 25; schemaIndex++) {
      const link = `load-test-${schemaIndex}`
      if (!findSchema.get(link)) insertSchema.run(link)
      const schemaId = findSchema.get(link).id
      for (let snapshot = 1; snapshot <= 8; snapshot++) {
        insertHistory.run(
          schemaId,
          JSON.stringify({
            $schema: 'http://json-schema.org/draft-07/schema#',
            title: `Load test schema ${schemaIndex}.${snapshot}`,
            type: 'object',
            properties: { id: { type: 'integer' } },
          }),
          `load-test snapshot ${snapshot}`,
        )
      }
    }
    targetDatabase.exec('COMMIT')
  } catch (error) {
    targetDatabase.exec('ROLLBACK')
    throw error
  }
}

async function callScenario(scenario) {
  const started = process.hrtime.bigint()
  const response = await fetch(`${baseUrl}${scenario.path}`, {
    method: scenario.body ? 'POST' : 'GET',
    headers: scenario.body ? { 'Content-Type': 'application/json' } : undefined,
    body: scenario.body ? JSON.stringify(scenario.body) : undefined,
  })
  await response.arrayBuffer()
  const elapsed = Number(process.hrtime.bigint() - started) / 1e6
  return { status: response.status, durationMs: elapsed }
}

async function runRound(roundIndex) {
  const results = new Map(scenarios.map((scenario) => [scenario.name, []]))
  const cpuStart = process.cpuUsage()
  const wallStart = process.hrtime.bigint()
  const memorySamples = []
  let completed = 0
  let failures = 0
  let maximumLagMs = 0

  const lagTimer = setInterval(() => {
    const before = process.hrtime.bigint()
    setImmediate(() => {
      maximumLagMs = Math.max(
        maximumLagMs,
        Number(process.hrtime.bigint() - before) / 1e6,
      )
    })
  }, 10)
  lagTimer.unref()
  const memoryTimer = setInterval(() => {
    const memory = process.memoryUsage()
    memorySamples.push({
      rssBytes: memory.rss,
      heapUsedBytes: memory.heapUsed,
      externalBytes: memory.external,
    })
  }, 50)
  memoryTimer.unref()

  let nextRequest = 0
  async function worker() {
    while (nextRequest < requests) {
      const requestIndex = nextRequest++
      const scenario = scenarios[requestIndex % scenarios.length]
      try {
        const result = await callScenario(scenario)
        results.get(scenario.name).push(result.durationMs)
        if (result.status >= 400) failures++
      } catch {
        failures++
      }
      completed++
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  await new Promise((resolveImmediate) => setImmediate(resolveImmediate))
  clearInterval(lagTimer)
  clearInterval(memoryTimer)

  const wallElapsedMs = Number(process.hrtime.bigint() - wallStart) / 1e6
  const cpu = process.cpuUsage(cpuStart)
  const memory = process.memoryUsage()
  return {
    round: roundIndex + 1,
    completed,
    failures,
    wallElapsedMs: Number(wallElapsedMs.toFixed(2)),
    cpuUserMs: Number((cpu.user / 1000).toFixed(2)),
    cpuSystemMs: Number((cpu.system / 1000).toFixed(2)),
    cpuPercent: Number(
      (((cpu.user + cpu.system) / 1000 / wallElapsedMs) * 100).toFixed(2),
    ),
    maximumEventLoopLagMs: Number(maximumLagMs.toFixed(2)),
    memoryAtEndBytes: {
      rss: memory.rss,
      heapUsed: memory.heapUsed,
      external: memory.external,
    },
    memorySamples,
    scenarios: Object.fromEntries(
      [...results].map(([name, values]) => [name, summarize(values)]),
    ),
  }
}

function inspectDatabase() {
  const targetDatabase = new DatabaseSync(databasePath, { readOnly: true })
  try {
    const counts = {}
    for (const table of ['schemas', 'schema_history']) {
      counts[table] = targetDatabase
        .prepare(`SELECT COUNT(*) AS count FROM ${table}`)
        .get().count
    }
    return {
      path: databasePath,
      rowCounts: counts,
      schemaHistoryIndexes: targetDatabase
        .prepare("PRAGMA index_list('schema_history')")
        .all(),
      queryPlans: {
        latestHistory: targetDatabase
          .prepare(
            'EXPLAIN QUERY PLAN SELECT * FROM schema_history WHERE schema_id = ? ORDER BY id DESC LIMIT 1',
          )
          .all(1),
        schemaByLink: targetDatabase
          .prepare('EXPLAIN QUERY PLAN SELECT id FROM schemas WHERE link = ?')
          .all('load-test-1'),
      },
    }
  } finally {
    targetDatabase.close()
  }
}

async function main() {
  await startServer()
  try {
    const health = await callScenario({ name: 'health', path: '/health' })
    const versionResponse = await callScenario({
      name: 'version',
      path: '/version',
    })
    let sha = 'unknown'
    if (versionResponse.status === 200) {
      const response = await fetch(`${baseUrl}/version`)
      sha = (await response.json()).sha || 'unknown'
    }

    const roundsResults = []
    for (let index = 0; index < rounds; index++) {
      roundsResults.push(await runRound(index))
    }
    const databaseReport = inspectDatabase()
    const report = {
      generatedAt: new Date().toISOString(),
      baseUrl,
      mode: requestedDatabase ? 'explicit-database' : 'isolated-temporary',
      configuration: { requestsPerRound: requests, concurrency, rounds },
      health: { status: health.status },
      version: { status: versionResponse.status, sha },
      rounds: roundsResults,
      database: databaseReport,
    }

    mkdirSync(dirname(outputPath), { recursive: true })
    writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`)
    console.log(`Load test: ${baseUrl}`)
    console.log(`Mode: ${report.mode}`)
    console.log(`Version: ${sha} (HTTP ${versionResponse.status})`)
    console.log(
      `Database: ${databaseReport.rowCounts.schemas} schemas, ` +
        `${databaseReport.rowCounts.schema_history} history rows`,
    )
    for (const round of roundsResults) {
      console.log(
        `Round ${round.round}: HTTP errors=${round.failures}, CPU=${round.cpuPercent}% ` +
          `(user ${round.cpuUserMs} ms, system ${round.cpuSystemMs} ms), ` +
          `event-loop lag=${round.maximumEventLoopLagMs} ms, ` +
          `RSS=${round.memoryAtEndBytes.rss} bytes`,
      )
      for (const [name, summary] of Object.entries(round.scenarios)) {
        console.log(
          `  ${name}: p50=${summary.p50Ms} ms, p95=${summary.p95Ms} ms, ` +
            `p99=${summary.p99Ms} ms, avg=${summary.averageMs} ms`,
        )
      }
    }
    console.log(`Details written to ${outputPath}`)
  } finally {
    if (shouldCloseServer) {
      await new Promise((resolveClose) => server.close(() => resolveClose()))
      database?.close()
    }
    if (temporaryDirectory) {
      rmSync(temporaryDirectory, { recursive: true, force: true })
    }
  }
}

await main()

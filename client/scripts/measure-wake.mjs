#!/usr/bin/env node
/**
 * Measure how long a sleeping API takes to answer /health.
 *
 * Render's free plan spins down after 15 minutes without traffic, so a real
 * cold-start measurement needs the service to actually be asleep. Run once per
 * sleep (Render's documented wake is "about one minute"):
 *
 *   npm run measure:wake -- https://cake-atelier-api.onrender.com
 *
 * For a deployed Render service: leave it idle for 15+ minutes, then run this.
 * The storefront records the same measurement in the browser and prefers those
 * samples over Render's general guidance.
 *
 * Flags: --runs N (default 1), --timeout SECONDS (default 180),
 *        --path /api/v1/health, --json, --gap SECONDS (pause between runs).
 */
const args = process.argv.slice(2)
const options = { runs: 1, timeout: 180, gap: 0, path: '/api/v1/health', json: false }
const positional = []

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index]
  if (arg === '--json') {
    options.json = true
    continue
  }
  if (['--runs', '--timeout', '--gap', '--path'].includes(arg) && args[index + 1]) {
    options[arg.slice(2)] = args[index + 1]
    index += 1
    continue
  }
  if (!arg.startsWith('--')) positional.push(arg)
}

const json = options.json
const runs = Math.max(1, Number(options.runs) || 1)
const timeoutSeconds = Math.max(10, Number(options.timeout) || 180)
const gapSeconds = Math.max(0, Number(options.gap) || 0)
const healthPath = String(options.path)
const base = (positional[0] || process.env.API_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '')
const url = `${base}${healthPath}`

const PER_REQUEST_TIMEOUT_MS = 10_000
const POLL_INTERVAL_MS = 1000

function format(ms) {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} s`
  const rest = seconds % 60
  return rest ? `${Math.floor(seconds / 60)} min ${rest} s` : `${Math.floor(seconds / 60)} min`
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function probe() {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PER_REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(url, { cache: 'no-store', signal: controller.signal })
    const payload = await response.json().catch(() => null)
    return response.ok && payload?.data?.status === 'ok'
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

async function measureOnce(run) {
  const started = Date.now()
  const deadline = started + timeoutSeconds * 1000
  while (Date.now() < deadline) {
    if (await probe()) {
      const duration = Date.now() - started
      if (!json) {
        console.log(`run ${run}: healthy in ${format(duration)} (${duration} ms)`)
      }
      return { durationMs: duration, healthy: true }
    }
    await sleep(POLL_INTERVAL_MS)
  }
  return { durationMs: timeoutSeconds * 1000, healthy: false }
}

if (!json) {
  console.log(`Measuring ${url}`)
  console.log('Render free services need 15+ minutes idle before a real cold start.')
}

const results = []
for (let run = 1; run <= runs; run += 1) {
  results.push(await measureOnce(run))
  if (run < runs && gapSeconds > 0) await sleep(gapSeconds * 1000)
}

const healthy = results.filter((result) => result.healthy).map((result) => result.durationMs)
const failed = results.length - healthy.length

if (healthy.length > 0) {
  const sorted = [...healthy].sort((a, b) => a - b)
  const median =
    sorted.length % 2 === 0
      ? Math.round((sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2)
      : sorted[Math.floor(sorted.length / 2)]
  if (json) {
    console.log(
      JSON.stringify(
        {
          url,
          runs,
          samplesMs: healthy,
          medianMs: median,
          lowMs: sorted[0],
          highMs: sorted[sorted.length - 1],
          failed,
        },
        null,
        2,
      ),
    )
  } else {
    console.log(
      `\n${healthy.length}/${runs} wakes measured · median ${format(median)} · range ${format(
        sorted[0],
      )}–${format(sorted[sorted.length - 1])}`,
    )
    console.log('Copy the range into the release notes if you want a documented figure; the storefront learns from real visits instead.')
  }
}

if (failed > 0) {
  if (!json) console.error(`\n${failed} run(s) never became healthy within ${timeoutSeconds} s.`)
  process.exitCode = 1
}

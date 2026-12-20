/**
 * Wake-time measurements for the sleeping free API.
 *
 * Render's free plan spins a service down after 15 minutes without traffic and
 * says a wake "takes about one minute". That is a vendor statement, not a
 * measurement of this bakery's service, so the storefront starts from that
 * honest default and then replaces it with what this browser actually observed.
 * Samples are only recorded when a wake really took time (>= 3 s), which keeps
 * an always-on local API from poisoning the estimate with 40 ms replies.
 */
const STORAGE_KEY = 'atelier.wakeSamples.v1'
const MAX_SAMPLES = 5
const MAX_PLAUSIBLE_MS = 10 * 60 * 1000

export const MIN_RECORDED_WAKE_MS = 3000
export const RENDER_WAKE_GUIDE_MS = 60_000

function storage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function validSample(value) {
  return Number.isFinite(value) && value >= MIN_RECORDED_WAKE_MS && value <= MAX_PLAUSIBLE_MS
}

/** Newest-last array of measured wake durations for one API origin. */
export function readWakeSamples(scope) {
  const store = storage()
  if (!store || !scope) return []
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || '{}')
    const list = Array.isArray(parsed?.[scope]) ? parsed[scope] : []
    return list.filter(validSample).slice(-MAX_SAMPLES)
  } catch {
    return []
  }
}

/** Persist one wake duration and return the updated sample list. */
export function recordWakeSample(scope, durationMs) {
  const current = readWakeSamples(scope)
  if (!validSample(durationMs)) return current
  const next = [...current, Math.round(durationMs)].slice(-MAX_SAMPLES)
  const store = storage()
  if (!store || !scope) return next
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || '{}')
    store.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, [scope]: next }))
  } catch {
    // Storage full or blocked: the in-memory estimate still works.
  }
  return next
}

/** Median and observed span of the recorded wakes. */
export function summarizeWakeSamples(samples = []) {
  const clean = samples.filter(validSample).slice().sort((a, b) => a - b)
  if (clean.length === 0) {
    return { count: 0, medianMs: RENDER_WAKE_GUIDE_MS, lowMs: null, highMs: null }
  }
  const middle = Math.floor(clean.length / 2)
  const medianMs =
    clean.length % 2 === 0 ? Math.round((clean[middle - 1] + clean[middle]) / 2) : clean[middle]
  return { count: clean.length, medianMs, lowMs: clean[0], highMs: clean[clean.length - 1] }
}

/** "45 s", "1 min 10 s" — never invents precision below a second. */
export function formatWakeSpan(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return 'a moment'
  const seconds = Math.max(1, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`
}

/** Compact range that shares units when it can: "30–50 s", "1–2 min". */
export function formatWakeRange(lowMs, highMs) {
  if (!Number.isFinite(lowMs) || !Number.isFinite(highMs)) return 'about a minute'
  const low = Math.max(1, Math.round(lowMs / 1000))
  const high = Math.max(low, Math.round(highMs / 1000))
  if (high - low <= 2) return `~${formatWakeSpan(highMs)}`
  if (high < 60) return `${low}–${high} s`
  if (low >= 60) return `${Math.floor(low / 60)}–${Math.ceil(high / 60)} min`
  return `${formatWakeSpan(lowMs)}–${formatWakeSpan(highMs)}`
}

/**
 * One sentence the strip can show. Sampled copy always says how many wakes it
 * is based on; unsampled copy credits Render's own guidance instead of
 * pretending we timed anything.
 */
export function describeWakeEstimate(summary, { elapsedMs = 0 } = {}) {
  const elapsed = elapsedMs >= 2000 ? ` · ${formatWakeSpan(elapsedMs)} so far` : ''
  if (summary.count > 0) {
    return `est. ${formatWakeRange(summary.lowMs, summary.highMs)} from your last ${summary.count} ${
      summary.count === 1 ? 'wake' : 'wakes'
    }${elapsed}`
  }
  return `Render’s free plan usually takes about a minute${elapsed}`
}

/** Longer text for tooltips and the gated-page notice. */
export function describeWakeEstimateLong(summary) {
  if (summary.count > 0) {
    return `Wakes measured in this browser: ${summary.count} · median ${formatWakeSpan(
      summary.medianMs,
    )} · range ${formatWakeRange(summary.lowMs, summary.highMs)}.`
  }
  return 'No wake has been measured in this browser yet. Render documents about one minute for a sleeping free service, so the estimate stays broad until it is measured.'
}

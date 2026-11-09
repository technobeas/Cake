function getStore(kind = 'local') {
  if (typeof window === 'undefined') return null
  try {
    return kind === 'session' ? window.sessionStorage : window.localStorage
  } catch {
    return null
  }
}

export function readJSON(key, fallback = null, kind = 'local') {
  const store = getStore(kind)
  if (!store) return fallback
  try {
    const raw = store.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

export function writeJSON(key, value, kind = 'local') {
  const store = getStore(kind)
  if (!store) return false
  try {
    store.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function removeKey(key, kind = 'local') {
  const store = getStore(kind)
  if (!store) return
  try {
    store.removeItem(key)
  } catch {
    /* storage unavailable */
  }
}

export function readString(key, fallback = '', kind = 'local') {
  const store = getStore(kind)
  if (!store) return fallback
  try {
    return store.getItem(key) ?? fallback
  } catch {
    return fallback
  }
}

export function writeString(key, value, kind = 'local') {
  const store = getStore(kind)
  if (!store) return false
  try {
    store.setItem(key, value)
    return true
  } catch {
    return false
  }
}

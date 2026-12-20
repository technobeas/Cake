/**
 * The custom cake builder is configurable per shop. Choices live in
 * `shop.settings.customCake`; these defaults keep older shops working and give
 * the admin screen something to edit on day one.
 */
export const DEFAULT_CUSTOM_CAKE_CONFIG = {
  occasions: [
    { value: 'Birthday', hint: 'Milestones, candles, a favourite person.' },
    { value: 'Anniversary', hint: 'A quiet dinner or a loud celebration.' },
    { value: 'Wedding', hint: 'Engagement, wedding or reception.' },
    { value: 'Baby shower', hint: 'A welcome, a naming, a new beginning.' },
    { value: 'Corporate', hint: 'Launch, thank-you or team moment.' },
    { value: 'Just because', hint: 'No occasion needed.' },
  ],
  servings: [
    { value: 10, label: '10', hint: '4–5" round' },
    { value: 20, label: '20', hint: '6–7" round' },
    { value: 30, label: '30', hint: '8" round' },
    { value: 50, label: '50', hint: 'Two tiers' },
    { value: 75, label: '75', hint: 'Two to three tiers' },
    { value: 100, label: '100', hint: 'Three tiers' },
  ],
  sizes: [
    { value: '0.5 kg', meta: 'Serves 4–6', note: 'A small, considered cake.' },
    { value: '1 kg', meta: 'Serves 8–10', note: 'The everyday celebration size.' },
    { value: '1.5 kg', meta: 'Serves 12–15', note: 'A generous single tier.' },
    { value: '2 kg', meta: 'Serves 18–22', note: 'Room for a little theatre.' },
    { value: '3 kg', meta: 'Serves 25–30', note: 'A proper gathering.' },
  ],
  shapes: [
    { value: 'Round', meta: 'Soft, classic, endlessly versatile.' },
    { value: 'Square', meta: 'Clean lines and crisp edges.' },
    { value: 'Heart', meta: 'A little romantic, never childish.' },
    { value: 'Sculpted', meta: 'Something more architectural.' },
  ],
  flavours: [
    { value: 'Chocolate', meta: 'Single-origin cocoa, dark ganache, a grown-up crumb.' },
    { value: 'Vanilla bean', meta: 'Madagascar vanilla, cultured butter, barely sweet.' },
    { value: 'Red velvet', meta: 'Cocoa-kissed crumb with cream-cheese frosting.' },
    { value: 'Pistachio & rose', meta: 'Toasted pistachio, a whisper of rose, fresh berries.' },
    { value: 'Lemon & elderflower', meta: 'Bright, floral and made for warm afternoons.' },
    { value: 'Coffee & walnut', meta: 'Espresso soak, toasted walnut, burnt-sugar cream.' },
  ],
  themes: [
    {
      value: 'Garden romance',
      meta: 'Soft petals, garden roses, a little wildness.',
      image:
        'https://images.unsplash.com/photo-1535254973040-607b474cb50d?auto=format&fit=crop&w=900&q=80',
    },
    {
      value: 'Modern minimal',
      meta: 'Clean lines, negative space, one strong gesture.',
      image:
        'https://images.unsplash.com/photo-1541599468348-e96984315921?auto=format&fit=crop&w=900&q=80',
    },
    {
      value: 'Playful colour',
      meta: 'Confetti, buttercream, a sense of humour.',
      image:
        'https://images.unsplash.com/photo-1464349095431-e9a21285b5f3?auto=format&fit=crop&w=900&q=80',
    },
    {
      value: 'Golden hour',
      meta: 'Champagne, berries, warm light and a little gold leaf.',
      image:
        'https://images.unsplash.com/photo-1535141192574-5d4897c12636?auto=format&fit=crop&w=900&q=80',
    },
  ],
  colours: [
    { name: 'Ivory', hex: '#F7F2EA' },
    { name: 'Blush', hex: '#E7C6C2' },
    { name: 'Burgundy', hex: '#873F49' },
    { name: 'Champagne', hex: '#D7BFA5' },
    { name: 'Sage', hex: '#9AA88C' },
    { name: 'Cocoa', hex: '#4A2F2A' },
    { name: 'Sky', hex: '#BFD4DC' },
    { name: 'Butter', hex: '#EFDCA8' },
  ],
  leadDays: 3,
  budgetMinPaise: 200000,
  budgetMaxPaise: 350000,
}

function cleanList(list, fallback, { max, valueKey }) {
  const source = Array.isArray(list) ? list : []
  const seen = new Set()
  const cleaned = []
  for (const entry of source) {
    if (!entry) continue
    const value = entry[valueKey] ?? entry.value ?? entry.label
    const key = String(value ?? '').trim()
    if (!key || seen.has(key.toLowerCase())) continue
    seen.add(key.toLowerCase())
    cleaned.push(entry)
    if (cleaned.length >= max) break
  }
  return cleaned.length ? cleaned : fallback
}

function cleanHex(value, fallback = '#E7C6C2') {
  const raw = String(value ?? '').trim()
  if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toUpperCase()
  if (/^[0-9a-f]{6}$/i.test(raw)) return `#${raw}`.toUpperCase()
  if (/^#[0-9a-f]{3}$/i.test(raw)) {
    return `#${raw
      .slice(1)
      .split('')
      .map((part) => part + part)
      .join('')}`.toUpperCase()
  }
  return fallback
}

function cleanImageUrl(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  if (!/^(https?:\/\/|\/)/i.test(raw)) return ''
  return raw.slice(0, 500)
}

export function normalizeCustomCakeConfig(settings) {
  const saved = settings?.customCake ?? {}
  const defaults = DEFAULT_CUSTOM_CAKE_CONFIG

  const occasions = cleanList(saved.occasions, defaults.occasions, {
    max: 12,
    valueKey: 'value',
  }).map((entry) => ({
    value: String(entry.value ?? entry.label ?? '').trim(),
    hint: String(entry.hint ?? '').trim(),
  }))

  const servings = cleanList(saved.servings, defaults.servings, {
    max: 12,
    valueKey: 'value',
  })
    .map((entry) => {
      const value = Math.max(1, Math.min(500, Number(entry.value) || 0))
      return {
        value,
        label: String(entry.label || entry.value || value).trim(),
        hint: String(entry.hint ?? '').trim(),
      }
    })
    .filter((entry) => entry.value > 0)

  const flavours = cleanList(saved.flavours, defaults.flavours, {
    max: 20,
    valueKey: 'value',
  }).map((entry) => ({
    value: String(entry.value ?? entry.label ?? '').trim(),
    meta: String(entry.meta ?? entry.hint ?? '').trim(),
  }))

  const shapes = cleanList(saved.shapes, defaults.shapes, {
    max: 12,
    valueKey: 'value',
  }).map((entry) => ({
    value: String(entry.value ?? entry.label ?? '').trim(),
    meta: String(entry.meta ?? entry.hint ?? '').trim(),
  }))

  const sizes = cleanList(saved.sizes, defaults.sizes, {
    max: 12,
    valueKey: 'value',
  }).map((entry) => ({
    value: String(entry.value ?? entry.label ?? '').trim(),
    meta: String(entry.meta ?? entry.serves ?? entry.hint ?? '').trim(),
    note: String(entry.note ?? '').trim(),
  }))

  const themes = cleanList(saved.themes, defaults.themes, {
    max: 12,
    valueKey: 'value',
  }).map((entry) => ({
    value: String(entry.value ?? entry.label ?? '').trim(),
    meta: String(entry.meta ?? entry.hint ?? '').trim(),
    image: cleanImageUrl(entry.image),
  }))

  const defaultColourHex = new Map(
    defaults.colours.map((entry) => [entry.name.toLowerCase(), entry.hex]),
  )
  const colours = cleanList(saved.colours ?? saved.colors, defaults.colours, {
    max: 12,
    valueKey: 'name',
  }).map((entry) => {
    const name = String(entry.name ?? entry.value ?? entry.label ?? '').trim()
    const fallback = defaultColourHex.get(name.toLowerCase()) ?? '#E7C6C2'
    return { name, hex: cleanHex(entry.hex, fallback) }
  })

  const minBudget = Math.max(
    50000,
    Number(saved.budgetMinPaise ?? defaults.budgetMinPaise) || defaults.budgetMinPaise,
  )
  const maxBudget = Math.max(
    minBudget,
    Number(saved.budgetMaxPaise ?? defaults.budgetMaxPaise) || defaults.budgetMaxPaise,
  )

  return {
    occasions,
    servings,
    sizes,
    shapes,
    flavours,
    themes,
    colours,
    leadDays: Math.max(
      0,
      Math.min(60, Number(saved.leadDays ?? defaults.leadDays) || 0),
    ),
    budgetMinPaise: minBudget,
    budgetMaxPaise: maxBudget,
  }
}

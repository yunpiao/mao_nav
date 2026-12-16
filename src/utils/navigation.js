const SAFE_HTTP_PROTOCOLS = new Set(['http:', 'https:'])

export const EMOJI_ICONS = [
  '🌟', '⭐', '✨', '💎', '🚀', '🔥', '🎯', '🎨', '🎪', '🎧', '💡', '🔮', '🧿', '🌈', '⚡'
]

function hasControlChars(str) {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

/**
 * Validate that a URL uses strictly http: or https: protocol.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isSafeHttpUrl(value) {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed || hasControlChars(trimmed)) return false
  try {
    const parsed = new URL(trimmed)
    return SAFE_HTTP_PROTOCOLS.has(parsed.protocol)
  } catch {
    return false
  }
}

/**
 * Return trimmed http(s) URL or empty string if unsafe/invalid.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeHttpUrl(value) {
  return isSafeHttpUrl(value) ? value.trim() : ''
}

/**
 * Validate an icon URL: allows http(s), blob: (local admin preview), or clean local relative paths.
 * Rejects javascript:, data:, protocol-relative //, and path traversal.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeIconUrl(value) {
  if (typeof value !== 'string') return ''
  const trimmed = value.trim()
  if (!trimmed || hasControlChars(trimmed)) return ''

  if (isSafeHttpUrl(trimmed)) {
    return trimmed
  }

  if (/^blob:/i.test(trimmed)) {
    return trimmed
  }

  // Allow safe local public paths like /sitelogo/foo.ico or ./favicon.ico, but block // and ..
  if ((trimmed.startsWith('/') && !trimmed.startsWith('//')) || trimmed.startsWith('./')) {
    if (trimmed.includes('..') || /[<>'"`]/.test(trimmed)) return ''
    return trimmed
  }

  return ''
}

/**
 * Deterministic fallback emoji for a site ID.
 * @param {unknown} siteId
 * @returns {string}
 */
export function getSiteEmoji(siteId) {
  const key = String(siteId || 'site')
  let seed = 0
  for (let i = 0; i < key.length; i++) {
    seed += key.charCodeAt(i)
  }
  return EMOJI_ICONS[seed % EMOJI_ICONS.length]
}

/**
 * Filter categories and sites by search query and optional category ID.
 * Only retains sites with valid http/https URLs.
 * @param {Array} categories
 * @param {{ query?: string, categoryId?: string }} options
 * @returns {Array}
 */
export function filterCategories(categories, { query = '', categoryId = '' } = {}) {
  if (!Array.isArray(categories)) return []

  const normalizedQuery = typeof query === 'string' ? query.trim().toLowerCase() : ''
  const normalizedCategoryId =
    typeof categoryId === 'string' && categoryId !== 'all' ? categoryId.trim() : ''

  const result = []

  for (const category of categories) {
    if (!category || typeof category !== 'object') continue
    if (normalizedCategoryId && category.id !== normalizedCategoryId) continue

    const rawSites = Array.isArray(category.sites) ? category.sites : []
    const safeSites = rawSites.filter((site) => site && isSafeHttpUrl(site.url))

    if (!normalizedQuery) {
      if (safeSites.length > 0 || !normalizedCategoryId) {
        result.push({
          ...category,
          sites: safeSites
        })
      }
      continue
    }

    const categoryNameMatch = String(category.name || '').toLowerCase().includes(normalizedQuery)
    const matchedSites = categoryNameMatch
      ? safeSites
      : safeSites.filter((site) => {
          const haystack = [site.name, site.description, site.url]
            .filter(Boolean)
            .join(' ')
            .toLowerCase()
          return haystack.includes(normalizedQuery)
        })

    if (matchedSites.length > 0) {
      result.push({
        ...category,
        sites: matchedSites
      })
    }
  }

  return result
}

/**
 * Count total valid sites across categories.
 * @param {Array} categories
 * @returns {number}
 */
export function countTotalSites(categories) {
  if (!Array.isArray(categories)) return 0
  return categories.reduce((total, cat) => {
    const sites = Array.isArray(cat?.sites) ? cat.sites : []
    return total + sites.filter((site) => site && isSafeHttpUrl(site.url)).length
  }, 0)
}

/**
 * Determine whether a keyboard event originated inside an editable input/control.
 * @param {EventTarget | null} target
 * @returns {boolean}
 */
export function isEditableTarget(target) {
  if (!target || typeof target !== 'object') return false
  const tagName = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : ''
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true
  }
  return Boolean(target.isContentEditable)
}

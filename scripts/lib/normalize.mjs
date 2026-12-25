/**
 * Normalization, title deduplication, Cambodia time (ICT / UTC+7) helpers,
 * and optional TMDB metadata enrichment.
 */

export const ICT_OFFSET_HOURS = 7;

export const CHAIN_META = {
  legend: {
    id: 'legend',
    name: 'Legend Cinema',
    shortName: 'Legend',
    website: 'https://www.legend.com.kh/',
    accent: '#d9483b',
  },
  sabay: {
    id: 'sabay',
    name: 'Sabay Cinema',
    shortName: 'Sabay',
    website: 'https://www.sabaycinema.com/',
    accent: '#e5a93b',
  },
  prime: {
    id: 'prime',
    name: 'Prime Cineplex',
    shortName: 'Prime',
    website: 'https://primecineplex.com/',
    accent: '#3b9ae1',
  },
};

/**
 * Strip format/edition suffixes and punctuation to build a stable grouping key
 * across Legend, Sabay, and Prime.
 *
 * Examples:
 * - "AVENGERS: Doomsday (Infinity Vision)" -> "avengers doomsday"
 * - "Dune: Part Three "                    -> "dune part three"
 * - "Jumanji: Open World/ JUMANJI: ការ..." -> "jumanji open world"
 */
export function normalizeTitleKey(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return '';

  let title = rawTitle.trim();

  // Prime Cineplex often formats bilingual titles as "Khmer Title (English Title)"
  // e.g. "ពុកម៉ែឈ្នះហើយ (Choose Me)" or "បំពេកូនលើផ្នូរម្ដាយ (Sleeping on Mother s Grave)"
  const khParenMatch = title.match(/^[\u1780-\u17FF\u200B-\u200D\uFEFF\s\d:!?.,\-–—'"’]+?\(([^)]*[A-Za-z][^)]*)\)\s*$/);
  if (khParenMatch) {
    title = khParenMatch[1].trim();
  }

  // Prime Cineplex also concatenates English / Khmer with a slash:
  // "Jumanji: Open World/ JUMANJI: ការគេចចេញដ៏អស្ចារ្យ"
  if (title.includes('/')) {
    const parts = title.split('/').map((p) => p.trim()).filter(Boolean);
    const latinPart = parts.find((p) => /[A-Za-z]/.test(p) && !/[\u1780-\u17FF]/.test(p));
    if (latinPart) {
      title = latinPart;
    } else if (parts[0]) {
      title = parts[0];
    }
  }

  // Strip common cinema format/language suffixes in parentheses or brackets
  title = title.replace(
    /\s*[\(\[]\s*(?:infinity\s*vision|imax|4dx|screenx|3d|2d|atmos|dolby\s*atmos|vip|kh\s*sub|en\s*sub|khmer\s*dub|english|sub\s*kh|re-?release|early\s*screening|midnight\s*screening|special\s*screening)[^)\]]*[\)\]]/gi,
    '',
  );

  // Strip trailing standalone format tokens like "- 3D" or "3D"
  title = title.replace(/\s*[-–—:]?\s*\b(?:4dx|imax|screenx|3d|2d)\b\s*$/i, '');

  // Strip possessive studio prefixes that differ across cinemas (e.g. "Disney's Hexed" vs "Hexed")
  title = title.replace(/^(?:disney'?s|marvel\s*studios'?\s*)\s+/i, '');

  // Normalize "Part One/Two/Three" and Roman numerals after "Part" -> digits
  const wordToNum = {
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    i: '1',
    ii: '2',
    iii: '3',
    iv: '4',
    v: '5',
  };
  title = title.replace(
    /\bpart\s+(one|two|three|four|five|i{1,3}|iv|v)\b/gi,
    (_, token) => `part ${wordToNum[token.toLowerCase()] || token}`,
  );

  // Normalize trailing sequel Roman numerals ("Frozen III" -> "Frozen 3")
  const romanToNum = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6' };
  title = title.replace(
    /\s+(ii|iii|iv|v|vi)\s*$/i,
    (_, token) => ` ${romanToNum[token.toLowerCase()] || token}`,
  );

  // Normalize punctuation and whitespace while preserving Khmer Unicode characters
  return title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/\b([a-z]{2,})\s+s\b/g, '$1s')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Clean a display title (preserving original casing, trimming stray whitespace
 * and separating Khmer secondary title when combined with "/" or "Khmer (English)").
 */
export function splitBilingualTitle(rawTitle) {
  const cleaned = String(rawTitle || '').replace(/\s+/g, ' ').trim();

  // Pattern: "បំពេកូនលើផ្នូរម្ដាយ (Sleeping on Mother s Grave)"
  const khParenMatch = cleaned.match(/^([\u1780-\u17FF\u200B-\u200D\uFEFF\s\d:!?.,\-–—'"’]+?)\s*\(([^)]*[A-Za-z][^)]*)\)\s*$/);
  if (khParenMatch) {
    return {
      title: khParenMatch[2].trim(),
      titleKh: khParenMatch[1].trim(),
    };
  }

  if (!cleaned.includes('/')) {
    return { title: cleaned, titleKh: '' };
  }
  const [first, ...rest] = cleaned.split('/').map((s) => s.trim()).filter(Boolean);
  const second = rest.join(' / ');
  if (/[\u1780-\u17FF]/.test(second) && !/[\u1780-\u17FF]/.test(first)) {
    return { title: first, titleKh: second };
  }
  if (/[\u1780-\u17FF]/.test(first) && !/[\u1780-\u17FF]/.test(second)) {
    return { title: second, titleKh: first };
  }
  return { title: cleaned, titleKh: '' };
}

/**
 * Infer Cambodian city from branch name / address for easy city filtering.
 */
export function inferCity(name = '', address = '') {
  const hay = `${name} ${address}`.toLowerCase();
  if (hay.includes('siem reap') || hay.includes('heritage walk')) return 'Siem Reap';
  if (hay.includes('sihanouk') || hay.includes('preah sihanouk')) return 'Sihanoukville';
  if (hay.includes('poipet')) return 'Poipet';
  if (hay.includes('battambang')) return 'Battambang';
  if (hay.includes('kampot')) return 'Kampot';
  return 'Phnom Penh';
}

/**
 * Normalize genres from semicolon, comma, or slash-delimited strings into a deduplicated array.
 */
export function parseGenres(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(/[;,/|]/);
  const fixes = {
    advanture: 'Adventure',
    'sci-fi': 'Sci-Fi',
    'science fiction': 'Sci-Fi',
  };
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const mapped = fixes[trimmed.toLowerCase()] || trimmed;
    const key = mapped.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(mapped);
    }
  }
  return out;
}

/**
 * Parse runtime string like "2 Hrs 30 mins", "121 mins", or { hour: 2, minute: 30 } into minutes.
 */
export function parseRuntimeMinutes(input) {
  if (typeof input === 'number' && Number.isFinite(input) && input > 0) {
    return Math.round(input);
  }
  if (input && typeof input === 'object') {
    const h = Number(input.hour || 0);
    const m = Number(input.minute || 0);
    const total = h * 60 + m;
    return total > 0 ? total : null;
  }
  if (typeof input === 'string') {
    const hrsMatch = input.match(/(\d+)\s*(?:h|hr|hrs|hour|hours)\b/i);
    const minsMatch = input.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
    if (hrsMatch || minsMatch) {
      const total = Number(hrsMatch?.[1] || 0) * 60 + Number(minsMatch?.[1] || 0);
      return total > 0 ? total : null;
    }
    const bare = Number(input.trim());
    if (Number.isFinite(bare) && bare > 0) return Math.round(bare);
  }
  return null;
}

/**
 * Convert various YouTube URLs (embed, watch, youtu.be) into a clean watch URL.
 */
export function normalizeTrailerUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const embedMatch = trimmed.match(/youtube\.com\/embed\/([A-Za-z0-9_-]{6,})/);
  if (embedMatch) {
    return `https://www.youtube.com/watch?v=${embedMatch[1]}`;
  }
  return trimmed;
}

/**
 * Format a Date (or current time) as YYYY-MM-DD in Cambodia ICT (UTC+7).
 */
export function formatIctDate(date = new Date()) {
  const shifted = new Date(date.getTime() + ICT_OFFSET_HOURS * 3600 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/**
 * Convert a Date or ISO timestamp string into Cambodia ICT (UTC+7) `{ date, time }`.
 * - Timezone-aware strings (`Z` or `±HH:MM`) and `Date` instances are shifted to ICT.
 * - Naive local ISO strings (e.g. "2026-12-21T10:00:00") are preserved verbatim.
 */
export function formatIctDateTime(input) {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    const shiftedIso = new Date(input.getTime() + ICT_OFFSET_HOURS * 3600 * 1000).toISOString();
    return { date: shiftedIso.slice(0, 10), time: shiftedIso.slice(11, 16) };
  }

  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;

    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
      const parsed = new Date(trimmed);
      if (Number.isNaN(parsed.getTime())) return null;
      const shiftedIso = new Date(parsed.getTime() + ICT_OFFSET_HOURS * 3600 * 1000).toISOString();
      return { date: shiftedIso.slice(0, 10), time: shiftedIso.slice(11, 16) };
    }

    const naiveMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/);
    if (!naiveMatch) return null;
    return { date: naiveMatch[1], time: naiveMatch[2] };
  }

  return null;
}

/**
 * Parse a date string like "2026-12-17", "2026-12-17T00:00:00.000+0700",
 * or "Thu, 24 Dec 2026" into YYYY-MM-DD.
 */
export function parseReleaseDate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const isoMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return null;
}

/**
 * Safely encode asset URLs (Prime posters sometimes contain spaces like "17 (3).jpg").
 */
export function normalizeImageUrl(url, baseUrl = '') {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const full = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : baseUrl
      ? `${baseUrl.replace(/\/+$/, '')}/${trimmed.replace(/^\/+/, '')}`
      : trimmed;
  try {
    return encodeURI(decodeURI(full));
  } catch {
    return encodeURI(full);
  }
}

/**
 * Merge normalized per-chain outputs into a unified, deduplicated catalog.
 *
 * Each chainResult has shape:
 * {
 *   chain: 'legend' | 'sabay' | 'prime',
 *   status: 'ok' | 'stale' | 'error',
 *   fetchedAt: ISO string,
 *   error: string | null,
 *   branches: Branch[],
 *   movies: ChainMovie[],
 *   showtimes: Showtime[],
 * }
 */
export function mergeChainCatalogs(chainResults, { generatedAt = new Date().toISOString() } = {}) {
  const sources = {};
  const branches = [];
  const showtimes = [];
  const grouped = new Map();

  for (const result of chainResults) {
    sources[result.chain] = {
      ...CHAIN_META[result.chain],
      status: result.status,
      fetchedAt: result.fetchedAt,
      error: result.error || null,
      branchCount: result.branches.length,
      nowShowingCount: result.movies.filter((m) => m.status === 'now_showing').length,
      comingSoonCount: result.movies.filter((m) => m.status === 'coming_soon').length,
      showtimeCount: result.showtimes.length,
    };

    for (const branch of result.branches) {
      branches.push(branch);
    }

    for (const movie of result.movies) {
      const key = normalizeTitleKey(movie.title) || `${result.chain}:${movie.sourceId}`;
      let entry = grouped.get(key);

      if (!entry) {
        entry = {
          slug: key.replace(/\s+/g, '-') || `${result.chain}-${movie.sourceId}`,
          title: movie.title,
          titleKh: movie.titleKh || null,
          status: movie.status,
          posterUrl: movie.posterUrl || null,
          backdropUrl: movie.backdropUrl || null,
          rating: movie.rating || null,
          runtimeMinutes: movie.runtimeMinutes || null,
          releaseDate: movie.releaseDate || null,
          genres: [...(movie.genres || [])],
          synopsis: movie.synopsis || null,
          trailerUrl: movie.trailerUrl || null,
          tmdb: null,
          chains: [],
          listings: [],
        };
        grouped.set(key, entry);
      } else {
        // Prefer 'now_showing' if any chain is currently screening it
        if (movie.status === 'now_showing') {
          entry.status = 'now_showing';
        }
        // Prefer a cleaner title without parenthetical format tags
        if (
          entry.title.includes('(') &&
          !movie.title.includes('(') &&
          movie.title.length >= 3
        ) {
          entry.title = movie.title;
        }
        if (!entry.titleKh && movie.titleKh && /[\u1780-\u17FF]/.test(movie.titleKh)) {
          entry.titleKh = movie.titleKh;
        }
        // Prefer Legend Vista CDN posters (high-res), then Sabay, then Prime
        if (!entry.posterUrl || (result.chain === 'legend' && movie.posterUrl)) {
          entry.posterUrl = movie.posterUrl || entry.posterUrl;
        }
        if (!entry.backdropUrl && movie.backdropUrl) {
          entry.backdropUrl = movie.backdropUrl;
        }
        if (!entry.rating && movie.rating) entry.rating = movie.rating;
        if (!entry.runtimeMinutes && movie.runtimeMinutes) {
          entry.runtimeMinutes = movie.runtimeMinutes;
        }
        if (movie.releaseDate && (!entry.releaseDate || movie.releaseDate < entry.releaseDate)) {
          entry.releaseDate = movie.releaseDate;
        }
        if (!entry.synopsis && movie.synopsis) entry.synopsis = movie.synopsis;
        if (!entry.trailerUrl && movie.trailerUrl) entry.trailerUrl = movie.trailerUrl;
        if (movie.genres?.length) {
          entry.genres = parseGenres([...entry.genres, ...movie.genres]);
        }
      }

      if (!entry.chains.includes(result.chain)) {
        entry.chains.push(result.chain);
      }

      entry.listings.push({
        chain: result.chain,
        sourceId: movie.sourceId,
        rawTitle: movie.rawTitle || movie.title,
        status: movie.status,
        bookingUrl: movie.bookingUrl || CHAIN_META[result.chain].website,
        isAdvancedTicket: Boolean(movie.isAdvancedTicket),
        formatNote: movie.formatNote || null,
      });
    }

    // Attach unified movie slug to every showtime
    const sourceIdToSlug = new Map();
    for (const movie of result.movies) {
      const key = normalizeTitleKey(movie.title) || `${result.chain}:${movie.sourceId}`;
      const entry = grouped.get(key);
      if (entry) {
        sourceIdToSlug.set(String(movie.sourceId), entry.slug);
      }
    }

    for (const st of result.showtimes) {
      const slug =
        sourceIdToSlug.get(String(st.sourceMovieId)) ||
        normalizeTitleKey(st.movieTitle || '').replace(/\s+/g, '-');
      showtimes.push({
        ...st,
        movieSlug: slug,
      });
    }
  }

  // Sort movies: Now Showing (multi-chain blockbusters first, then newest release),
  // Coming Soon (soonest release date first)
  const movies = Array.from(grouped.values()).sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'now_showing' ? -1 : 1;
    }
    if (a.status === 'now_showing') {
      if (b.chains.length !== a.chains.length) {
        return b.chains.length - a.chains.length;
      }
      return (b.releaseDate || '').localeCompare(a.releaseDate || '') || a.title.localeCompare(b.title);
    }
    // Coming soon: earliest release date first, nulls last
    if (a.releaseDate && b.releaseDate && a.releaseDate !== b.releaseDate) {
      return a.releaseDate.localeCompare(b.releaseDate);
    }
    if (a.releaseDate && !b.releaseDate) return -1;
    if (!a.releaseDate && b.releaseDate) return 1;
    return a.title.localeCompare(b.title);
  });

  // Sort showtimes chronologically
  showtimes.sort((a, b) => {
    const da = `${a.date} ${a.time}`;
    const db = `${b.date} ${b.time}`;
    return da.localeCompare(db) || a.chain.localeCompare(b.chain);
  });

  // Collect all distinct available dates sorted ascending
  const dates = Array.from(new Set(showtimes.map((s) => s.date).filter(Boolean))).sort();

  return {
    schemaVersion: 1,
    generatedAt,
    timezone: 'Asia/Phnom_Penh',
    sources,
    dates,
    branches,
    movies,
    showtimes,
  };
}

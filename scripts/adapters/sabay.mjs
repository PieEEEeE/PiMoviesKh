import { fetchWithRetry } from '../lib/http.mjs';
import {
  inferCity,
  normalizeImageUrl,
  normalizeTitleKey,
  normalizeTrailerUrl,
  parseGenres,
  parseReleaseDate,
  parseRuntimeMinutes,
} from '../lib/normalize.mjs';

const SABAY_BASE = 'https://sabaycinema.com';

/**
 * Parse Sabay's sound/subtitle notation like "EN/KH", "KH/EN", "KH/--".
 */
function parseSabaySound(rawSound) {
  if (!rawSound || typeof rawSound !== 'string') {
    return { language: null, subtitle: null };
  }
  const parts = rawSound.split('/').map((s) => s.trim());
  const clean = (val) => (!val || val === '--' || val.toLowerCase() === 'null' ? null : val);
  return {
    language: clean(parts[0]),
    subtitle: clean(parts[1]),
  };
}

/**
 * Clean Sabay format/category labels like "2D Digital" -> "2D", "Infinity Vision 3D" -> "Infinity Vision 3D".
 */
function cleanSabayFormat(category = '', title = '') {
  const cat = String(category || '').trim();
  if (cat) {
    if (/^2d\s+digital$/i.test(cat)) return '2D';
    if (/^3d\s+digital$/i.test(cat)) return '3D';
    return cat;
  }
  const match = String(title || '').match(/\(([^)]+)\)/);
  if (match && /infinity\s*vision|4dx|imax|screenx|3d|vip/i.test(match[1])) {
    return match[1].trim();
  }
  return '2D';
}

/**
 * Pure parser for Sabay Cinema API payloads:
 * - /api/cinema
 * - /api/movie?category=now%20showing
 * - /api/movie?category=coming%20soon
 * - /api/show-movie?date=... (full multi-date hall + session schedules)
 */
export function parseSabayPayload({
  cinemas = [],
  nowShowing = [],
  comingSoon = [],
  showMovieByDate = [],
  fetchedAt = new Date().toISOString(),
}) {
  const cinemaItems = Array.isArray(cinemas) ? cinemas : cinemas?.items || [];
  const branchById = new Map();
  const branchByName = new Map();

  const branches = cinemaItems.map((c) => {
    const sourceId = String(c.id);
    const branch = {
      id: `sabay:${sourceId}`,
      chain: 'sabay',
      sourceId,
      name: String(c.name || '').trim(),
      nameKh: c.nameAlt ? String(c.nameAlt).trim() : null,
      address: String(c.address_details_en || c.address_details || '').trim() || null,
      city: inferCity(c.name, c.address_details_en || c.address_details),
      phone: c.tel ? String(c.tel).trim() : null,
    };
    branchById.set(sourceId, branch);
    branchByName.set(branch.name.toLowerCase(), branch);
    return branch;
  });

  const seenIds = new Set();
  const movieById = new Map();
  const movieByExactTitle = new Map();
  const movieByNormTitle = new Map();
  const movies = [];

  const addMovie = (raw, status) => {
    const title = String(raw.name || raw.title || '').replace(/\s+/g, ' ').trim();
    const sourceId = String(raw.id || raw.movieCode || normalizeTitleKey(title) || '');
    if (!sourceId || seenIds.has(sourceId)) return movieById.get(sourceId);
    seenIds.add(sourceId);

    const rawKh = String(raw.nameKh || raw.titleKh || '').replace(/\s+/g, ' ').trim();
    const titleKh = rawKh && rawKh !== title && /[\u1780-\u17FF]/.test(rawKh) ? rawKh : null;
    const formatHint = cleanSabayFormat(raw.category, title);

    const movie = {
      chain: 'sabay',
      sourceId,
      title,
      rawTitle: title,
      titleKh,
      status,
      posterUrl: normalizeImageUrl(raw.posterImage || raw.image, SABAY_BASE),
      backdropUrl: null,
      rating: raw.rating ? String(raw.rating).trim() : null,
      runtimeMinutes: parseRuntimeMinutes(raw.duration || raw.durations),
      releaseDate: parseReleaseDate(raw.releaseDate),
      genres: parseGenres(raw.tag || raw.genre),
      synopsis: raw.synopsis ? String(raw.synopsis).trim() : null,
      trailerUrl: normalizeTrailerUrl(raw.trailerVideo),
      bookingUrl: /^HO\d+/i.test(sourceId)
        ? `${SABAY_BASE}/showtime?movies=${encodeURIComponent(sourceId)}`
        : `${SABAY_BASE}/showtime`,
      isAdvancedTicket: Boolean(raw.isAdvancedTicket),
      formatNote: formatHint !== '2D' ? formatHint : null,
    };

    movieById.set(sourceId, movie);
    if (title) {
      movieByExactTitle.set(title.toLowerCase(), movie);
      const normKey = normalizeTitleKey(title);
      if (normKey && !movieByNormTitle.has(normKey)) {
        movieByNormTitle.set(normKey, movie);
      }
    }
    movies.push(movie);
    return movie;
  };

  for (const raw of nowShowing) addMovie(raw, 'now_showing');
  for (const raw of comingSoon) addMovie(raw, 'coming_soon');

  const showtimes = [];
  const seenSessionIds = new Set();

  for (const datePayload of showMovieByDate) {
    const locations = Array.isArray(datePayload) ? datePayload : [];
    for (const loc of locations) {
      const locationName = String(loc.location || '').trim();
      for (const theater of loc.theaters || []) {
        const cinemaId = String(theater.cinema_id || '');
        const branch =
          branchById.get(cinemaId) ||
          branchByName.get(locationName.toLowerCase()) || {
            id: `sabay:${cinemaId || locationName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            name: locationName || 'Sabay Cinema',
            city: inferCity(locationName),
          };
        const hallName = theater.name ? String(theater.name).trim() : null;

        for (const m of theater.movies || []) {
          const title = String(m.title || '').replace(/\s+/g, ' ').trim();
          const matchedMovie =
            movieByExactTitle.get(title.toLowerCase()) ||
            movieByNormTitle.get(normalizeTitleKey(title)) ||
            addMovie(m, 'now_showing');

          const format = cleanSabayFormat(m.category, title);
          const sound = parseSabaySound(m.sound || m.system);

          for (const slot of m.movies || []) {
            const rawTime = String(slot.showTime || '');
            const date = rawTime.length >= 10 ? rawTime.slice(0, 10) : null;
            const time = rawTime.length >= 16 ? rawTime.slice(11, 16) : null;
            if (!date || !time) continue;

            const sessionId = String(slot.sessionId || `${cinemaId}-${matchedMovie.sourceId}-${date}-${time}`);
            const stId = `sabay:${cinemaId}:${sessionId}`;
            if (seenSessionIds.has(stId)) continue;
            seenSessionIds.add(stId);

            showtimes.push({
              id: stId,
              chain: 'sabay',
              sourceMovieId: matchedMovie.sourceId,
              movieTitle: matchedMovie.title,
              branchId: branch.id,
              branchName: branch.name,
              city: branch.city,
              date,
              time,
              format,
              hall: hallName,
              language: sound.language,
              subtitle: sound.subtitle,
              tags: [],
              status: 'available',
              bookingUrl: matchedMovie.bookingUrl,
            });
          }
        }
      }
    }
  }

  return {
    chain: 'sabay',
    status: 'ok',
    fetchedAt,
    error: null,
    branches,
    movies,
    showtimes,
  };
}

/**
 * Live fetch adapter for Sabay Cinema using /api/date-show-movie + /api/show-movie.
 */
export async function fetchSabay({ maxDates = 7 } = {}) {
  const [cinemasPayload, nowShowing, comingSoon, availableDates] = await Promise.all([
    fetchWithRetry(`${SABAY_BASE}/api/cinema`),
    fetchWithRetry(`${SABAY_BASE}/api/movie?category=now%20showing`),
    fetchWithRetry(`${SABAY_BASE}/api/movie?category=coming%20soon`),
    fetchWithRetry(`${SABAY_BASE}/api/date-show-movie`),
  ]);

  const dates = (Array.isArray(availableDates) ? availableDates : []).slice(0, maxDates);
  const dateResponses = await Promise.allSettled(
    dates.map((dateStr) =>
      fetchWithRetry(`${SABAY_BASE}/api/show-movie?date=${encodeURIComponent(dateStr)}`),
    ),
  );

  const showMovieByDate = dateResponses
    .filter((r) => r.status === 'fulfilled' && Array.isArray(r.value))
    .map((r) => r.value);

  return parseSabayPayload({
    cinemas: cinemasPayload?.items || [],
    nowShowing: Array.isArray(nowShowing) ? nowShowing : [],
    comingSoon: Array.isArray(comingSoon) ? comingSoon : [],
    showMovieByDate,
    fetchedAt: new Date().toISOString(),
  });
}

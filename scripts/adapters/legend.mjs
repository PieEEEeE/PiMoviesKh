import { fetchWithRetry } from '../lib/http.mjs';
import {
  formatIctDateTime,
  inferCity,
  normalizeImageUrl,
  normalizeTrailerUrl,
  parseGenres,
  parseReleaseDate,
  parseRuntimeMinutes,
} from '../lib/normalize.mjs';

const LEGEND_API_BASE = 'https://www.legend.com.kh/api/gummy';
const LEGEND_MAX_LIMIT = 100; // Legend API returns empty rows if limit > 100

/**
 * Fetch all pages from a Legend paginated endpoint (`{ rows, count }`).
 */
async function fetchPaginated(path, extraParams = {}) {
  const rows = [];
  let offset = 0;
  let total = Infinity;

  while (offset < total) {
    const params = new URLSearchParams({
      ...extraParams,
      limit: String(LEGEND_MAX_LIMIT),
      offset: String(offset),
    });
    const payload = await fetchWithRetry(`${LEGEND_API_BASE}${path}?${params.toString()}`);
    const batch = Array.isArray(payload?.rows) ? payload.rows : [];
    const count = Number(payload?.count);

    rows.push(...batch);

    if (Number.isFinite(count) && count >= 0) {
      total = count;
    } else {
      break;
    }

    if (batch.length === 0 || rows.length >= total) {
      break;
    }
    offset += batch.length;
  }

  return rows;
}

/**
 * Parse Legend's session attributes into structured format/language/subtitle metadata.
 */
function parseSessionAttributes(attributes = [], formatName = '') {
  const shortNames = (Array.isArray(attributes) ? attributes : [])
    .map((a) => String(a?.shortName || '').trim())
    .filter(Boolean);

  let subtitle = null;
  let language = null;
  const tags = [];

  for (const name of shortNames) {
    const lower = name.toLowerCase();
    if (lower.includes('sub')) {
      subtitle = name.replace(/\s*sub\s*/i, '').trim() || name;
    } else if (lower.includes('lang') || lower.includes('dub')) {
      language = name.replace(/\s*lang\s*/i, '').trim() || name;
    } else if (!lower.includes('format') && lower !== 'regular') {
      tags.push(name);
    }
  }

  return {
    format: (formatName || '').trim() || shortNames.find((n) => /2d|3d|4dx|imax|screenx/i.test(n)) || '2D',
    language,
    subtitle,
    tags,
  };
}

/**
 * Pure parser for Legend Cinema API payloads (easy to unit-test with fixtures).
 */
export function parseLegendPayload({
  cinemas = [],
  nowShowing = [],
  comingSoon = [],
  sessions = [],
  fetchedAt = new Date().toISOString(),
}) {
  const branchByProviderId = new Map();
  const branches = cinemas.map((c) => {
    const providerId = String(c.cinemaProviderCinemaId || c.id);
    const branch = {
      id: `legend:${providerId}`,
      chain: 'legend',
      sourceId: providerId,
      name: String(c.name || '').trim(),
      nameKh: null,
      address: String(c.address || '').trim() || null,
      city: inferCity(c.name, c.address),
      openHour: c.openHour || null,
      closeHour: c.closeHour || null,
      halls: Number(c.numberOfHalls) || null,
      providerCode: c.cinemaProvider?.code || 'legend',
    };
    branchByProviderId.set(providerId, branch);
    return branch;
  });

  const seenMovieIds = new Set();
  const movieById = new Map();
  const movies = [];

  const addMovie = (raw, status) => {
    const id = String(raw.id || raw.vistaFilmId || raw.hopk || raw.filmHOPK);
    if (!id || seenMovieIds.has(id)) return;
    seenMovieIds.add(id);

    const vistaId = raw.vistaFilmId || raw.hopk || raw.filmHOPK || raw.cinemaProviderFilmId || null;
    const bookingUrl =
      raw.shareUrl ||
      (vistaId
        ? `https://www.legend.com.kh/movies/${encodeURIComponent(vistaId)}`
        : 'https://www.legend.com.kh/');

    const movie = {
      chain: 'legend',
      sourceId: id,
      vistaId,
      title: String(raw.title || '').replace(/\s+/g, ' ').trim(),
      rawTitle: String(raw.title || '').trim(),
      titleKh: null,
      status,
      posterUrl: normalizeImageUrl(raw.bannerImageUrl),
      backdropUrl: normalizeImageUrl(raw.backdropImageUrl),
      rating: raw.rating ? String(raw.rating).trim() : null,
      runtimeMinutes: parseRuntimeMinutes(raw.runTime),
      releaseDate: parseReleaseDate(raw.openingDate),
      genres: parseGenres(raw.genreName),
      synopsis:
        raw.synopsis && !/^(?:n\/?a|tba|tbd|none|null|-+)$/i.test(String(raw.synopsis).trim())
          ? String(raw.synopsis).trim()
          : null,
      trailerUrl: normalizeTrailerUrl(raw.trailerUrl),
      bookingUrl,
      isAdvancedTicket: Boolean(raw.isAdvancedTicket),
    };

    movieById.set(id, movie);
    movies.push(movie);
  };

  for (const raw of nowShowing) addMovie(raw, 'now_showing');
  for (const raw of comingSoon) addMovie(raw, 'coming_soon');

  const showtimes = [];
  for (const s of sessions) {
    // Legend's startTime is a true UTC ISO timestamp (e.g. "2026-12-21T02:30:00.000Z"
    // for a 09:30 AM Cambodia ICT screening). Convert to ICT (UTC+7).
    const ict = formatIctDateTime(s.startTime);
    const date = ict?.date || s.sessionBusinessDate;
    const time = ict?.time || null;
    if (!date || !time) continue;

    const providerCinemaId = String(s.cinemaProviderCinemaId || s.cinemaOperatorCode || '');
    const branch = branchByProviderId.get(providerCinemaId);
    const movie = movieById.get(String(s.scheduledFilmId));
    const attrs = parseSessionAttributes(s.attributes, s.formatName);

    showtimes.push({
      id: `legend:${s.id || s.cinemaProviderSessionId}`,
      chain: 'legend',
      sourceMovieId: String(s.scheduledFilmId || ''),
      movieTitle: movie?.title || null,
      branchId: branch?.id || `legend:${providerCinemaId}`,
      branchName: branch?.name || providerCinemaId,
      city: branch?.city || 'Phnom Penh',
      date,
      time,
      format: attrs.format,
      hall: s.screenName || (s.screenNumber ? `Hall ${s.screenNumber}` : null),
      language: attrs.language,
      subtitle: attrs.subtitle,
      tags: attrs.tags,
      status: 'available',
      bookingUrl: movie?.bookingUrl || 'https://www.legend.com.kh/',
    });
  }

  return {
    chain: 'legend',
    status: 'ok',
    fetchedAt,
    error: null,
    branches,
    movies,
    showtimes,
  };
}

/**
 * Live fetch adapter for Legend Cinema.
 */
export async function fetchLegend({ maxDates = 7 } = {}) {
  const [cinemas, nowShowing, comingSoon, filterDates] = await Promise.all([
    fetchWithRetry(`${LEGEND_API_BASE}/v1/cinemas`),
    fetchPaginated('/v1/movies/now-showing'),
    fetchPaginated('/v1/movies/coming-soon'),
    fetchWithRetry(`${LEGEND_API_BASE}/v1/movies/filter-date`),
  ]);

  const activeDates = (Array.isArray(filterDates) ? filterDates : [])
    .filter((d) => d?.hasSession && d?.date)
    .slice(0, maxDates)
    .map((d) => d.date);

  const sessionBatches = await Promise.all(
    activeDates.map((dateIso) =>
      fetchPaginated('/v1/film-sessions', { date: dateIso }),
    ),
  );

  const sessions = sessionBatches.flat();

  return parseLegendPayload({
    cinemas: Array.isArray(cinemas) ? cinemas : [],
    nowShowing,
    comingSoon,
    sessions,
    fetchedAt: new Date().toISOString(),
  });
}

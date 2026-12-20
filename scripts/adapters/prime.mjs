import * as cheerio from 'cheerio';
import { fetchWithRetry } from '../lib/http.mjs';
import {
  formatIctDate,
  normalizeImageUrl,
  parseGenres,
  parseReleaseDate,
  parseRuntimeMinutes,
  splitBilingualTitle,
} from '../lib/normalize.mjs';

const PRIME_BASE = 'https://primecineplex.com';

const BRANCH_ALIASES = {
  samai: {
    sourceId: 'samai',
    name: 'Prime Cineplex Samai Square',
    address: 'Samai Square, Toul Kork, Phnom Penh',
    city: 'Phnom Penh',
  },
  'prime cineplex samai square': {
    sourceId: 'samai',
    name: 'Prime Cineplex Samai Square',
    address: 'Samai Square, Toul Kork, Phnom Penh',
    city: 'Phnom Penh',
  },
  'tl sky mall': {
    sourceId: 'tl-sky-mall',
    name: 'Prime Cineplex TL Sky Mall',
    address: 'TL Sky Mall, Choam Chao, Phnom Penh',
    city: 'Phnom Penh',
  },
  'prime cineplex tl sky mall': {
    sourceId: 'tl-sky-mall',
    name: 'Prime Cineplex TL Sky Mall',
    address: 'TL Sky Mall, Choam Chao, Phnom Penh',
    city: 'Phnom Penh',
  },
};

const HALL_CODE_MAP = {
  H1: 'Hall 1',
  H2: 'Hall 2',
  H3: 'Hall 3',
  H4: 'Hall 4',
  H5: 'Hall 5',
  VC: 'VIP Couple Hall',
  VS: 'VIP Sofa Hall',
};

const MONTHS = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/**
 * Resolve a Prime tab label like "Sun, 20 - Dec" into YYYY-MM-DD relative to referenceDate.
 */
function resolveTabDate(label, referenceIctDate) {
  const match = String(label || '').match(/(\d{1,2})\s*[- ]\s*([A-Za-z]{3})/);
  if (!match) return null;
  const day = Number(match[1]);
  const monthIdx = MONTHS[match[2].toLowerCase()];
  if (monthIdx === undefined) return null;

  const [refY, refM] = referenceIctDate.split('-').map(Number);
  let year = refY;
  // Handle late-December -> early-January rollover
  if (refM === 12 && monthIdx === 0) year += 1;
  if (refM === 1 && monthIdx === 11) year -= 1;

  return `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Parse Prime's ShoppingCart ShowDate query param: "12/20/2026 6:30:00 PM" -> { date, time }.
 */
function parsePrimeShowDate(raw) {
  const match = String(raw || '').match(
    /(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)/i,
  );
  if (!match) return null;
  const [, mm, dd, yyyy, hhRaw, min, ampm] = match;
  let hh = Number(hhRaw);
  const period = ampm.toUpperCase();
  if (period === 'PM' && hh < 12) hh += 12;
  if (period === 'AM' && hh === 12) hh = 0;

  return {
    date: `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`,
    time: `${String(hh).padStart(2, '0')}:${min}`,
  };
}

/**
 * Parse format + rating badge like "3D-PG", "2D-SC-12", "2D-NC15".
 */
function parseFormatRatingBadge(text = '') {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  const match = cleaned.match(/^(2D|3D|4DX|IMAX)\s*[-–]\s*(.+)$/i);
  if (match) {
    return {
      format: match[1].toUpperCase(),
      rating: match[2].trim(),
    };
  }
  return {
    format: cleaned || '2D',
    rating: null,
  };
}

function resolveBranch(rawLabel) {
  const cleaned = String(rawLabel || '').replace(/\s+/g, ' ').trim();
  const alias = BRANCH_ALIASES[cleaned.toLowerCase()];
  if (alias) {
    return {
      id: `prime:${alias.sourceId}`,
      chain: 'prime',
      ...alias,
      nameKh: null,
    };
  }
  const slug = cleaned.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'main';
  return {
    id: `prime:${slug}`,
    chain: 'prime',
    sourceId: slug,
    name: cleaned || 'Prime Cineplex',
    nameKh: null,
    address: null,
    city: 'Phnom Penh',
  };
}

/**
 * Pure HTML parser for Prime Cineplex homepage + upcoming page.
 */
export function parsePrimeHtml({
  homeHtml = '',
  upcomingHtml = '',
  referenceDate = new Date(),
  fetchedAt = new Date().toISOString(),
}) {
  const referenceIctDate =
    typeof referenceDate === 'string' ? referenceDate.slice(0, 10) : formatIctDate(referenceDate);

  const $ = cheerio.load(homeHtml);
  const branchMap = new Map();
  const movieMap = new Map();
  const showtimes = [];
  const seenShowtimeIds = new Set();

  // Discover tab IDs and their dates
  const tabs = [];
  $('ul.tab-nav2 li[role="tab"] a, [role="tablist"] li a[href^="#tab_"]').each((_, el) => {
    const href = $(el).attr('href') || '';
    const label = $(el).text().trim();
    const tabDate = resolveTabDate(label, referenceIctDate);
    if (href.startsWith('#')) {
      tabs.push({ selector: href, label, date: tabDate });
    }
  });

  // Fallback if tab headers are missing in partial HTML snippets
  if (tabs.length === 0) {
    $('[id^="tab_"]').each((_, el) => {
      const id = $(el).attr('id');
      if (id) tabs.push({ selector: `#${id}`, label: id, date: referenceIctDate });
    });
  }

  for (const tab of tabs) {
    let cards = $(`${tab.selector} #posts > div.col-md-3`);
    if (cards.length === 0) {
      cards = $(`${tab.selector} > div.col-md-3, ${tab.selector} div.col-md-3`);
    }

    cards.each((_, cardEl) => {
      const $card = $(cardEl);
      const badgeText = $card.find('.row.text-excerpt .col-2').first().text().trim();
      const rawTitleText = $card.find('.row.text-excerpt .col-10').first().text().trim();
      const posterAnchor = $card.find('a.sammoviemousehover-sam, a[href*="GetMovieDetails"]').first();
      const detailsHref = posterAnchor.attr('href') || '';
      const eventIdMatch = detailsHref.match(/EventID=(\d+)/i);
      const posterSrc = posterAnchor.find('img').attr('src') || $card.find('img').first().attr('src');

      if (!rawTitleText && !eventIdMatch) return;

      const { format: badgeFormat, rating: badgeRating } = parseFormatRatingBadge(badgeText);
      const { title, titleKh } = splitBilingualTitle(rawTitleText);
      const eventId = eventIdMatch ? eventIdMatch[1] : title.toLowerCase().replace(/[^a-z0-9]+/g, '-');

      let movie = movieMap.get(eventId);
      if (!movie) {
        movie = {
          chain: 'prime',
          sourceId: eventId,
          title,
          rawTitle: rawTitleText,
          titleKh: titleKh || null,
          status: 'now_showing',
          posterUrl: normalizeImageUrl(posterSrc, PRIME_BASE),
          backdropUrl: null,
          rating: badgeRating,
          runtimeMinutes: null,
          releaseDate: null,
          genres: [],
          synopsis: null,
          trailerUrl: null,
          bookingUrl: `${PRIME_BASE}/`,
          isAdvancedTicket: false,
        };
        movieMap.set(eventId, movie);
      }

      // Parse branches & showtimes within card
      $card.find('.col-md-5 > .col-6, .col-6:has(.sambranchbg)').each((__, branchBlockEl) => {
        const $block = $(branchBlockEl);
        const branchLabel = $block.find('.sambranchbg').first().text().trim();
        if (!branchLabel) return;

        let branch = resolveBranch(branchLabel);
        branchMap.set(branch.id, branch);

        $block.find('a').each((___, linkEl) => {
          const $link = $(linkEl);
          const href = $link.attr('href') || '';
          const linkText = $link.text().replace(/\s+/g, ' ').trim();

          if (href.startsWith('/ShoppingCart/Index')) {
            const queryIdx = href.indexOf('?');
            const params = new URLSearchParams(queryIdx >= 0 ? href.slice(queryIdx + 1) : '');
            const showId = params.get('ShowID');
            const theatreName = params.get('TheatreName');
            const parsedDate = parsePrimeShowDate(params.get('ShowDate'));
            const runtime = parseRuntimeMinutes(params.get('RunTime'));
            const genres = parseGenres(params.get('Genre'));
            const rating = params.get('RatingDescription')?.trim();
            const showCategory = params.get('ShowCategory')?.trim();
            const auditorium = params.get('AuditoriumName')?.trim();
            const subtitle = params.get('Subtitle')?.trim();
            const occupancy = params.get('occupancy')?.trim();

            if (theatreName) {
              branch = resolveBranch(theatreName);
              branchMap.set(branch.id, branch);
            }
            if (runtime && !movie.runtimeMinutes) movie.runtimeMinutes = runtime;
            if (genres.length && movie.genres.length === 0) movie.genres = genres;
            if (rating && !movie.rating) movie.rating = rating;

            const date = parsedDate?.date || tab.date;
            const time = parsedDate?.time || linkText.match(/(\d{1,2}:\d{2})/)?.[1];
            if (!date || !time) return;

            const stId = `prime:${showId || `${eventId}-${branch.sourceId}-${date}-${time}`}`;
            if (seenShowtimeIds.has(stId)) return;
            seenShowtimeIds.add(stId);

            showtimes.push({
              id: stId,
              chain: 'prime',
              sourceMovieId: eventId,
              movieTitle: movie.title,
              branchId: branch.id,
              branchName: branch.name,
              city: branch.city,
              date,
              time,
              format: showCategory || badgeFormat || '2D',
              hall: auditorium || null,
              language: null,
              subtitle: subtitle || null,
              tags: occupancy ? [occupancy] : [],
              status: occupancy?.toLowerCase().includes('sold') ? 'sold_out' : 'available',
              bookingUrl: `${PRIME_BASE}${href}`,
            });
          } else if (linkText) {
            // Past or sold-out slot: e.g. "09:30 H1"
            const slotMatch = linkText.match(/^(\d{1,2}:\d{2})\s*([A-Za-z0-9]+)?/);
            if (!slotMatch || !tab.date) return;
            const time = slotMatch[1].padStart(5, '0');
            const hallCode = (slotMatch[2] || '').toUpperCase();
            const hall = HALL_CODE_MAP[hallCode] || hallCode || null;

            const stId = `prime:off:${eventId}-${branch.sourceId}-${tab.date}-${time}-${hallCode}`;
            if (seenShowtimeIds.has(stId)) return;
            seenShowtimeIds.add(stId);

            showtimes.push({
              id: stId,
              chain: 'prime',
              sourceMovieId: eventId,
              movieTitle: movie.title,
              branchId: branch.id,
              branchName: branch.name,
              city: branch.city,
              date: tab.date,
              time,
              format: badgeFormat || '2D',
              hall,
              language: null,
              subtitle: null,
              tags: [],
              status: 'past_or_sold_out',
              bookingUrl: `${PRIME_BASE}/`,
            });
          }
        });
      });
    });
  }

  // Parse Coming Soon (/Home/Upcoming)
  if (upcomingHtml) {
    const $u = cheerio.load(upcomingHtml);
    let upcomingCards = $u('div.column:has(.sammovieindexcomingsoon)');
    if (upcomingCards.length === 0) {
      upcomingCards = $u('#posts > div.col-md-3');
    }
    if (upcomingCards.length === 0) {
      upcomingCards = $u('div.col-md-3:has(.sammovieindexcomingsoon)');
    }
    if (upcomingCards.length === 0) {
      // Support unit-test snippets where card children are wrapped directly
      upcomingCards = $u('body').has('.sammovieindexcomingsoon');
    }

    upcomingCards.each((_, cardEl) => {
      const $card = $u(cardEl);
      const badgeText = $card.find('.row.text-excerpt .col-3').first().text().trim();
      const rawTitleText = $card.find('.row.text-excerpt .col-9').first().text().trim();
      const anchor = $card.find('a[href*="EventID="]').first();
      const href = anchor.attr('href') || '';
      const eventIdMatch = href.match(/EventID=(\d+)/i);
      const posterSrc = anchor.find('img').attr('src') || $card.find('img').first().attr('src');

      if (!rawTitleText && !eventIdMatch) return;

      const { title, titleKh } = splitBilingualTitle(rawTitleText);
      const eventId = eventIdMatch ? eventIdMatch[1] : `upcoming-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
      if (movieMap.has(eventId)) return;

      const { rating } = parseFormatRatingBadge(badgeText);
      const meta = {};
      $card.find('.sammovieindexcomingsoon').each((__, rowEl) => {
        const text = $u(rowEl).text().replace(/\s+/g, ' ').trim();
        const colonIdx = text.indexOf(':');
        if (colonIdx > 0) {
          const key = text.slice(0, colonIdx).trim().toLowerCase();
          const val = text.slice(colonIdx + 1).trim();
          meta[key] = val;
        }
      });

      movieMap.set(eventId, {
        chain: 'prime',
        sourceId: eventId,
        title,
        rawTitle: rawTitleText,
        titleKh: titleKh || null,
        status: 'coming_soon',
        posterUrl: normalizeImageUrl(posterSrc, PRIME_BASE),
        backdropUrl: null,
        rating,
        runtimeMinutes: parseRuntimeMinutes(meta.duration),
        releaseDate: parseReleaseDate(meta['release date']),
        genres: parseGenres(meta.genre),
        synopsis: null,
        trailerUrl: null,
        bookingUrl: `${PRIME_BASE}/Home/Upcoming`,
        isAdvancedTicket: false,
      });
    });
  }

  return {
    chain: 'prime',
    status: 'ok',
    fetchedAt,
    error: null,
    branches: Array.from(branchMap.values()),
    movies: Array.from(movieMap.values()),
    showtimes,
  };
}

/**
 * Live fetch adapter for Prime Cineplex.
 */
export async function fetchPrime() {
  const [homeHtml, upcomingHtml] = await Promise.all([
    fetchWithRetry(`${PRIME_BASE}/`, { responseType: 'text', timeoutMs: 20000 }),
    fetchWithRetry(`${PRIME_BASE}/Home/Upcoming`, { responseType: 'text', timeoutMs: 20000 }).catch(
      () => '',
    ),
  ]);

  return parsePrimeHtml({
    homeHtml,
    upcomingHtml,
    referenceDate: new Date(),
    fetchedAt: new Date().toISOString(),
  });
}

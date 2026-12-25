/**
 * PiMoviesKh Frontend Application
 * Pure ES Modules — reads static normalized JSON from ./data/movies.json
 */

const CHAIN_LABELS = {
  legend: 'Legend Cinema',
  sabay: 'Sabay Cinema',
  prime: 'Prime Cineplex',
};

const CHAIN_SHORT = {
  legend: 'Legend',
  sabay: 'Sabay',
  prime: 'Prime',
};

const FORMAT_BUCKETS = [
  { id: '2D', label: '2D', test: (f) => /\b2d\b/i.test(f) && !/imax|4dx|screenx/i.test(f) },
  { id: '3D', label: '3D', test: (f) => /\b3d\b/i.test(f) },
  { id: 'IMAX', label: 'IMAX', test: (f) => /imax/i.test(f) },
  { id: '4DX', label: '4DX', test: (f) => /4dx/i.test(f) },
  { id: 'ScreenX', label: 'ScreenX', test: (f) => /screenx/i.test(f) },
  { id: 'Infinity Vision', label: 'Infinity Vision', test: (f) => /infinity\s*vision/i.test(f) },
];

const SORT_OPTIONS = {
  now_showing: [
    { value: 'showtimes', label: 'Most Showtimes' },
    { value: 'next', label: 'Soonest Screening' },
    { value: 'release', label: 'Newest Release' },
    { value: 'title', label: 'Title (A–Z)' },
  ],
  coming_soon: [
    { value: 'release_asc', label: 'Earliest Release' },
    { value: 'chains', label: 'Most Cinemas' },
    { value: 'title', label: 'Title (A–Z)' },
  ],
};

const state = {
  catalog: null,
  branchById: new Map(),
  branchByName: new Map(),
  mode: 'now_showing',
  view: 'grid',
  chain: 'all',
  city: 'all',
  branch: 'all',
  format: 'all',
  genre: 'all',
  sort: 'showtimes',
  date: 'all',
  defaultDate: 'all',
  query: '',
  activeMovieSlug: null,
  modalDate: 'all',
  modalChain: 'all',
  modalFormat: 'all',
  hidePassed: true,
};

const els = {
  tabNowShowing: document.getElementById('tab-now-showing'),
  tabComingSoon: document.getElementById('tab-coming-soon'),
  countNowShowing: document.getElementById('count-now-showing'),
  countComingSoon: document.getElementById('count-coming-soon'),
  syncStatusSummary: document.getElementById('sync-status-summary'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeToggleLabel: document.getElementById('theme-toggle-label'),
  pageHeading: document.getElementById('page-heading'),
  statMovies: document.getElementById('stat-movies'),
  statBranches: document.getElementById('stat-branches'),
  statShowtimes: document.getElementById('stat-showtimes'),
  statShowtimesLabel: document.getElementById('stat-showtimes-label'),
  chainButtons: Array.from(document.querySelectorAll('[data-chain]')),
  cityFilter: document.getElementById('city-filter'),
  branchFilter: document.getElementById('branch-filter'),
  branchFilterWrap: document.getElementById('branch-filter-wrap'),
  formatFilter: document.getElementById('format-filter'),
  formatFilterWrap: document.getElementById('format-filter-wrap'),
  genreFilter: document.getElementById('genre-filter'),
  sortSelect: document.getElementById('sort-select'),
  movieSearch: document.getElementById('movie-search'),
  dateStripRow: document.getElementById('date-strip-row'),
  dateStrip: document.getElementById('date-strip'),
  resultsSummary: document.getElementById('results-summary'),
  ictClock: document.getElementById('ict-clock'),
  resetFiltersBtn: document.getElementById('reset-filters-btn'),
  emptyResetBtn: document.getElementById('empty-reset-btn'),
  viewButtons: Array.from(document.querySelectorAll('[data-view]')),
  movieGrid: document.getElementById('movie-grid'),
  emptyState: document.getElementById('empty-state'),
  footerSources: document.getElementById('footer-sources'),
  movieModal: document.getElementById('movie-modal'),
  modalContent: document.getElementById('modal-content'),
  modalCloseBtn: document.getElementById('modal-close-btn'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanSynopsis(text) {
  if (!text || typeof text !== 'string') return null;
  const trimmed = text.trim();
  if (!trimmed || /^(?:n\/?a|tba|tbd|none|null|-+|—+)$/i.test(trimmed)) return null;
  return trimmed;
}

function getNowIct() {
  const now = new Date();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Phnom_Penh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return { date, time };
}

function isSlotPassed(slot, nowIct = getNowIct()) {
  if (slot.status === 'past_or_sold_out') return true;
  if (!slot.date || !slot.time) return false;
  if (slot.date < nowIct.date) return true;
  if (slot.date === nowIct.date && slot.time < nowIct.time) return true;
  return false;
}

function matchesFormatFilter(rawFormat, selectedFormat) {
  if (!selectedFormat || selectedFormat === 'all') return true;
  const bucket = FORMAT_BUCKETS.find((b) => b.id === selectedFormat);
  if (bucket) return bucket.test(String(rawFormat || ''));
  return String(rawFormat || '').toLowerCase() === selectedFormat.toLowerCase();
}

function extractPremiumFormats(showtimes) {
  const seen = new Set();
  const premiumOrder = ['IMAX', '4DX', 'ScreenX', 'Infinity Vision', '3D'];
  for (const st of showtimes) {
    const f = String(st.format || '');
    for (const label of premiumOrder) {
      const bucket = FORMAT_BUCKETS.find((b) => b.id === label);
      if (bucket && bucket.test(f)) seen.add(label);
    }
  }
  return premiumOrder.filter((p) => seen.has(p));
}

function formatRuntime(minutes) {
  if (!minutes || !Number.isFinite(minutes)) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function formatTime12h(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${mStr} ${suffix}`;
}

function formatIctTimestamp(iso) {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return (
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Phnom_Penh',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' ICT'
  );
}

function formatDateBadge(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(dt);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(dt);

  const { date: todayIct } = getNowIct();
  const [ty, tm, td] = todayIct.split('-').map(Number);
  const tomorrowDt = new Date(Date.UTC(ty, tm - 1, td + 1));
  const tomorrowIct = tomorrowDt.toISOString().slice(0, 10);

  const dayLabel = isoDate === todayIct ? 'Today' : isoDate === tomorrowIct ? 'Tomorrow' : weekday;

  return {
    dayLabel,
    dateNum: `${String(d).padStart(2, '0')} ${month}`,
  };
}

function formatReleaseDate(isoDate) {
  if (!isoDate) return 'TBA';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function formatReleaseCountdown(isoDate) {
  if (!isoDate) return null;
  const { date: todayIct } = getNowIct();
  const [y1, m1, d1] = todayIct.split('-').map(Number);
  const [y2, m2, d2] = isoDate.split('-').map(Number);
  if (!y2 || !m2 || !d2) return null;
  const diffDays = Math.round(
    (Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / (24 * 3600 * 1000),
  );
  if (diffDays < 0) return null;
  if (diffDays === 0) return 'Opens Today';
  if (diffDays === 1) return 'Opens Tomorrow';
  if (diffDays <= 14) return `In ${diffDays} days`;
  if (diffDays <= 45) return `In ${Math.round(diffDays / 7)} weeks`;
  return null;
}

function updateIctClock() {
  const { time } = getNowIct();
  if (els.ictClock) {
    els.ictClock.textContent = `Cambodia · ${formatTime12h(time)}`;
  }
}

function updateThemeUi() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  els.themeToggleLabel.textContent = current === 'dark' ? 'Light' : 'Dark';
  els.themeToggleBtn.setAttribute(
    'aria-label',
    current === 'dark' ? 'Switch to warm light theme' : 'Switch to soft dark theme',
  );
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem('pimovieskh-theme', next);
  } catch {}
  updateThemeUi();
}

function getShowtimesForMovie(
  movieSlug,
  { chain = 'all', city = 'all', branch = 'all', format = 'all', date = 'all' } = {},
) {
  const all = state.catalog?.showtimes || [];
  return all.filter((st) => {
    if (st.movieSlug !== movieSlug) return false;
    if (chain !== 'all' && st.chain !== chain) return false;
    if (city !== 'all' && st.city !== city) return false;
    if (branch !== 'all' && st.branchId !== branch) return false;
    if (format !== 'all' && !matchesFormatFilter(st.format, format)) return false;
    if (date !== 'all' && st.date !== date) return false;
    return true;
  });
}

function getFilteredMoviesWithMeta() {
  const movies = state.catalog?.movies || [];
  const q = state.query.trim().toLowerCase();
  const nowIct = getNowIct();

  const items = [];

  for (const movie of movies) {
    if (movie.status !== state.mode) continue;
    if (state.chain !== 'all' && !movie.chains.includes(state.chain)) continue;
    if (
      state.genre !== 'all' &&
      !(movie.genres || []).some((g) => g.toLowerCase() === state.genre.toLowerCase())
    ) {
      continue;
    }

    const matchingShowtimes =
      state.mode === 'now_showing'
        ? getShowtimesForMovie(movie.slug, {
            chain: state.chain,
            city: state.city,
            branch: state.branch,
            format: state.format,
            date: state.date,
          })
        : [];

    if (
      state.mode === 'now_showing' &&
      (state.date !== 'all' ||
        state.city !== 'all' ||
        state.branch !== 'all' ||
        state.format !== 'all')
    ) {
      if (matchingShowtimes.length === 0) {
        // When filtering only by city without date/branch/format, allow listed movies whose chain operates in that city
        if (state.date !== 'all' || state.branch !== 'all' || state.format !== 'all') continue;
        const cityChains = new Set(
          (state.catalog?.branches || [])
            .filter((b) => b.city === state.city)
            .map((b) => b.chain),
        );
        if (!movie.chains.some((c) => cityChains.has(c))) continue;
      }
    }

    if (q) {
      const hay = [
        movie.title,
        movie.titleKh,
        movie.synopsis,
        ...(movie.genres || []),
        ...(movie.listings || []).map((l) => l.rawTitle),
        ...matchingShowtimes.map((s) => `${s.branchName} ${s.format}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) continue;
    }

    const upcomingSlots = matchingShowtimes.filter((s) => !isSlotPassed(s, nowIct));
    const uniqueBranchIds = new Set(matchingShowtimes.map((s) => s.branchId));
    const nextSlot = upcomingSlots[0] || null;
    const premiumFormats = extractPremiumFormats(matchingShowtimes);

    items.push({
      movie,
      matchingShowtimes,
      upcomingSlots,
      branchCount: uniqueBranchIds.size,
      nextSlot,
      premiumFormats,
    });
  }

  // Sort items
  items.sort((a, b) => {
    if (state.mode === 'now_showing') {
      if (state.sort === 'showtimes') {
        return (
          b.upcomingSlots.length - a.upcomingSlots.length ||
          b.matchingShowtimes.length - a.matchingShowtimes.length ||
          b.movie.chains.length - a.movie.chains.length ||
          a.movie.title.localeCompare(b.movie.title)
        );
      }
      if (state.sort === 'next') {
        const ka = a.nextSlot ? `${a.nextSlot.date} ${a.nextSlot.time}` : '9999-99-99 99:99';
        const kb = b.nextSlot ? `${b.nextSlot.date} ${b.nextSlot.time}` : '9999-99-99 99:99';
        return ka.localeCompare(kb) || a.movie.title.localeCompare(b.movie.title);
      }
      if (state.sort === 'release') {
        return (
          (b.movie.releaseDate || '').localeCompare(a.movie.releaseDate || '') ||
          a.movie.title.localeCompare(b.movie.title)
        );
      }
      return a.movie.title.localeCompare(b.movie.title);
    }

    // Coming soon sorts
    if (state.sort === 'chains') {
      return (
        b.movie.chains.length - a.movie.chains.length ||
        (a.movie.releaseDate || '9999').localeCompare(b.movie.releaseDate || '9999')
      );
    }
    if (state.sort === 'title') {
      return a.movie.title.localeCompare(b.movie.title);
    }
    // release_asc default
    const da = a.movie.releaseDate || '9999-99-99';
    const db = b.movie.releaseDate || '9999-99-99';
    return da.localeCompare(db) || a.movie.title.localeCompare(b.movie.title);
  });

  return items;
}

function renderPosterMarkup(movie) {
  const fallback = `
    <div class="poster-fallback">
      <span class="poster-fallback-kicker">${escapeHtml(movie.chains.map((c) => CHAIN_SHORT[c]).join(' · '))}</span>
      <span class="poster-fallback-title">${escapeHtml(movie.title)}</span>
      <span class="poster-fallback-meta">${escapeHtml(movie.releaseDate ? formatReleaseDate(movie.releaseDate) : 'Cambodia Cinemas')}</span>
    </div>
  `;

  if (!movie.posterUrl) return fallback;

  return `
    <img
      class="poster-img"
      src="${escapeHtml(movie.posterUrl)}"
      alt="${escapeHtml(movie.title)} poster"
      loading="lazy"
      decoding="async"
      onerror="this.remove();"
    />
    ${fallback.replace('class="poster-fallback"', 'class="poster-fallback" style="z-index:-1"')}
  `;
}

function renderSortOptions() {
  const options = SORT_OPTIONS[state.mode];
  if (!options.some((o) => o.value === state.sort)) {
    state.sort = options[0].value;
  }
  els.sortSelect.innerHTML = options
    .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
    .join('');
  els.sortSelect.value = state.sort;
}

function renderCityOptions() {
  const branches = state.catalog?.branches || [];
  const cities = Array.from(new Set(branches.map((b) => b.city).filter(Boolean))).sort();
  els.cityFilter.innerHTML = [
    '<option value="all">All Cities</option>',
    ...cities.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`),
  ].join('');
  els.cityFilter.value = state.city;
}

function renderBranchOptions() {
  const isNowShowing = state.mode === 'now_showing';
  els.branchFilterWrap.hidden = !isNowShowing;
  if (!isNowShowing) return;

  const branches = (state.catalog?.branches || []).filter((b) => {
    if (state.chain !== 'all' && b.chain !== state.chain) return false;
    if (state.city !== 'all' && b.city !== state.city) return false;
    return true;
  });

  if (state.branch !== 'all' && !branches.some((b) => b.id === state.branch)) {
    state.branch = 'all';
  }

  branches.sort((a, b) => a.chain.localeCompare(b.chain) || a.name.localeCompare(b.name));

  els.branchFilter.innerHTML = [
    `<option value="all">All Branches (${branches.length})</option>`,
    ...branches.map(
      (b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)}</option>`,
    ),
  ].join('');
  els.branchFilter.value = state.branch;
}

function renderFormatOptions() {
  const isNowShowing = state.mode === 'now_showing';
  els.formatFilterWrap.hidden = !isNowShowing;
  if (!isNowShowing) return;

  const showtimes = state.catalog?.showtimes || [];
  const available = FORMAT_BUCKETS.filter((bucket) =>
    showtimes.some((st) => bucket.test(String(st.format || ''))),
  );

  if (state.format !== 'all' && !available.some((b) => b.id === state.format)) {
    state.format = 'all';
  }

  els.formatFilter.innerHTML = [
    '<option value="all">All Formats</option>',
    ...available.map(
      (b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.label)}</option>`,
    ),
  ].join('');
  els.formatFilter.value = state.format;
}

function renderGenreOptions() {
  const movies = (state.catalog?.movies || []).filter((m) => m.status === state.mode);
  const genres = Array.from(new Set(movies.flatMap((m) => m.genres || []).filter(Boolean))).sort();

  if (state.genre !== 'all' && !genres.includes(state.genre)) {
    state.genre = 'all';
  }

  els.genreFilter.innerHTML = [
    '<option value="all">All Genres</option>',
    ...genres.map((g) => `<option value="${escapeHtml(g)}">${escapeHtml(g)}</option>`),
  ].join('');
  els.genreFilter.value = state.genre;
}

function renderDateStrip() {
  const dates = state.catalog?.dates || [];
  els.dateStripRow.hidden = state.mode !== 'now_showing' || dates.length === 0;
  if (els.dateStripRow.hidden) return;

  const showtimes = state.catalog?.showtimes || [];
  const countByDate = new Map();
  for (const st of showtimes) {
    if (state.chain !== 'all' && st.chain !== state.chain) continue;
    if (state.city !== 'all' && st.city !== state.city) continue;
    if (state.branch !== 'all' && st.branchId !== state.branch) continue;
    if (state.format !== 'all' && !matchesFormatFilter(st.format, state.format)) continue;
    if (!countByDate.has(st.date)) countByDate.set(st.date, new Set());
    countByDate.get(st.date).add(st.movieSlug);
  }

  const pills = [
    ...dates.map((iso) => {
      const { dayLabel, dateNum } = formatDateBadge(iso);
      const movieCount = countByDate.get(iso)?.size || 0;
      return `<button type="button" class="date-pill ${state.date === iso ? 'is-active' : ''}" data-date="${escapeHtml(iso)}">
        <span class="date-pill-day">${escapeHtml(dayLabel)}</span>
        <span class="date-pill-num">${escapeHtml(dateNum)}</span>
        ${movieCount ? `<span class="date-pill-count">${movieCount}</span>` : ''}
      </button>`;
    }),
    `<button type="button" class="date-pill ${state.date === 'all' ? 'is-active' : ''}" data-date="all">
      <span class="date-pill-day">All Dates</span>
    </button>`,
  ];

  els.dateStrip.innerHTML = pills.join('');
}

function renderHeaderStats() {
  const catalog = state.catalog;
  if (!catalog) return;

  const nowCount = catalog.movies.filter((m) => m.status === 'now_showing').length;
  const soonCount = catalog.movies.filter((m) => m.status === 'coming_soon').length;

  els.countNowShowing.textContent = String(nowCount);
  els.countComingSoon.textContent = String(soonCount);
  els.statMovies.textContent = String(catalog.movies.length);
  els.statBranches.textContent = String(catalog.branches.length);

  const { date: todayIct } = getNowIct();
  const todayCount = catalog.showtimes.filter((s) => s.date === todayIct).length;
  if (todayCount > 0) {
    els.statShowtimes.textContent = String(todayCount);
    els.statShowtimesLabel.textContent = 'Today';
  } else {
    els.statShowtimes.textContent = String(catalog.showtimes.length);
    els.statShowtimesLabel.textContent = 'Showtimes';
  }

  els.syncStatusSummary.innerHTML = `Updated ${escapeHtml(formatIctTimestamp(catalog.generatedAt))}`;
}

function renderFooterSources() {
  const sources = state.catalog?.sources || {};
  const ordered = ['legend', 'sabay', 'prime'];
  els.footerSources.innerHTML = ordered
    .map((key) => {
      const s = sources[key];
      if (!s) return '';
      const badgeClass =
        s.status === 'ok'
          ? 'source-badge-ok'
          : s.status === 'stale'
            ? 'source-badge-stale'
            : 'source-badge-error';
      const statusText = s.status === 'ok' ? 'Live' : s.status === 'stale' ? 'Cached' : 'Offline';
      return `
        <div class="source-card">
          <div class="source-card-top">
            <span><span class="chain-dot chain-dot-${escapeHtml(key)}" style="margin-right:0.45rem"></span>${escapeHtml(s.name)}</span>
            <span class="source-badge ${badgeClass}">${statusText}</span>
          </div>
          <div class="source-card-stats">
            ${s.branchCount} branches · ${s.nowShowingCount} showing · ${s.comingSoonCount} upcoming
          </div>
          <div class="source-card-stats">
            ${s.fetchedAt ? `Synced ${escapeHtml(formatIctTimestamp(s.fetchedAt))}` : 'Awaiting first sync'}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderGridCard(item) {
  const { movie, matchingShowtimes, upcomingSlots, branchCount, premiumFormats } = item;
  const runtime = formatRuntime(movie.runtimeMinutes);

  let previewHtml = '';
  if (movie.status === 'now_showing') {
    const distinctUpcomingTimes = [];
    const seenT = new Set();
    for (const s of upcomingSlots) {
      const key = `${s.date}-${s.time}`;
      if (!seenT.has(key)) {
        seenT.add(key);
        distinctUpcomingTimes.push(s);
      }
      if (distinctUpcomingTimes.length >= 3) break;
    }

    const { date: todayIct } = getNowIct();
    const labelText =
      state.date === todayIct
        ? 'Next today'
        : state.date !== 'all'
          ? `On ${formatDateBadge(state.date).dayLabel}`
          : 'Next screenings';

    if (distinctUpcomingTimes.length > 0) {
      const extraCount = upcomingSlots.length - distinctUpcomingTimes.length;
      previewHtml = `
        <div class="card-preview-box">
          <div class="preview-label">
            <span>${escapeHtml(labelText)}</span>
            <span>${branchCount} ${branchCount === 1 ? 'branch' : 'branches'}</span>
          </div>
          <div class="preview-times">
            ${distinctUpcomingTimes
              .map(
                (s, idx) =>
                  `<span class="mini-time ${idx === 0 ? 'is-next' : ''}">${escapeHtml(formatTime12h(s.time))}</span>`,
              )
              .join('')}
            ${extraCount > 0 ? `<span class="mini-time-more">+${extraCount}</span>` : ''}
          </div>
        </div>
      `;
    } else if (matchingShowtimes.length > 0) {
      previewHtml = `
        <div class="card-preview-box">
          <div class="preview-label">
            <span>All times passed for this day</span>
            <span>${matchingShowtimes.length} listed</span>
          </div>
        </div>
      `;
    }
  } else {
    const countdown = formatReleaseCountdown(movie.releaseDate);
    const synopsis = cleanSynopsis(movie.synopsis);
    previewHtml =
      countdown || synopsis
        ? `
      <div class="card-preview-box">
        ${
          countdown
            ? `<div class="preview-label"><span class="countdown-badge">${escapeHtml(countdown)}</span><span>${escapeHtml(formatReleaseDate(movie.releaseDate))}</span></div>`
            : ''
        }
        ${synopsis ? `<p class="card-synopsis-preview">${escapeHtml(synopsis)}</p>` : ''}
      </div>
    `
        : '';
  }

  const footerLeft =
    movie.status === 'coming_soon'
      ? `Opens ${formatReleaseDate(movie.releaseDate)}`
      : upcomingSlots.length > 0
        ? `${upcomingSlots.length} upcoming`
        : matchingShowtimes.length > 0
          ? `${matchingShowtimes.length} listed`
          : `${movie.chains.length} ${movie.chains.length === 1 ? 'chain' : 'chains'}`;

  const footerRight =
    movie.status === 'coming_soon'
      ? movie.listings.some((l) => l.isAdvancedTicket)
        ? 'Pre-sale Open →'
        : 'Details →'
      : 'All times →';

  return `
    <button type="button" class="movie-card" data-slug="${escapeHtml(movie.slug)}">
      <div class="poster-frame">
        ${renderPosterMarkup(movie)}
        <div class="poster-badges">
          ${movie.rating ? `<span class="badge-rating">${escapeHtml(movie.rating)}</span>` : '<span></span>'}
          ${runtime ? `<span class="badge-runtime">${escapeHtml(runtime)}</span>` : ''}
        </div>
      </div>
      <div class="card-body">
        <div class="card-title-group">
          <h2 class="card-title">${escapeHtml(movie.title)}</h2>
          ${movie.titleKh ? `<p class="card-title-kh">${escapeHtml(movie.titleKh)}</p>` : ''}
        </div>
        <p class="card-genres">${escapeHtml((movie.genres || []).slice(0, 3).join(' · ') || 'Feature Film')}</p>
        <div class="card-tags-row">
          ${movie.chains
            .map(
              (c) => `<span class="chain-pill">
                <span class="chain-dot chain-dot-${escapeHtml(c)}"></span>${escapeHtml(CHAIN_SHORT[c])}
              </span>`,
            )
            .join('')}
          ${premiumFormats
            .slice(0, 2)
            .map((f) => `<span class="format-pill">${escapeHtml(f)}</span>`)
            .join('')}
        </div>
        ${previewHtml}
        <div class="card-footer-line">
          <span>${escapeHtml(footerLeft)}</span>
          <span class="card-showtime-hint">${escapeHtml(footerRight)}</span>
        </div>
      </div>
    </button>
  `;
}

function renderScheduleRow(item) {
  const { movie, matchingShowtimes, upcomingSlots, premiumFormats } = item;
  const runtime = formatRuntime(movie.runtimeMinutes);
  const synopsis = cleanSynopsis(movie.synopsis);
  const metaParts = [
    movie.rating,
    runtime,
    (movie.genres || []).slice(0, 3).join(' · '),
    movie.status === 'coming_soon' ? `Opens ${formatReleaseDate(movie.releaseDate)}` : null,
  ].filter(Boolean);

  let rightColHtml = '';
  if (movie.status === 'now_showing') {
    const chainOrder = ['legend', 'sabay', 'prime'].filter((c) => movie.chains.includes(c));
    const displaySlots = upcomingSlots.length > 0 ? upcomingSlots : matchingShowtimes;

    const chainRows = chainOrder
      .map((chain) => {
        const slots = displaySlots.filter((s) => s.chain === chain);
        if (slots.length === 0) return '';
        const branchesCount = new Set(slots.map((s) => s.branchId)).size;
        const sample = slots.slice(0, 8);
        const remaining = slots.length - sample.length;

        return `
          <div class="schedule-chain-line">
            <div class="schedule-chain-head">
              <span><span class="chain-dot chain-dot-${escapeHtml(chain)}" style="margin-right:0.4rem"></span>${escapeHtml(CHAIN_LABELS[chain])} · ${branchesCount} ${branchesCount === 1 ? 'branch' : 'branches'}</span>
              <span>${slots.length} ${slots.length === 1 ? 'slot' : 'slots'}</span>
            </div>
            <div class="preview-times">
              ${sample
                .map(
                  (s, idx) =>
                    `<a class="mini-time ${idx === 0 && upcomingSlots.length > 0 ? 'is-next' : ''}" style="text-decoration:none" href="${escapeHtml(s.bookingUrl)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(`${s.branchName} · ${s.format}${s.hall ? ' · ' + s.hall : ''}`)}">${escapeHtml(formatTime12h(s.time))}</a>`,
                )
                .join('')}
              ${remaining > 0 ? `<span class="mini-time-more">+${remaining} more</span>` : ''}
            </div>
          </div>
        `;
      })
      .filter(Boolean)
      .join('');

    rightColHtml =
      chainRows ||
      `<p class="schedule-note">Listed on ${escapeHtml(movie.chains.map((c) => CHAIN_LABELS[c]).join(', '))} — open details for dates.</p>`;
  } else {
    const countdown = formatReleaseCountdown(movie.releaseDate);
    rightColHtml = `
      <div class="card-tags-row">
        ${countdown ? `<span class="format-pill">${escapeHtml(countdown)}</span>` : ''}
        ${movie.listings.some((l) => l.isAdvancedTicket) ? '<span class="format-pill">Pre-sale Open</span>' : ''}
        ${movie.chains
          .map(
            (c) => `<span class="chain-pill">
              <span class="chain-dot chain-dot-${escapeHtml(c)}"></span>${escapeHtml(CHAIN_LABELS[c])}
            </span>`,
          )
          .join('')}
      </div>
      ${synopsis ? `<p class="card-synopsis-preview" style="-webkit-line-clamp:3">${escapeHtml(synopsis)}</p>` : ''}
    `;
  }

  return `
    <article class="schedule-row">
      <button type="button" class="schedule-thumb" data-slug="${escapeHtml(movie.slug)}" aria-label="Open ${escapeHtml(movie.title)} showtimes">
        ${renderPosterMarkup(movie)}
      </button>
      <div class="schedule-movie-info">
        <button type="button" class="schedule-title-btn" data-slug="${escapeHtml(movie.slug)}">
          ${escapeHtml(movie.title)}
        </button>
        ${movie.titleKh ? `<p class="card-title-kh">${escapeHtml(movie.titleKh)}</p>` : ''}
        <div class="schedule-meta-line">${escapeHtml(metaParts.join(' · '))}</div>
        ${
          premiumFormats.length > 0
            ? `<div class="card-tags-row">${premiumFormats.map((f) => `<span class="format-pill">${escapeHtml(f)}</span>`).join('')}</div>`
            : ''
        }
        ${synopsis && movie.status === 'now_showing' ? `<p class="card-synopsis-preview">${escapeHtml(synopsis)}</p>` : ''}
      </div>
      <div class="schedule-slots-col">
        ${rightColHtml}
        <button type="button" class="schedule-more-btn" data-slug="${escapeHtml(movie.slug)}">
          ${movie.status === 'now_showing' ? 'View all branches & formats →' : 'View details & trailer →'}
        </button>
      </div>
    </article>
  `;
}

function renderCatalog() {
  const items = getFilteredMoviesWithMeta();
  const hasFilters =
    state.chain !== 'all' ||
    state.city !== 'all' ||
    state.branch !== 'all' ||
    state.format !== 'all' ||
    state.genre !== 'all' ||
    (state.mode === 'now_showing' && state.date !== state.defaultDate) ||
    state.query.trim() !== '';

  els.resetFiltersBtn.hidden = !hasFilters;

  const modeLabel = state.mode === 'now_showing' ? 'now showing' : 'coming soon';
  const dateLabel =
    state.mode === 'now_showing' && state.date !== 'all'
      ? ` on ${formatDateBadge(state.date).dayLabel}, ${formatDateBadge(state.date).dateNum}`
      : '';
  const totalSlots = items.reduce((acc, it) => acc + it.matchingShowtimes.length, 0);
  const slotSuffix =
    state.mode === 'now_showing' && totalSlots > 0 ? ` · ${totalSlots} showtimes` : '';

  els.resultsSummary.textContent = `${items.length} ${items.length === 1 ? 'movie' : 'movies'} ${modeLabel}${dateLabel}${slotSuffix}`;

  els.pageHeading.textContent =
    state.mode === 'now_showing'
      ? 'What’s screening in Cambodia.'
      : 'Coming soon to Cambodian screens.';

  els.movieGrid.classList.toggle('is-schedule-view', state.view === 'schedule');

  if (items.length === 0) {
    els.movieGrid.innerHTML = '';
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  els.movieGrid.innerHTML =
    state.view === 'schedule'
      ? items.map(renderScheduleRow).join('')
      : items.map(renderGridCard).join('');
}

function renderModal() {
  if (!state.activeMovieSlug || !state.catalog) {
    els.movieModal.hidden = true;
    document.body.style.overflow = '';
    return;
  }

  const movie = state.catalog.movies.find((m) => m.slug === state.activeMovieSlug);
  if (!movie) return;

  const nowIct = getNowIct();
  const allMovieShowtimes = getShowtimesForMovie(movie.slug, {
    city: state.city,
    branch: state.branch,
  });
  const movieDates = Array.from(new Set(allMovieShowtimes.map((s) => s.date))).sort();

  if (state.modalDate !== 'all' && !movieDates.includes(state.modalDate)) {
    state.modalDate = movieDates[0] || 'all';
  }

  const dateSlots =
    state.modalDate === 'all'
      ? allMovieShowtimes
      : allMovieShowtimes.filter((s) => s.date === state.modalDate);

  // Available formats for this movie on this date
  const modalFormats = FORMAT_BUCKETS.filter((b) =>
    dateSlots.some((st) => b.test(String(st.format || ''))),
  );
  if (state.modalFormat !== 'all' && !modalFormats.some((b) => b.id === state.modalFormat)) {
    state.modalFormat = 'all';
  }

  const filteredBySub = dateSlots.filter((st) => {
    if (state.modalChain !== 'all' && st.chain !== state.modalChain) return false;
    if (state.modalFormat !== 'all' && !matchesFormatFilter(st.format, state.modalFormat)) {
      return false;
    }
    return true;
  });

  const passedCount = filteredBySub.filter((s) => isSlotPassed(s, nowIct)).length;
  const upcomingCount = filteredBySub.length - passedCount;
  const visibleSlots =
    state.hidePassed && upcomingCount > 0
      ? filteredBySub.filter((s) => !isSlotPassed(s, nowIct))
      : filteredBySub;

  const runtime = formatRuntime(movie.runtimeMinutes);
  const countdown = movie.status === 'coming_soon' ? formatReleaseCountdown(movie.releaseDate) : null;
  const metaPills = [
    movie.rating,
    runtime,
    movie.releaseDate ? `Release: ${formatReleaseDate(movie.releaseDate)}` : null,
    countdown,
    movie.tmdb?.rating ? `TMDB ${movie.tmdb.rating}/10` : null,
  ].filter(Boolean);

  const chainOrder = ['legend', 'sabay', 'prime'].filter(
    (c) => movie.chains.includes(c) && (state.modalChain === 'all' || state.modalChain === c),
  );

  const scheduleSections = chainOrder
    .map((chain) => {
      const chainListings = movie.listings.filter((l) => l.chain === chain);
      const primaryUrl = chainListings[0]?.bookingUrl || '#';
      const chainSlots = visibleSlots.filter((s) => s.chain === chain);

      const byBranch = new Map();
      for (const slot of chainSlots) {
        if (!byBranch.has(slot.branchId)) {
          const branchObj =
            state.branchById.get(slot.branchId) || state.branchByName.get(slot.branchName);
          byBranch.set(slot.branchId, {
            name: slot.branchName,
            city: slot.city,
            address: branchObj?.address || null,
            hours:
              branchObj?.openHour && branchObj?.closeHour
                ? `${branchObj.openHour}–${branchObj.closeHour}`
                : null,
            slots: [],
          });
        }
        byBranch.get(slot.branchId).slots.push(slot);
      }

      const branchHtml =
        byBranch.size > 0
          ? Array.from(byBranch.values())
              .map((info) => {
                const branchDetails = [info.city, info.address, info.hours]
                  .filter(Boolean)
                  .join(' · ');
                let markedNext = false;

                return `
                  <div class="branch-row">
                    <div class="branch-label">
                      <span class="branch-name">${escapeHtml(info.name)}</span>
                      <span class="branch-sub">${escapeHtml(branchDetails)}</span>
                    </div>
                    <div class="slot-list">
                      ${info.slots
                        .map((slot) => {
                          const isPast = isSlotPassed(slot, nowIct);
                          const isNext =
                            !isPast && !markedNext && slot.date === nowIct.date;
                          if (isNext) markedNext = true;

                          const langSub = [
                            slot.language,
                            slot.subtitle ? `${slot.subtitle} Sub` : null,
                          ]
                            .filter(Boolean)
                            .join(' / ');
                          const metaLine = [slot.format, langSub].filter(Boolean).join(' · ');

                          return `
                            <a
                              class="slot-pill ${isPast ? 'is-past' : ''} ${isNext ? 'is-next' : ''}"
                              href="${escapeHtml(slot.bookingUrl)}"
                              target="_blank"
                              rel="noopener noreferrer"
                              title="${escapeHtml([slot.hall, slot.format, slot.language, slot.subtitle].filter(Boolean).join(' · '))}"
                            >
                              <span class="slot-time-line">
                                <span class="slot-time">${escapeHtml(formatTime12h(slot.time))}</span>
                                ${isNext ? '<span class="slot-next-tag">Next</span>' : ''}
                              </span>
                              <span class="slot-meta">${escapeHtml(metaLine || 'Standard')}</span>
                              ${slot.hall ? `<span class="slot-hall">${escapeHtml(slot.hall)}</span>` : ''}
                            </a>
                          `;
                        })
                        .join('')}
                    </div>
                  </div>
                `;
              })
              .join('')
          : `<p class="schedule-note">No matching showtimes listed for this filter — check <a class="chain-group-link" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(CHAIN_LABELS[chain])}</a> directly.</p>`;

      return `
        <div class="chain-group">
          <div class="chain-group-header">
            <span class="chain-group-title">
              <span class="chain-dot chain-dot-${escapeHtml(chain)}"></span>
              ${escapeHtml(CHAIN_LABELS[chain])}
            </span>
            <a class="chain-group-link" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer">
              Open on ${CHAIN_SHORT[chain]} →
            </a>
          </div>
          ${branchHtml}
        </div>
      `;
    })
    .join('');

  const modalDateButtons =
    movieDates.length > 0
      ? `<div class="date-strip" role="group" aria-label="Showtime dates">
          ${movieDates
            .map((iso) => {
              const { dayLabel, dateNum } = formatDateBadge(iso);
              return `<button type="button" class="date-pill ${state.modalDate === iso ? 'is-active' : ''}" data-modal-date="${escapeHtml(iso)}">
                <span class="date-pill-day">${escapeHtml(dayLabel)}</span>
                <span class="date-pill-num">${escapeHtml(dateNum)}</span>
              </button>`;
            })
            .join('')}
        </div>`
      : '';

  const showSubfilters =
    movie.status === 'now_showing' && (movie.chains.length > 1 || modalFormats.length > 1 || passedCount > 0);

  const subfiltersHtml = showSubfilters
    ? `
      <div class="modal-subfilters">
        <div class="modal-filter-pills">
          ${
            movie.chains.length > 1
              ? [
                  `<button type="button" class="subfilter-chip ${state.modalChain === 'all' ? 'is-active' : ''}" data-modal-chain="all">All Chains</button>`,
                  ...movie.chains.map(
                    (c) =>
                      `<button type="button" class="subfilter-chip ${state.modalChain === c ? 'is-active' : ''}" data-modal-chain="${escapeHtml(c)}">${escapeHtml(CHAIN_SHORT[c])}</button>`,
                  ),
                ].join('')
              : ''
          }
          ${
            modalFormats.length > 1
              ? [
                  `<button type="button" class="subfilter-chip ${state.modalFormat === 'all' ? 'is-active' : ''}" data-modal-format="all">All Formats</button>`,
                  ...modalFormats.map(
                    (b) =>
                      `<button type="button" class="subfilter-chip ${state.modalFormat === b.id ? 'is-active' : ''}" data-modal-format="${escapeHtml(b.id)}">${escapeHtml(b.label)}</button>`,
                  ),
                ].join('')
              : ''
          }
        </div>
        ${
          passedCount > 0 && upcomingCount > 0
            ? `<label class="passed-toggle">
                <input type="checkbox" id="modal-hide-passed" ${state.hidePassed ? 'checked' : ''} />
                <span>Hide ${passedCount} passed</span>
              </label>`
            : passedCount > 0
              ? `<span class="schedule-note">All ${passedCount} showtimes have passed</span>`
              : ''
        }
      </div>
    `
    : '';

  const backdropStyle = movie.backdropUrl
    ? `style="background-image:url('${escapeHtml(movie.backdropUrl)}')"`
    : '';
  const modalSynopsis = cleanSynopsis(movie.synopsis);

  els.modalContent.innerHTML = `
    <div class="modal-hero-wrap">
      ${movie.backdropUrl ? `<div class="modal-backdrop-art" ${backdropStyle} aria-hidden="true"></div>` : ''}
      <div class="modal-hero">
        <div class="modal-poster-wrap">
          ${renderPosterMarkup(movie)}
        </div>
        <div class="modal-info">
          <h2 id="modal-title">${escapeHtml(movie.title)}</h2>
          ${movie.titleKh ? `<p class="modal-title-kh">${escapeHtml(movie.titleKh)}</p>` : ''}
          <div class="modal-meta-row">
            ${metaPills.map((p) => `<span class="meta-pill">${escapeHtml(p)}</span>`).join('')}
          </div>
          ${
            movie.genres?.length
              ? `<div class="modal-meta-row">${escapeHtml(movie.genres.join(' · '))}</div>`
              : ''
          }
          ${modalSynopsis ? `<p class="modal-synopsis">${escapeHtml(modalSynopsis)}</p>` : ''}
          <div class="modal-actions">
            ${
              movie.trailerUrl
                ? `<a class="action-link action-link-primary" href="${escapeHtml(movie.trailerUrl)}" target="_blank" rel="noopener noreferrer">▶ Watch Trailer</a>`
                : ''
            }
            ${movie.listings
              .filter((l, idx, arr) => arr.findIndex((x) => x.chain === l.chain) === idx)
              .map(
                (l) => `<a class="action-link" href="${escapeHtml(l.bookingUrl)}" target="_blank" rel="noopener noreferrer">
                  <span class="chain-dot chain-dot-${escapeHtml(l.chain)}"></span>
                  ${escapeHtml(CHAIN_SHORT[l.chain])} Tickets
                </a>`,
              )
              .join('')}
          </div>
        </div>
      </div>
    </div>
    <div class="modal-schedule">
      <div class="modal-schedule-header">
        <h3>${movie.status === 'coming_soon' ? 'Cinemas Listing This Release' : 'Showtimes by Cinema (Cambodia ICT)'}</h3>
      </div>
      ${modalDateButtons}
      ${subfiltersHtml}
      ${scheduleSections}
    </div>
  `;

  els.movieModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function openMovieModal(slug) {
  state.activeMovieSlug = slug;
  state.modalChain = state.chain;
  state.modalFormat = state.format;
  const movieShowtimes = getShowtimesForMovie(slug, { city: state.city, branch: state.branch });
  const movieDates = Array.from(new Set(movieShowtimes.map((s) => s.date))).sort();
  state.modalDate =
    state.date !== 'all' && movieDates.includes(state.date)
      ? state.date
      : movieDates[0] || 'all';
  renderModal();
}

function closeMovieModal() {
  state.activeMovieSlug = null;
  renderModal();
}

function syncUiControls() {
  els.tabNowShowing.classList.toggle('is-active', state.mode === 'now_showing');
  els.tabNowShowing.setAttribute('aria-pressed', String(state.mode === 'now_showing'));
  els.tabComingSoon.classList.toggle('is-active', state.mode === 'coming_soon');
  els.tabComingSoon.setAttribute('aria-pressed', String(state.mode === 'coming_soon'));

  for (const btn of els.chainButtons) {
    btn.classList.toggle('is-active', btn.dataset.chain === state.chain);
  }
  for (const btn of els.viewButtons) {
    const active = btn.dataset.view === state.view;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  renderSortOptions();
  renderBranchOptions();
  renderFormatOptions();
  renderGenreOptions();

  els.cityFilter.value = state.city;
  els.movieSearch.value = state.query;

  renderDateStrip();
  renderCatalog();
}

function bindEvents() {
  els.themeToggleBtn.addEventListener('click', toggleTheme);

  [els.tabNowShowing, els.tabComingSoon].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.mode = btn.dataset.mode;
      syncUiControls();
    });
  });

  els.chainButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.chain = btn.dataset.chain;
      syncUiControls();
    });
  });

  els.viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.dataset.view;
      try {
        localStorage.setItem('pimovieskh-view', state.view);
      } catch {}
      syncUiControls();
    });
  });

  els.cityFilter.addEventListener('change', () => {
    state.city = els.cityFilter.value;
    syncUiControls();
  });

  els.branchFilter.addEventListener('change', () => {
    state.branch = els.branchFilter.value;
    syncUiControls();
  });

  els.formatFilter.addEventListener('change', () => {
    state.format = els.formatFilter.value;
    syncUiControls();
  });

  els.genreFilter.addEventListener('change', () => {
    state.genre = els.genreFilter.value;
    renderCatalog();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sort = els.sortSelect.value;
    renderCatalog();
  });

  els.movieSearch.addEventListener('input', () => {
    state.query = els.movieSearch.value;
    renderCatalog();
  });

  els.dateStrip.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-date]');
    if (!pill) return;
    state.date = pill.dataset.date;
    syncUiControls();
  });

  const resetAll = () => {
    state.chain = 'all';
    state.city = 'all';
    state.branch = 'all';
    state.format = 'all';
    state.genre = 'all';
    state.date = state.defaultDate;
    state.query = '';
    syncUiControls();
  };

  els.resetFiltersBtn.addEventListener('click', resetAll);
  els.emptyResetBtn.addEventListener('click', resetAll);

  els.movieGrid.addEventListener('click', (event) => {
    // Allow direct ticket links inside Schedule View without hijacking clicks
    if (event.target.closest('a[href]')) return;
    const trigger = event.target.closest('[data-slug]');
    if (!trigger) return;
    openMovieModal(trigger.dataset.slug);
  });

  els.modalContent.addEventListener('click', (event) => {
    const datePill = event.target.closest('[data-modal-date]');
    if (datePill) {
      state.modalDate = datePill.dataset.modalDate;
      renderModal();
      return;
    }
    const chainChip = event.target.closest('[data-modal-chain]');
    if (chainChip) {
      state.modalChain = chainChip.dataset.modalChain;
      renderModal();
      return;
    }
    const formatChip = event.target.closest('[data-modal-format]');
    if (formatChip) {
      state.modalFormat = formatChip.dataset.modalFormat;
      renderModal();
    }
  });

  els.modalContent.addEventListener('change', (event) => {
    if (event.target.id === 'modal-hide-passed') {
      state.hidePassed = event.target.checked;
      renderModal();
    }
  });

  els.modalCloseBtn.addEventListener('click', closeMovieModal);
  els.movieModal.addEventListener('click', (event) => {
    if (event.target === els.movieModal) closeMovieModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.activeMovieSlug) {
      closeMovieModal();
      return;
    }
    if (
      event.key === '/' &&
      !state.activeMovieSlug &&
      !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')
    ) {
      event.preventDefault();
      els.movieSearch.focus();
    }
  });
}

async function init() {
  updateThemeUi();
  updateIctClock();
  setInterval(updateIctClock, 60000);

  try {
    const savedView = localStorage.getItem('pimovieskh-view');
    if (savedView === 'grid' || savedView === 'schedule') {
      state.view = savedView;
    }
  } catch {}

  bindEvents();

  try {
    const response = await fetch('./data/movies.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.catalog = await response.json();

    state.branchById = new Map();
    state.branchByName = new Map();
    for (const b of state.catalog.branches || []) {
      state.branchById.set(b.id, b);
      state.branchByName.set(b.name, b);
    }

    // Default to Today (ICT) when available so visitors immediately see today's times
    const { date: todayIct } = getNowIct();
    const dates = state.catalog.dates || [];
    state.defaultDate = dates.includes(todayIct) ? todayIct : dates[0] || 'all';
    state.date = state.defaultDate;

    renderHeaderStats();
    renderCityOptions();
    renderFooterSources();
    syncUiControls();
  } catch (err) {
    els.resultsSummary.textContent = 'Could not load cinema schedule data.';
    els.emptyState.hidden = false;
    els.emptyState.querySelector('h2').textContent = 'Schedule data not loaded';
    els.emptyState.querySelector('p').textContent =
      `Run "npm run sync" or trigger the GitHub Actions workflow to populate site/data/movies.json (${err.message}).`;
  }
}

init();

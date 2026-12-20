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

const state = {
  catalog: null,
  mode: 'now_showing',
  chain: 'all',
  city: 'all',
  date: 'all',
  query: '',
  activeMovieSlug: null,
  modalDate: 'all',
};

const els = {
  tabNowShowing: document.getElementById('tab-now-showing'),
  tabComingSoon: document.getElementById('tab-coming-soon'),
  countNowShowing: document.getElementById('count-now-showing'),
  countComingSoon: document.getElementById('count-coming-soon'),
  syncStatusSummary: document.getElementById('sync-status-summary'),
  pageHeading: document.getElementById('page-heading'),
  statMovies: document.getElementById('stat-movies'),
  statBranches: document.getElementById('stat-branches'),
  statShowtimes: document.getElementById('stat-showtimes'),
  chainButtons: Array.from(document.querySelectorAll('[data-chain]')),
  cityFilter: document.getElementById('city-filter'),
  movieSearch: document.getElementById('movie-search'),
  dateStripRow: document.getElementById('date-strip-row'),
  dateStrip: document.getElementById('date-strip'),
  resultsSummary: document.getElementById('results-summary'),
  resetFiltersBtn: document.getElementById('reset-filters-btn'),
  emptyResetBtn: document.getElementById('empty-reset-btn'),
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
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Phnom_Penh',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d) + ' ICT';
}

function formatDateBadge(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(dt);
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' }).format(dt);

  const todayIct = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date());
  const dayLabel = isoDate === todayIct ? 'Today' : weekday;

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

function getShowtimesForMovie(movieSlug, { chain = 'all', city = 'all', date = 'all' } = {}) {
  const all = state.catalog?.showtimes || [];
  return all.filter((st) => {
    if (st.movieSlug !== movieSlug) return false;
    if (chain !== 'all' && st.chain !== chain) return false;
    if (city !== 'all' && st.city !== city) return false;
    if (date !== 'all' && st.date !== date) return false;
    return true;
  });
}

function getFilteredMovies() {
  const movies = state.catalog?.movies || [];
  const q = state.query.trim().toLowerCase();

  return movies.filter((movie) => {
    if (movie.status !== state.mode) return false;
    if (state.chain !== 'all' && !movie.chains.includes(state.chain)) return false;

    const matchingShowtimes =
      state.mode === 'now_showing'
        ? getShowtimesForMovie(movie.slug, {
            chain: state.chain,
            city: state.city,
            date: state.date,
          })
        : [];

    if (state.mode === 'now_showing' && (state.date !== 'all' || state.city !== 'all')) {
      // Keep movies with matching showtimes on that date/city
      if (matchingShowtimes.length === 0) {
        // If filtering by city only, check if any branch in that city belongs to movie's chains
        if (state.date !== 'all') return false;
        const cityChains = new Set(
          (state.catalog?.branches || [])
            .filter((b) => b.city === state.city)
            .map((b) => b.chain),
        );
        if (!movie.chains.some((c) => cityChains.has(c))) return false;
      }
    }

    if (q) {
      const hay = [
        movie.title,
        movie.titleKh,
        ...(movie.genres || []),
        ...(movie.listings || []).map((l) => l.rawTitle),
        ...matchingShowtimes.map((s) => s.branchName),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });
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

function renderDateStrip() {
  const dates = state.catalog?.dates || [];
  els.dateStripRow.hidden = state.mode !== 'now_showing' || dates.length === 0;
  if (els.dateStripRow.hidden) return;

  const pills = [
    `<button type="button" class="date-pill ${state.date === 'all' ? 'is-active' : ''}" data-date="all">
      <span class="date-pill-day">All Dates</span>
    </button>`,
    ...dates.map((iso) => {
      const { dayLabel, dateNum } = formatDateBadge(iso);
      return `<button type="button" class="date-pill ${state.date === iso ? 'is-active' : ''}" data-date="${escapeHtml(iso)}">
        <span class="date-pill-day">${escapeHtml(dayLabel)}</span>
        <span class="date-pill-num">${escapeHtml(dateNum)}</span>
      </button>`;
    }),
  ];

  els.dateStrip.innerHTML = pills.join('');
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

function renderHeaderStats() {
  const catalog = state.catalog;
  if (!catalog) return;

  const nowCount = catalog.movies.filter((m) => m.status === 'now_showing').length;
  const soonCount = catalog.movies.filter((m) => m.status === 'coming_soon').length;

  els.countNowShowing.textContent = String(nowCount);
  els.countComingSoon.textContent = String(soonCount);
  els.statMovies.textContent = String(catalog.movies.length);
  els.statBranches.textContent = String(catalog.branches.length);
  els.statShowtimes.textContent = String(catalog.showtimes.length);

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
            <span><span class="chain-dot chain-dot-${escapeHtml(key)}" style="display:inline-block;margin-right:0.45rem"></span>${escapeHtml(s.name)}</span>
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

function renderGrid() {
  const filtered = getFilteredMovies();
  const hasFilters =
    state.chain !== 'all' || state.city !== 'all' || state.date !== 'all' || state.query.trim() !== '';

  els.resetFiltersBtn.hidden = !hasFilters;

  const modeLabel = state.mode === 'now_showing' ? 'now showing' : 'coming soon';
  const dateLabel =
    state.mode === 'now_showing' && state.date !== 'all'
      ? ` on ${formatDateBadge(state.date).dayLabel}, ${formatDateBadge(state.date).dateNum}`
      : '';
  els.resultsSummary.textContent = `Showing ${filtered.length} ${filtered.length === 1 ? 'movie' : 'movies'} ${modeLabel}${dateLabel}`;

  els.pageHeading.textContent =
    state.mode === 'now_showing'
      ? 'What’s screening in Cambodia.'
      : 'Coming soon to Cambodian screens.';

  if (filtered.length === 0) {
    els.movieGrid.innerHTML = '';
    els.emptyState.hidden = false;
    return;
  }

  els.emptyState.hidden = true;
  els.movieGrid.innerHTML = filtered
    .map((movie) => {
      const runtime = formatRuntime(movie.runtimeMinutes);
      const showtimes = getShowtimesForMovie(movie.slug, {
        chain: state.chain,
        city: state.city,
        date: state.date,
      });
      const activeSlots = showtimes.filter((s) => s.status !== 'past_or_sold_out');

      const footerLeft =
        movie.status === 'coming_soon'
          ? `Opens ${formatReleaseDate(movie.releaseDate)}`
          : activeSlots.length > 0
            ? `${activeSlots.length} ${activeSlots.length === 1 ? 'showtime' : 'showtimes'}`
            : showtimes.length > 0
              ? `${showtimes.length} listed`
              : `${movie.chains.length} ${movie.chains.length === 1 ? 'chain' : 'chains'}`;

      const footerRight =
        movie.status === 'coming_soon'
          ? movie.listings.some((l) => l.isAdvancedTicket)
            ? 'Pre-sale'
            : 'Details →'
          : 'Times →';

      return `
        <button type="button" class="movie-card" data-slug="${escapeHtml(movie.slug)}">
          <div class="poster-frame">
            ${renderPosterMarkup(movie)}
            <div class="poster-scrim"></div>
            <div class="poster-badges">
              ${movie.rating ? `<span class="badge-rating">${escapeHtml(movie.rating)}</span>` : '<span></span>'}
              ${runtime ? `<span class="badge-runtime">${escapeHtml(runtime)}</span>` : ''}
            </div>
            <div class="poster-chains">
              ${movie.chains
                .map(
                  (c) => `<span class="chain-tag">
                    <span class="chain-dot chain-dot-${escapeHtml(c)}"></span>${escapeHtml(CHAIN_SHORT[c])}
                  </span>`,
                )
                .join('')}
            </div>
          </div>
          <div class="card-body">
            <h2 class="card-title">${escapeHtml(movie.title)}</h2>
            ${movie.titleKh ? `<p class="card-title-kh">${escapeHtml(movie.titleKh)}</p>` : ''}
            <p class="card-genres">${escapeHtml((movie.genres || []).slice(0, 3).join(' · ') || 'Feature Film')}</p>
            <div class="card-footer-line">
              <span>${escapeHtml(footerLeft)}</span>
              <span class="card-showtime-hint">${escapeHtml(footerRight)}</span>
            </div>
          </div>
        </button>
      `;
    })
    .join('');
}

function renderModal() {
  if (!state.activeMovieSlug || !state.catalog) {
    els.movieModal.hidden = true;
    document.body.style.overflow = '';
    return;
  }

  const movie = state.catalog.movies.find((m) => m.slug === state.activeMovieSlug);
  if (!movie) return;

  const allMovieShowtimes = getShowtimesForMovie(movie.slug, {
    city: state.city,
  });
  const movieDates = Array.from(new Set(allMovieShowtimes.map((s) => s.date))).sort();

  if (state.modalDate !== 'all' && !movieDates.includes(state.modalDate)) {
    state.modalDate = movieDates[0] || 'all';
  }

  const activeShowtimes =
    state.modalDate === 'all'
      ? allMovieShowtimes
      : allMovieShowtimes.filter((s) => s.date === state.modalDate);

  const runtime = formatRuntime(movie.runtimeMinutes);
  const metaPills = [
    movie.rating,
    runtime,
    movie.releaseDate ? `Release: ${formatReleaseDate(movie.releaseDate)}` : null,
    movie.tmdb?.rating ? `TMDB ${movie.tmdb.rating}/10` : null,
  ].filter(Boolean);

  // Group showtimes by chain -> branch
  const chainOrder = ['legend', 'sabay', 'prime'].filter((c) => movie.chains.includes(c));

  const scheduleSections = chainOrder
    .map((chain) => {
      const chainListings = movie.listings.filter((l) => l.chain === chain);
      const primaryUrl = chainListings[0]?.bookingUrl || '#';
      const chainSlots = activeShowtimes.filter((s) => s.chain === chain);

      const byBranch = new Map();
      for (const slot of chainSlots) {
        if (!byBranch.has(slot.branchName)) {
          byBranch.set(slot.branchName, { city: slot.city, slots: [] });
        }
        byBranch.get(slot.branchName).slots.push(slot);
      }

      const branchHtml =
        byBranch.size > 0
          ? Array.from(byBranch.entries())
              .map(
                ([branchName, info]) => `
                  <div class="branch-row">
                    <div class="branch-label">
                      <span class="branch-name">${escapeHtml(branchName)}</span>
                      <span class="branch-city">${escapeHtml(info.city)}</span>
                    </div>
                    <div class="slot-list">
                      ${info.slots
                        .map((slot) => {
                          const metaBits = [
                            slot.format,
                            slot.subtitle ? `${slot.subtitle} Sub` : slot.language,
                            slot.hall,
                          ]
                            .filter(Boolean)
                            .slice(0, 2)
                            .join(' · ');
                          const isPast = slot.status === 'past_or_sold_out';
                          return `
                            <a
                              class="slot-pill ${isPast ? 'is-past' : ''}"
                              href="${escapeHtml(slot.bookingUrl)}"
                              target="_blank"
                              rel="noopener noreferrer"
                              title="${escapeHtml([slot.hall, slot.format, slot.language, slot.subtitle].filter(Boolean).join(' · '))}"
                            >
                              <span class="slot-time">${escapeHtml(formatTime12h(slot.time))}</span>
                              <span class="slot-meta">${escapeHtml(metaBits || 'Book')}</span>
                            </a>
                          `;
                        })
                        .join('')}
                    </div>
                  </div>
                `,
              )
              .join('')
          : `<p class="schedule-note">No detailed showtimes listed for this date yet — check <a class="chain-group-link" href="${escapeHtml(primaryUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(CHAIN_LABELS[chain])}</a> directly.</p>`;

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

  els.modalContent.innerHTML = `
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
        ${movie.synopsis ? `<p class="modal-synopsis">${escapeHtml(movie.synopsis)}</p>` : ''}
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
    <div class="modal-schedule">
      <div class="modal-schedule-header">
        <h3>${movie.status === 'coming_soon' ? 'Cinemas Listing This Release' : 'Showtimes by Cinema'}</h3>
      </div>
      ${modalDateButtons}
      ${scheduleSections}
    </div>
  `;

  els.movieModal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function openMovieModal(slug) {
  state.activeMovieSlug = slug;
  const movieShowtimes = getShowtimesForMovie(slug, { city: state.city });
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
  els.cityFilter.value = state.city;
  els.movieSearch.value = state.query;

  renderDateStrip();
  renderGrid();
}

function bindEvents() {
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

  els.cityFilter.addEventListener('change', () => {
    state.city = els.cityFilter.value;
    syncUiControls();
  });

  els.movieSearch.addEventListener('input', () => {
    state.query = els.movieSearch.value;
    renderGrid();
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
    state.date = 'all';
    state.query = '';
    syncUiControls();
  };

  els.resetFiltersBtn.addEventListener('click', resetAll);
  els.emptyResetBtn.addEventListener('click', resetAll);

  els.movieGrid.addEventListener('click', (event) => {
    const card = event.target.closest('[data-slug]');
    if (!card) return;
    openMovieModal(card.dataset.slug);
  });

  els.modalContent.addEventListener('click', (event) => {
    const pill = event.target.closest('[data-modal-date]');
    if (!pill) return;
    state.modalDate = pill.dataset.modalDate;
    renderModal();
  });

  els.modalCloseBtn.addEventListener('click', closeMovieModal);
  els.movieModal.addEventListener('click', (event) => {
    if (event.target === els.movieModal) closeMovieModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.activeMovieSlug) {
      closeMovieModal();
    }
  });
}

async function init() {
  bindEvents();

  try {
    const response = await fetch('./data/movies.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.catalog = await response.json();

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

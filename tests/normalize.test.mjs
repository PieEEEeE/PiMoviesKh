import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatIctDateTime,
  mergeChainCatalogs,
  normalizeTitleKey,
  splitBilingualTitle,
} from '../scripts/lib/normalize.mjs';
import { extractFallbackForChain } from '../scripts/sync.mjs';

test('normalizeTitleKey unifies format suffixes, bilingual titles, and Part Three / Part 3', () => {
  assert.equal(
    normalizeTitleKey('AVENGERS: Doomsday (Infinity Vision)'),
    normalizeTitleKey('Avengers: Doomsday'),
  );
  assert.equal(normalizeTitleKey('Dune: Part Three '), normalizeTitleKey('DUNE: Part 3'));
  assert.equal(normalizeTitleKey('ពុកម៉ែឈ្នះហើយ (Choose Me)'), normalizeTitleKey('Choose Me'));
  assert.equal(
    normalizeTitleKey('បំពេកូនលើផ្នូរម្ដាយ (Sleeping on Mother s Grave)'),
    normalizeTitleKey("Sleeping On Mother's Grave"),
  );
  assert.equal(
    normalizeTitleKey('Jumanji: Open World/ JUMANJI: ការគេចចេញដ៏អស្ចារ្យ'),
    normalizeTitleKey('Jumanji: Open World'),
  );
  assert.equal(normalizeTitleKey('Frozen III'), normalizeTitleKey('Frozen 3'));
});

test('splitBilingualTitle separates both slash and Khmer (English) formats', () => {
  assert.deepEqual(splitBilingualTitle('ពុកម៉ែឈ្នះហើយ (Choose Me)'), {
    title: 'Choose Me',
    titleKh: 'ពុកម៉ែឈ្នះហើយ',
  });
  assert.deepEqual(splitBilingualTitle('Jumanji: Open World/ JUMANJI: ការគេចចេញដ៏អស្ចារ្យ'), {
    title: 'Jumanji: Open World',
    titleKh: 'JUMANJI: ការគេចចេញដ៏អស្ចារ្យ',
  });
});

test('mergeChainCatalogs deduplicates across chains and extractFallbackForChain preserves stale data', () => {
  const merged = mergeChainCatalogs([
    {
      chain: 'legend',
      status: 'ok',
      fetchedAt: '2026-12-20T11:00:00.000Z',
      error: null,
      branches: [{ id: 'legend:OL', chain: 'legend', sourceId: 'OL', name: 'Legend Olympia', city: 'Phnom Penh' }],
      movies: [
        {
          chain: 'legend',
          sourceId: 'leg-1',
          title: 'Dune: Part Three',
          status: 'now_showing',
          posterUrl: 'https://example.com/legend-dune.jpg',
          rating: 'SC-12+',
          runtimeMinutes: 150,
          releaseDate: '2026-12-16',
          genres: ['Sci-Fi'],
          bookingUrl: 'https://www.legend.com.kh/movies/HO00000147',
        },
      ],
      showtimes: [
        {
          id: 'legend:1',
          chain: 'legend',
          sourceMovieId: 'leg-1',
          movieTitle: 'Dune: Part Three',
          branchId: 'legend:OL',
          branchName: 'Legend Olympia',
          city: 'Phnom Penh',
          date: '2026-12-20',
          time: '14:00',
          format: '2D',
          status: 'available',
          bookingUrl: 'https://www.legend.com.kh/movies/HO00000147',
        },
      ],
    },
    {
      chain: 'sabay',
      status: 'ok',
      fetchedAt: '2026-12-20T11:00:00.000Z',
      error: null,
      branches: [{ id: 'sabay:8101', chain: 'sabay', sourceId: '8101', name: 'Sabay Aeon', city: 'Phnom Penh' }],
      movies: [
        {
          chain: 'sabay',
          sourceId: 'HO00001993',
          title: 'DUNE: Part 3',
          status: 'now_showing',
          posterUrl: 'https://sabaycinema.com/poster.jpg',
          runtimeMinutes: 150,
          releaseDate: '2026-12-16',
          genres: ['Action'],
          bookingUrl: 'https://sabaycinema.com/showtime?movies=HO00001993',
        },
      ],
      showtimes: [
        {
          id: 'sabay:8101:221196',
          chain: 'sabay',
          sourceMovieId: 'HO00001993',
          movieTitle: 'DUNE: Part 3',
          branchId: 'sabay:8101',
          branchName: 'Sabay Aeon',
          city: 'Phnom Penh',
          date: '2026-12-20',
          time: '11:30',
          format: '2D',
          status: 'available',
          bookingUrl: 'https://sabaycinema.com/showtime?movies=HO00001993',
        },
      ],
    },
  ]);

  assert.equal(merged.movies.length, 1);
  assert.deepEqual(merged.movies[0].chains, ['legend', 'sabay']);
  assert.equal(merged.showtimes.length, 2);
  assert.equal(merged.showtimes[0].movieSlug, merged.movies[0].slug);
  assert.equal(merged.showtimes[1].movieSlug, merged.movies[0].slug);

  const staleSabay = extractFallbackForChain(merged, 'sabay', 'HTTP 503');
  assert.equal(staleSabay.status, 'stale');
  assert.equal(staleSabay.movies.length, 1);
  assert.equal(staleSabay.showtimes.length, 1);
  assert.equal(staleSabay.error, 'HTTP 503');
});

test('formatIctDateTime converts timezone-aware timestamps to ICT and preserves naive local strings', () => {
  assert.deepEqual(formatIctDateTime('2026-12-21T02:30:00.000Z'), {
    date: '2026-12-21',
    time: '09:30',
  });
  assert.deepEqual(formatIctDateTime('2026-12-21T09:30:00+07:00'), {
    date: '2026-12-21',
    time: '09:30',
  });
  assert.deepEqual(formatIctDateTime('2026-12-20T17:15:00.000Z'), {
    date: '2026-12-21',
    time: '00:15',
  });
  assert.deepEqual(formatIctDateTime('2026-12-21T10:00:00'), {
    date: '2026-12-21',
    time: '10:00',
  });
  assert.deepEqual(formatIctDateTime(new Date('2026-12-21T02:30:00.000Z')), {
    date: '2026-12-21',
    time: '09:30',
  });
  assert.equal(formatIctDateTime('not-a-date'), null);
  assert.equal(formatIctDateTime(null), null);
});

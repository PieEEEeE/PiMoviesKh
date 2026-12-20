import { fetchWithRetry, sleep } from './http.mjs';

const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

/**
 * Optionally enrich merged movies with TMDB ratings, overviews, and posters
 * when TMDB_API_KEY is set in the environment. Silently skipped if absent.
 */
export async function enrichMoviesWithTmdb(movies, apiKey = process.env.TMDB_API_KEY) {
  if (!apiKey) return movies;

  const enriched = [];
  for (const movie of movies) {
    try {
      const params = new URLSearchParams({
        api_key: apiKey,
        query: movie.title,
        include_adult: 'false',
      });
      if (movie.releaseDate) {
        params.set('year', movie.releaseDate.slice(0, 4));
      }

      const data = await fetchWithRetry(`${TMDB_BASE}/search/movie?${params.toString()}`, {
        retries: 1,
        timeoutMs: 8000,
      });

      const best = Array.isArray(data?.results) ? data.results[0] : null;
      if (best) {
        enriched.push({
          ...movie,
          synopsis: movie.synopsis || best.overview || null,
          posterUrl:
            movie.posterUrl ||
            (best.poster_path ? `${TMDB_IMAGE_BASE}/w500${best.poster_path}` : null),
          backdropUrl:
            movie.backdropUrl ||
            (best.backdrop_path ? `${TMDB_IMAGE_BASE}/w1280${best.backdrop_path}` : null),
          tmdb: {
            id: best.id,
            rating: best.vote_average ? Number(best.vote_average.toFixed(1)) : null,
            voteCount: best.vote_count || 0,
            url: `https://www.themoviedb.org/movie/${best.id}`,
          },
        });
      } else {
        enriched.push(movie);
      }

      // Gentle spacing to stay well within TMDB rate limits
      await sleep(120);
    } catch {
      enriched.push(movie);
    }
  }

  return enriched;
}

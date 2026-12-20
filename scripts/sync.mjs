import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchLegend } from './adapters/legend.mjs';
import { fetchSabay } from './adapters/sabay.mjs';
import { fetchPrime } from './adapters/prime.mjs';
import { mergeChainCatalogs } from './lib/normalize.mjs';
import { enrichMoviesWithTmdb } from './lib/tmdb.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

function parseCliArgs(argv) {
  const args = {
    fallback: path.join(ROOT_DIR, 'data', 'movies.json'),
    out: [
      path.join(ROOT_DIR, 'data', 'movies.json'),
      path.join(ROOT_DIR, 'site', 'data', 'movies.json'),
    ],
  };

  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--fallback' && argv[i + 1]) {
      args.fallback = path.resolve(argv[i + 1]);
      i += 1;
    } else if (argv[i] === '--out' && argv[i + 1]) {
      args.out = [path.resolve(argv[i + 1])];
      i += 1;
    }
  }
  return args;
}

async function readFallbackCatalog(fallbackPath) {
  try {
    const raw = await fs.readFile(fallbackPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Reconstruct a per-chain result from a previously cached unified catalog
 * so a transient failure on one cinema never wipes out its last-known-good data.
 */
export function extractFallbackForChain(previousCatalog, chain, errorMessage) {
  if (!previousCatalog || !Array.isArray(previousCatalog.movies)) {
    return {
      chain,
      status: 'error',
      fetchedAt: null,
      error: errorMessage,
      branches: [],
      movies: [],
      showtimes: [],
    };
  }

  const prevSource = previousCatalog.sources?.[chain];
  const branches = (previousCatalog.branches || []).filter((b) => b.chain === chain);
  const showtimes = (previousCatalog.showtimes || []).filter((s) => s.chain === chain);
  const movies = [];

  for (const movie of previousCatalog.movies) {
    const chainListings = (movie.listings || []).filter((l) => l.chain === chain);
    for (const listing of chainListings) {
      movies.push({
        chain,
        sourceId: listing.sourceId,
        title: movie.title,
        rawTitle: listing.rawTitle || movie.title,
        titleKh: movie.titleKh,
        status: listing.status || movie.status,
        posterUrl: movie.posterUrl,
        backdropUrl: movie.backdropUrl,
        rating: movie.rating,
        runtimeMinutes: movie.runtimeMinutes,
        releaseDate: movie.releaseDate,
        genres: movie.genres || [],
        synopsis: movie.synopsis,
        trailerUrl: movie.trailerUrl,
        bookingUrl: listing.bookingUrl,
        isAdvancedTicket: listing.isAdvancedTicket,
        formatNote: listing.formatNote,
      });
    }
  }

  return {
    chain,
    status: movies.length > 0 ? 'stale' : 'error',
    fetchedAt: prevSource?.fetchedAt || previousCatalog.generatedAt || null,
    error: errorMessage,
    branches,
    movies,
    showtimes,
  };
}

async function runSync() {
  const args = parseCliArgs(process.argv.slice(2));
  const previousCatalog = await readFallbackCatalog(args.fallback);

  const adapters = [
    { chain: 'legend', fn: fetchLegend },
    { chain: 'sabay', fn: fetchSabay },
    { chain: 'prime', fn: fetchPrime },
  ];

  console.log('Syncing Cambodian cinema listings (Legend, Sabay, Prime)...');

  const settled = await Promise.allSettled(
    adapters.map(async ({ chain, fn }) => {
      const start = Date.now();
      const result = await fn();
      const elapsed = ((Date.now() - start) / 1000).toFixed(2);
      console.log(
        `  [ok] ${chain}: ${result.movies.length} movies, ${result.branches.length} branches, ${result.showtimes.length} showtimes (${elapsed}s)`,
      );
      return result;
    }),
  );

  const chainResults = settled.map((outcome, idx) => {
    const { chain } = adapters[idx];
    if (outcome.status === 'fulfilled') {
      return outcome.value;
    }
    const errMsg = outcome.reason?.message || String(outcome.reason);
    console.warn(`  [warn] ${chain} failed: ${errMsg} — using fallback cache if available`);
    return extractFallbackForChain(previousCatalog, chain, errMsg);
  });

  const merged = mergeChainCatalogs(chainResults, {
    generatedAt: new Date().toISOString(),
  });

  if (process.env.TMDB_API_KEY) {
    console.log('Enriching movies with TMDB metadata...');
    merged.movies = await enrichMoviesWithTmdb(merged.movies, process.env.TMDB_API_KEY);
  }

  const json = `${JSON.stringify(merged, null, 2)}\n`;
  for (const outPath of args.out) {
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, json, 'utf8');
    console.log(`Wrote ${path.relative(ROOT_DIR, outPath)}`);
  }

  const okCount = chainResults.filter((r) => r.status === 'ok').length;
  console.log(
    `Sync complete: ${merged.movies.length} unified movies, ${merged.showtimes.length} showtimes (${okCount}/3 chains live).`,
  );

  if (okCount === 0 && merged.movies.length === 0) {
    process.exitCode = 1;
  }
}

// Run when invoked directly via CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSync().catch((err) => {
    console.error('Fatal sync error:', err);
    process.exit(1);
  });
}

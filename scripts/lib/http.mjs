/**
 * Polite HTTP fetch wrapper with timeouts, retries, and clean error reporting.
 */

const DEFAULT_HEADERS = {
  'User-Agent':
    'PiMoviesKh/1.0 (+https://github.com/PieEEEeE/PiMoviesKh; Cambodian cinema schedule tracker)',
  Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,km;q=0.8',
};

export async function fetchWithRetry(
  url,
  {
    headers = {},
    timeoutMs = 15000,
    retries = 2,
    retryDelayMs = 800,
    responseType = 'json',
  } = {},
) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        headers: { ...DEFAULT_HEADERS, ...headers },
        signal: controller.signal,
      });

      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
        error.status = response.status;
        // Do not retry 4xx except 429 Too Many Requests
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw error;
        }
        throw error;
      }

      if (responseType === 'text') {
        return await response.text();
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      const isNonRetryable4xx =
        error.status && error.status >= 400 && error.status < 500 && error.status !== 429;
      if (attempt < retries && !isNonRetryable4xx) {
        await sleep(retryDelayMs * (attempt + 1));
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

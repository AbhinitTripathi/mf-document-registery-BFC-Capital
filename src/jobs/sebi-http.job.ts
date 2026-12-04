import {
  SEBI_MAX_RETRIES,
  SEBI_MIN_REQUEST_GAP_MS,
  SEBI_REQUEST_TIMEOUT_MS,
  SEBI_RETRY_BASE_DELAY_MS,
  SEBI_RETRY_JITTER_MS,
  SEBI_USER_AGENT,
} from "../utils/constants.util";
import { logger } from "../utils/logger.util";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Time of the last request we sent. The scraper makes one request at a time,
// so a single variable is enough to guarantee the gap between requests.
let lastRequestAt = 0;

async function waitForTurn(): Promise<void> {
  const wait = lastRequestAt + SEBI_MIN_REQUEST_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

// A 4xx answer means "you asked for something wrong"; asking again will not help.
class NonRetryableError extends Error {}

// GET a SEBI page and return its HTML. Polite: spaced out, identified, time-limited,
// and retried with growing delays (exponential backoff + random jitter) when SEBI is flaky.
export async function getHtml(url: string): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    await waitForTurn();
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": SEBI_USER_AGENT },
        signal: AbortSignal.timeout(SEBI_REQUEST_TIMEOUT_MS),
      });
      if (res.ok) return await res.text();
      const message = `GET ${url} failed: HTTP ${res.status}`;
      // 429 (slow down) and 5xx (server trouble) may pass on a later try; other 4xx will not.
      if (res.status === 429 || res.status >= 500) throw new Error(message);
      throw new NonRetryableError(message);
    } catch (err) {
      // Everything else (network failure, timeout, 429, 5xx) is worth retrying.
      if (err instanceof NonRetryableError || attempt >= SEBI_MAX_RETRIES) {
        throw err instanceof Error ? err : new Error(String(err));
      }
      const delay = SEBI_RETRY_BASE_DELAY_MS * 2 ** attempt + Math.random() * SEBI_RETRY_JITTER_MS;
      logger.warn(`Request failed (${(err as Error).message}); retry ${attempt + 1}/${SEBI_MAX_RETRIES} in ${Math.round(delay)}ms`, { url });
      await sleep(delay);
    }
  }
}

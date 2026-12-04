import { createHmac, randomBytes } from "node:crypto";
import {
  API_KEY_ALPHABET,
  API_KEY_ID_LENGTH,
  API_KEY_PREFIX,
  API_KEY_SECRET_LENGTH,
} from "./constants.util";
import { env } from "./env.util";

// Random string from crypto-grade randomness. A byte is 0-255, and the alphabet size (62)
// does not divide 256 evenly, so the top bytes are skipped; otherwise some characters would
// be slightly more likely than others.
function randomString(length: number): string {
  const unbiasedLimit = 256 - (256 % API_KEY_ALPHABET.length);
  let result = "";
  while (result.length < length) {
    for (const byte of randomBytes(length)) {
      if (byte < unbiasedLimit && result.length < length) result += API_KEY_ALPHABET[byte % API_KEY_ALPHABET.length];
    }
  }
  return result;
}

// HMAC-SHA256 of the whole key, using the secret pepper from .env. The same key always
// gives the same hash, so one indexed lookup finds it; without the pepper a stolen
// database cannot be used to check guessed keys.
export function hashApiKey(rawKey: string): string {
  return createHmac("sha256", env.API_KEY_PEPPER).update(rawKey).digest("hex");
}

// Make a new key. The raw key is returned so it can be shown ONCE; only prefix and hash are stored.
export function generateApiKey(): { rawKey: string; prefix: string; keyHash: string } {
  const prefix = randomString(API_KEY_ID_LENGTH);
  const rawKey = `${API_KEY_PREFIX}_${prefix}_${randomString(API_KEY_SECRET_LENGTH)}`;
  return { rawKey, prefix, keyHash: hashApiKey(rawKey) };
}

// Basic web scraper: fetches the raw HTML of a URL and saves it to a file.
// Run:  node scraper.js [url]
// Needs Node 18+ (uses the built-in fetch, so no npm install is required).

import { writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// --- Configuration ---------------------------------------------------------
// Default target URL; can be overridden by passing a URL as the first CLI arg.
const DEFAULT_URL = "https://1st-deplyment-abhinit.netlify.app/";
// Abort the request if the server takes longer than this (milliseconds).
const TIMEOUT_MS = 15_000;
// Identify the scraper honestly so site owners know who is requesting.
const USER_AGENT = "test-scraper/1.0 (+basic learning project)";

// Folder where the fetched HTML is saved (next to this script).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(__dirname, "output");

// --- Fetch the HTML --------------------------------------------------------
// Sends a GET request and returns the response body as text.
// AbortController cancels the request if it exceeds TIMEOUT_MS.
async function fetchHtml(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow", // follow 301/302 redirects automatically
      signal: controller.signal,
    });

    // fetch() does NOT throw on 404/500, so check the status ourselves.
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }

    // Warn (but continue) if the server didn't return HTML.
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html")) {
      console.warn(`Warning: content-type is "${contentType}", not HTML`);
    }

    return {
      html: await response.text(),
      finalUrl: response.url, // URL after any redirects
      status: response.status,
    };
  } finally {
    // Always clear the timer so the process can exit cleanly.
    clearTimeout(timer);
  }
}

// --- Save the HTML to disk -------------------------------------------------
// Builds a filename from the hostname + timestamp so runs don't overwrite each other.
async function saveHtml(url, html) {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const host = new URL(url).hostname;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filePath = path.join(OUTPUT_DIR, `${host}_${stamp}.html`);
  await writeFile(filePath, html, "utf8");
  return filePath;
}

// --- Main ------------------------------------------------------------------
// Reads the URL, fetches it, prints a short summary + preview, and saves the file.
async function main() {
  const url = process.argv[2] ?? DEFAULT_URL;
  console.log(`Fetching ${url} ...`);

  try {
    const { html, finalUrl, status } = await fetchHtml(url);

    // Pull the <title> out with a simple regex, just for the summary.
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim();

    const filePath = await saveHtml(finalUrl, html);

    console.log(`Status:     ${status}`);
    console.log(`Final URL:  ${finalUrl}`);
    console.log(`Title:      ${title ?? "(none)"}`);
    console.log(`Size:       ${html.length} characters`);
    console.log(`Saved to:   ${filePath}`);
    console.log("\n--- First 500 characters ---\n" + html.slice(0, 500));
  } catch (err) {
    // AbortError means our timeout fired; anything else is a network/HTTP error.
    const reason = err.name === "AbortError" ? `timed out after ${TIMEOUT_MS} ms` : err.message;
    console.error(`Failed to scrape ${url}: ${reason}`);
    process.exitCode = 1;
  }
}

main();

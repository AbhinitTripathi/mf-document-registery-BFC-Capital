# SEBI Policy Research - Scraping & Re-use of SEBI Website Content

---

## 1. Question

1. Does SEBI publish a scraping policy, and where can it be checked?
2. Can we scrape `sebi.gov.in` to collect **links** to a mutual fund's **SID, SAI and KIM** documents?

---

## 2. Short Answer

- SEBI does **not** publish a scraping policy. Nothing found on SEBI's site allows or forbids scraping, crawling, bots or automated access.
- **Collecting and storing links is allowed.** The Website Policy says linking directly to content needs no prior permission.
- **Re-hosting the PDFs is reproduction.** It needs permission (by mail to SEBI) and the source must be prominently credited.

---

## 3. Where to Check

| What | URL |
|---|---|
| Website Policy (Terms of Use, Copyright, Linking) | https://www.sebi.gov.in/website-policy.html (also linked as "Terms & Conditions" in the footer of SEBI pages) |
| Crawler rules | https://www.sebi.gov.in/robots.txt |
| Data access circular (Feb 25, 2022) | https://www.sebi.gov.in/legal/circulars/feb-2022/approach-to-securities-market-data-access-and-terms-of-usage-of-data-provided-by-data-sources-in-indian-securities-market_56420.html |

---

## 4. SEBI Website Policy

Source: https://www.sebi.gov.in/website-policy.html

> **Note:** The page does **not** mention scraping, crawling, bots, robots.txt or automated access anywhere.

### Copyright / Reproduction

- "Material featured on this Website may be reproduced free of charge after taking proper permission by sending a mail to us."
- The material "has to be reproduced accurately and not to be used in a derogatory manner or in a misleading context."
- "Wherever the material is being published or issued to others, the source must be prominently acknowledged."
- The permission "shall not extend to any material which is identified as being copyright of a third party." Permission for such material must come from the respective copyright holders.
- The policy does **not** give a specific email address. It only says "sending a mail to us".

### Linking

- "We do not object to you linking directly to the information that is hosted on this Website" and "no prior permission is required for the same."
- "we would like you to inform us about any links provided to this Website". This is a request, not a condition for linking.
- "we do not permit our pages to be loaded into frames on your site."
- "The pages belonging to this Website must load into a newly opened browser window of the User."

### Disclaimer / Liability

- "SEBI accepts no responsibility in relation to the accuracy, completeness, usefulness or otherwise, of the contents."
- "In no event will SEBI be liable for any expense, loss or damage ... arising from use, or loss of use, of data".

---

## 5. robots.txt

Source: https://www.sebi.gov.in/robots.txt (contents as fetched on 2026-12-02)

```
User-agent: *
Disallow: 
Disallow: /js
Disallow: /hindi/js
Disallow: /css
Disallow: /hindi/css
```

- The rules apply to all user agents.
- Only the `/js`, `/css`, `/hindi/js` and `/hindi/css` folders are blocked. Circulars, orders, filings and PDFs are open to crawlers from a technical point of view.

---

### Design Implications

- Store **source URLs**, not copies, for anything served to users from `sebi.gov.in`. If the PDFs are cached internally (e.g. for hashing or change detection), do not serve them to users unless SEBI has given permission.
- Open documents in a new tab or as a direct link, never inside an embed.
- Polite crawling (good practice, not a SEBI requirement): low request rate, cache what has already been fetched, and a clear `User-Agent`.

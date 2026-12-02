# Domain Research - Mutual Funds & Data Sources

---

## 1. Core Vocab

- **Sponsor** sets up the trust
- **Trustee** oversees it to protect investors
- **AMC (Asset Management Company)** is hired to run the money
- **Net Asset Value (NAV)** is the price of a single unit of a mutual fund scheme. It is calculated once a day after market hours
  - `(Total Assets - Total Liabilities) / Total Number of Outstanding Units`

> **Note:** When an AMC is acquired (e.g. L&T MF → HSBC MF), it is the sponsor/ownership that changes. For the registry this means every scheme of the old AMC moves to the new AMC in one atomic operation, and the old AMC name is kept as an alias.

---

## 2. Scheme

- Single fund with its own:
  - Investment objectives
  - Fund manager
  - Benchmarks
  - (One big pool of money)

### Plan

- Every scheme can have 2 plans
  - **Direct:** buy straight from AMC
  - **Regular:** buy through a distributor on an expense ratio

### Options

- Within each plan, we choose what happens to the profits:
  - **Growth:** profits stay in and compound
  - **IDCW (Income Distribution cum Capital Withdrawal):** payouts are made or reinvested

> **Note:** 1 Scheme × 2 Plans × 2–3 options = 4–6 separate NAVs (common/general case). Each will have its own AMFI codes. Scheme is the parent entity and each Plan-Option combination is a child. AMFI's daily NAV will list these children and not the parent.

> **Note:** 4–6 is the common case, not a rule. A scheme can have many more codes because:
>
> - IDCW payout and reinvestment usually share **one AMFI code** with **two ISINs** (separate columns). Plans must store both ISINs.
> - Debt funds often have **IDCW frequencies** (daily / weekly / monthly / quarterly), each with its own code
> - Older schemes carry **legacy plans** (e.g. old Retail / Institutional plans) closed to new money but still listed for existing investors
>
> **Design impact:** grouping plan-option rows into a scheme must work for a scheme with 2 codes and one with 12+.

---

## 3. Special Scheme Types

### NFO (New Fund Offer)

- Like an IPO for a fund, launch window of a new scheme (generally up to 15 days).
- After the NFO, an open-ended scheme reopens for continuous buying and selling at NAV.

> **Note:** NFO open/close dates must be stored on the scheme (the client API returns them), and changes to them (extensions) must be logged in history.

### FMP (Fixed Maturity Plan)

- Closed-ended debt scheme with a fixed maturity date.
- MF cousin of FD
- Buys bonds maturing around the same date, holds them, and returns money at maturity.
- You can't redeem early with the AMC

> **Note:** FMPs end on their own. The registry needs a maturity date and a `MATURED` terminal status.

### Side Pockets

- If a bond is downgraded to junk, the AMC can put it into a separate segregated portfolio.
- When money is recovered then only the "pre-junk" investors get it, new investor money always goes in the clean main portfolio.
- Existing investors cannot be diluted or rushed out.

> **Note:** In the data, a segregated portfolio appears as a **new scheme-like entry** with "Segregated Portfolio" in its name and its **own AMFI codes**. It takes no new money and must link back to its parent scheme.

---

## 4. Required Documents Understanding

### SID (Scheme Information Document)

- Legal offer document for a scheme
- Mentions the following:
  - Objectives
  - Asset allocation table
  - Benchmark
  - Fund manager
  - Risk
  - Plans/Options
  - Exit load
  - Minimum investments

### KIM (Key Information Memorandum)

- Short summary of the SID attached to every application form

> **Note:** AMCs often bundle several schemes into **one KIM PDF**. The scheme ↔ document relationship is therefore **many-to-many** and needs its own link collection.

### SAI (Statement of Additional Information)

- Fund-house-level info, applies to every scheme
- Mentions the following:
  - Sponsor
  - Trustee
  - AMC details
  - Governance
  - Valuation policy
  - Tax
  - Investor rights

> **Note:** The SAI is attached to the **AMC**, not copied to each scheme. It is typically updated once a year after the financial year ends (March), which is why the SAI refresh job has extra checks after FY end.

### Factsheet

- Monthly report
- Mentions the following:
  - AUM (Assets Under Management): total money a firm manages on behalf of its investors
  - Top holdings
  - Sector split: how much of AUM is in different sectors
  - Returns vs benchmark
  - Expense ratio
  - …

> **Note:** Usually one PDF per AMC per month (some AMCs publish per scheme). Publication date differs per AMC, typically within the first ~10 days of the next month - hence "monthly, retried daily until the new edition appears."

### Addenda

- Changes made between document updates
- Mentions the following:
  - Fund manager change
  - Exit load change
  - Renaming
  - Merger
  - …

> **Note:** An addendum can apply to **one scheme, several schemes, or every scheme of an AMC**. Example: after the 2026 regulations, AMCs such as HSBC MF and Baroda BNP Paribas MF issued single notice-cum-addenda covering the SIDs/KIMs of all their schemes (Baroda's also covered the SAI). The document link design must support AMC-wide attachment for addenda, not only for SAIs.

### Document summary

| Document | Belongs to | Changes |
|---|---|---|
| SID | One scheme | At launch, then via addenda (same URL can get new content) |
| KIM | Often several schemes | Alongside the SID |
| SAI | Whole AMC | Typically yearly, after FY end |
| Factsheet | Usually whole AMC | Monthly |
| Addenda | One, several or all schemes of an AMC | Any time |

---

## 5. About Scheme

### Lifecycle

- **Filing:** AMC files draft SID to SEBI and gets comments
- **NFO:** Starting money is collected and units are allocated
- **Ongoing life**
- **Changes during life**

### Scheme can end in 4 ways

- **Maturity:** Closed-ended schemes, pay out on maturity dates
- **Merger:** Scheme is absorbed into another scheme
  - Investors receive units of surviving scheme
  - Merged scheme NAV history stops
- **Winding Up:** Scheme is liquidated and investors are paid out
- **Conversion:** Closed-ended scheme is converted into open-ended scheme

> **Note:** Scheme statuses named in the assignment: `DRAFT_FILED`, `WITHDRAWN`, `NFO_OPEN`, `ACTIVE`, `MERGED`, `WOUND_UP`, `MATURED`. *(p.4–5, cases 1, 2, 3, 5, 8, 11, 12)*
>
> **Note:** A draft SID filed for an NFO creates the scheme as `DRAFT_FILED`. The draft link is stored separately and never presented as the final SID. If the draft lapses or is withdrawn (no final SID or launch within SEBI's validity window), the scheme is marked `WITHDRAWN`, and its record and links are kept for audit. *(p.4, cases 1–2)*
>
> **Note:** When a scheme is merged into another, it becomes `MERGED` with a pointer to the surviving scheme, and the API can follow the redirect. When several schemes merge into a new one, the pointers are many-to-one and the new scheme gets its own record. Merge and successor pointers are part of the scheme's status history. *(p.4–5, cases 8–9; p.6, §4.1 item 2)*

---

## 6. Identifiers

- **AMFI scheme code**
  - Number AMFI assigns to each plan + option
  - Stable. Survives renames
- **ISIN**
  - 12 character international security ID for each plan + option
  - IDCW often has two for payouts and reinvestments
  - Stable. Can be used for cross checking
- **Scheme Name**
  - Human readable name
  - Not stable. Can change with takeovers, renames or recategorisation
- **AMC name**
  - Name given to the fund house
  - Not stable. Changes with acquisitions

> **Note:** AMFI and ISIN codes are used to identify things. There are no official IDs for parent schemes (AMFI docs) themselves so we need to create our own Scheme ID and hang AMFI codes under that.

> A generic `externalIdentifiers` can store (entity, provider, code) holds AMFI codes and ISINs now, and leaves room for third-party data provider codes later (out of scope).

---

## 7. How Schemes are Classified

### Structure

- **Open-ended:** buy & sell any day
- **Closed-ended:** fixed term
- **Interval:** opens for transactions only at set intervals

### SEBI Category

- Every scheme belongs to one defined category:
  - Large Cap
  - Mid Cap
  - Small Cap
  - Liquid
  - Corporate Bond
  - Balanced Advantage
  - …

> **Note:** In AMFI's NAV file the category comes from header lines such as `Open Ended Schemes(Equity Scheme - Large Cap Fund)`, which apply to all rows below them. SEBI's 2017 categorisation forced AMCs to fit funds into these categories, which caused many of the renames and mergers the registry must handle.

### Passive Funds

- Index Funds
- ETFs
- Fund of Funds
- …

> **Note:** Passive funds have near-identical names across AMCs (e.g. "Nifty 50 Index Fund" at ~30 AMCs). 
>
> Narrow candidates by the AMC of the source site, and send anything still ambiguous to the review queue.

### New AMCs

- The 2026 regulation results in new smaller AMCs that can appear (How?)
- Daily scan must detect new AMCs
- SIF are new product types

> **Note (answering "How?"):** The 2026 regulations fold in the **MF Lite** regime, which has relaxed sponsor requirements for AMCs that run only passive funds (index funds / ETFs). Lower entry barriers mean new, smaller fund houses can register. They show up first as SEBI filings and later as new AMC headers in AMFI's NAV file.

> **Note:** SIFs (Specialized Investment Funds) are a separate product category between mutual funds and PMS. The scheme model should carry a product-type field so SIFs can be labelled and filtered.

- Classification will be important for filtering functionality

---

## 8. Data Sources

### SEBI — Securities and Exchange Board of India

**What it is:** India's securities market regulator. Every new mutual fund scheme must be filed with SEBI before launch, so SEBI is the **earliest** place a new scheme appears.

**What it provides:**

- Filings → Mutual Funds, with separate listings for SAI, SID and KIM (`OtherAction.do?doMutualFund=yes&mftype=1|2|3`)
- A searchable filings index
- Draft SIDs stay on SEBI's site for **21 working days after filing**; a draft is not the final document

> **Note:** The 21-working-day window means:
>
> - The NFO / new filing scan **must run daily**, or drafts can be missed entirely
> - A draft's link **will die later** — link health marking it broken is expected, not an error
> - Drafts are stored with a **draft flag** and never presented as the official SID; the final SID replaces it as current

> **Note:** SEBI filings are how the system learns about a scheme **before AMFI assigns codes** (edge case 22). Such schemes are created as `DRAFT_FILED` / `NFO_OPEN`, or sent to review — never guessed.

> **To verify:** which `mftype` value maps to SAI, SID and KIM; how drafts are labelled vs finals; pagination (page reload vs XHR/JSON).

### AMFI — Association of Mutual Funds in India

**What it is:** The industry association of all SEBI-registered AMCs. It publishes industry-wide data, including the daily NAV of every plan-option, which makes it the most complete list of **what exists today**.

**What it provides:**

- `NAVAll.txt` — daily NAV file; the **scheme master**
- SID and SAI PDFs hosted on `portal.amfiindia.com/spages/…` (e.g. a Navi NFO SID dated August 27, 2026)
- Scheme details pages with extra attributes (launch dates, scheme type)

> **Note:** NAVAll.txt is the anchor for the registry:
>
> - New codes → new plans or new schemes
> - Same code, new name → rename
> - Codes that **disappear** → merger, wind-up or maturity (the sync must detect vanished codes, not just new ones)
> - Changed AMC header for existing codes → AMC takeover

> **Note:** The same document can exist on AMFI's portal **and** on the AMC's own site at different URLs. Deduplication must use the **content hash**, not the URL.

### AMC Websites

**What they are:** Each fund house's own website (40+ of them), each with its own layout.

**What they provide:**

- The **freshest** source for SID/KIM addenda
- Monthly factsheets
- SIDs, KIMs and SAIs for their own schemes

> **Note:** Every site differs, so ingestion is **adapter-based**: one adapter per source behind a common interface. A layout change at one AMC breaks only its adapter and raises an alert.

---

## 9. Regulation Change in 2026

- The SEBI (Mutual Funds) Regulations, 2026 were notified on January 14, 2026 and came into force on April 1, 2026, replacing the 1996 regulations
- A new Master Circular followed on March 20, 2026, moving SID, SAI and KIM into prescribed formats
- The regulations have been amended since (July 2026 and later in the year)

> **Note:** What this means for the data:
>
> - **Two generations of documents:** pre-April-2026 documents use the old layout, newer ones the prescribed format. Anything reading document contents (titles, dates, bonus PDF parsing) must handle both.
> - **Waves of AMC-wide addenda** when rules change (see Addenda note).
> - **New AMCs and product types** (MF Lite, SIF).

---

## 10. Still to Verify (hands-on research)

1. In NAVAll.txt, find one debt fund with IDCW frequencies and one fund with legacy plans; count their codes
2. On SEBI, map each `mftype` value to SAI / SID / KIM, and see how drafts are labelled vs finals
3. Find the Navi NFO SID on AMFI's portal and the same document on Navi's site; compare URLs
4. On the two chosen AMC sites, find one AMC-wide addendum and one scheme-specific addendum
5. Compare one SID from before April 2026 with one from after; note the layout differences

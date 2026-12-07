import type { Types } from "mongoose";
import { AmcModel } from "../models/amc.model";
import { DocumentModel } from "../models/document.model";
import { SchemeModel } from "../models/scheme.model";
import { DOCUMENT_SOURCE } from "../utils/constants.util";
import { logger } from "../utils/logger.util";
import { normalizeName } from "../utils/normalize.util";
import type { ScrapedDocument } from "./sebi-types.job";

export interface IngestStats {
  processed: number;
  inserted: number; // documents we had never seen
  alreadyKnown: number; // documents we had; only lastSeenAt was refreshed
  failed: number;
}

// Saves scraped documents to MongoDB. Every write is an upsert on a unique key
// (amcs.slug, schemes.{amcId, normalizedName}, documents.{sourceUrl, pdfUrl}), so running it
// twice on the same data creates no duplicates.
export async function ingestDocuments(docs: ScrapedDocument[]): Promise<IngestStats> {
  const stats: IngestStats = { processed: 0, inserted: 0, alreadyKnown: 0, failed: 0 };

  // Within one run, many documents share the same AMC or scheme. Remember the ids we
  // already resolved so we do not repeat the same upsert hundreds of times.
  const amcs = new Map<string, { id: Types.ObjectId; name: string }>();
  const schemeIds = new Map<string, Types.ObjectId>();

  for (const doc of docs) {
    stats.processed++;
    try {
      // 1. AMC, keyed by slug. $addToSet records which document types it has.
      const amcKey = `${doc.amcSlug}:${doc.type}`;
      let amc = amcs.get(amcKey);
      if (!amc) {
        const found = await AmcModel.findOneAndUpdate(
          { slug: doc.amcSlug },
          { $setOnInsert: { name: doc.amcName }, $addToSet: { docTypes: doc.type } },
          { upsert: true, returnDocument: "after" },
        );
        amc = { id: found._id, name: found.name };
        amcs.set(amcKey, amc);
      }
      const amcId = amc.id;

      // 2. Scheme, keyed by AMC + normalized name. SAI skips this: it belongs to the AMC.
      let schemeId: Types.ObjectId | null = null;
      if (doc.schemeName) {
        const normalizedName = normalizeName(doc.schemeName);
        const schemeKey = `${amcId}:${normalizedName}:${doc.type}`;
        schemeId = schemeIds.get(schemeKey) ?? null;
        if (!schemeId) {
          const scheme = await SchemeModel.findOneAndUpdate(
            { amcId, normalizedName },
            // The AMC's stored name, not this page's spelling, so one AMC never shows two names.
            { $setOnInsert: { name: doc.schemeName, amcName: amc.name }, $addToSet: { docTypes: doc.type } },
            { upsert: true, returnDocument: "after" },
          );
          schemeId = scheme._id;
          schemeIds.set(schemeKey, schemeId);
        }
      }

      // 3. Document, keyed by SEBI page + PDF. A new PDF on a known page is a new version and
      //    gets its own row. Already known: only refresh lastSeenAt (old versions are never changed or deleted).
      const now = new Date();
      const result = await DocumentModel.updateOne(
        { sourceUrl: doc.sourceUrl, pdfUrl: doc.pdfUrl },
        {
          $setOnInsert: {
            type: doc.type,
            amcId,
            schemeId,
            title: doc.title,
            pdfUrl: doc.pdfUrl,
            filingDate: doc.filingDate,
            firstSeenAt: now,
            source: DOCUMENT_SOURCE.SEBI,
          },
          $set: { lastSeenAt: now },
        },
        { upsert: true },
      );
      if (result.upsertedCount > 0) stats.inserted++;
      else stats.alreadyKnown++;
    } catch (err) {
      // One bad record must not stop the rest.
      stats.failed++;
      logger.warn(`Could not save ${doc.type} "${doc.title}"`, { err, sourceUrl: doc.sourceUrl });
    }
  }

  logger.info("SEBI ingest finished", stats);
  return stats;
}

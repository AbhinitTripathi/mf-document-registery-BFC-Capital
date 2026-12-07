import { Schema, model, type InferSchemaType } from "mongoose";
import { DOC_TYPES, DOCUMENT_SOURCE } from "../utils/constants.util";

// One PDF filed on SEBI. SID/KIM point at a scheme; SAI has schemeId null and belongs to the AMC.
const documentSchema = new Schema(
  {
    type: { type: String, enum: DOC_TYPES, required: true },
    amcId: { type: Schema.Types.ObjectId, ref: "Amc", required: true },
    schemeId: { type: Schema.Types.ObjectId, ref: "Scheme", default: null },
    title: { type: String, required: true },
    sourceUrl: { type: String, required: true }, // the SEBI page
    pdfUrl: { type: String, required: true },
    filingDate: { type: Date, default: null },
    firstSeenAt: { type: Date, required: true, default: () => new Date() },
    lastSeenAt: { type: Date, required: true, default: () => new Date() },
    source: { type: String, default: DOCUMENT_SOURCE.SEBI }, // AMFI-ready: other sources can be added later
  },
  { timestamps: true },
);

// Upsert key. A SEBI page is per scheme (per AMC for SAI) and keeps its URL when the AMC
// files a new PDF, so the page alone can't tell versions apart; page + PDF can.
documentSchema.index({ sourceUrl: 1, pdfUrl: 1 }, { unique: true });

// "Latest" = newest filingDate, so these indexes answer it directly.
documentSchema.index({ schemeId: 1, type: 1, filingDate: -1 }); // newest SID/KIM of a scheme
documentSchema.index({ amcId: 1, type: 1, filingDate: -1 }); // newest SAI of an AMC

export type DocumentRecord = InferSchemaType<typeof documentSchema>;
export const DocumentModel = model("Document", documentSchema, "documents");

import { Schema, model, type InferSchemaType } from "mongoose";
import { DOC_TYPES } from "../utils/constants.util";

// A fund, e.g. "Axis Bluechip Fund". SID and KIM documents belong to a scheme.
const schemeSchema = new Schema(
  {
    amcId: { type: Schema.Types.ObjectId, ref: "Amc", required: true },
    name: { type: String, required: true, trim: true },
    normalizedName: { type: String, required: true }, // see normalizeName()
    amcName: { type: String, required: true }, // copied from the AMC so search needs one collection
    docTypes: { type: [String], enum: DOC_TYPES, default: [] },

    // Optional fields kept ready so AMFI data can be added later without a migration.
    category: { type: String },
    status: { type: String },
    amfiSchemeCodes: { type: [String], default: [] },
  },
  { timestamps: true },
);

// One scheme per AMC and normalized name, so ingestion upserts never duplicate.
schemeSchema.index({ amcId: 1, normalizedName: 1 }, { unique: true });

export type Scheme = InferSchemaType<typeof schemeSchema>;
export const SchemeModel = model("Scheme", schemeSchema, "schemes");

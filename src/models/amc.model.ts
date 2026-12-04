import { Schema, model, type InferSchemaType } from "mongoose";
import { DOC_TYPES } from "../utils/constants.util";

// A fund house, e.g. "Axis Mutual Fund".
const amcSchema = new Schema(
  {
    name: { type: String, required: true, trim: true }, // as SEBI spells it (first seen)
    slug: { type: String, required: true, unique: true }, // identity key, see toAmcSlug()
    docTypes: { type: [String], enum: DOC_TYPES, default: [] },
  },
  { timestamps: true }, // adds createdAt and updatedAt
);

export type Amc = InferSchemaType<typeof amcSchema>;
export const AmcModel = model("Amc", amcSchema, "amcs");

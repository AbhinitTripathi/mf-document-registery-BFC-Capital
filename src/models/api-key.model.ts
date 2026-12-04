import { Schema, model, type InferSchemaType } from "mongoose";
import { KEY_STATUS, SCOPES } from "../utils/constants.util";

// One key belonging to a client. The raw key is never stored: only a readable
// prefix (for logs and listings) and an HMAC hash (for lookups).
const apiKeySchema = new Schema(
  {
    clientId: { type: Schema.Types.ObjectId, ref: "ApiClient", required: true, index: true },
    prefix: { type: String, required: true },
    keyHash: { type: String, required: true, unique: true }, // one indexed lookup per request
    scopes: { type: [String], enum: SCOPES, required: true },
    status: { type: String, enum: Object.values(KEY_STATUS), default: KEY_STATUS.ACTIVE },
    expiresAt: { type: Date, default: null }, // set on the old key when it is rotated
    lastUsedAt: { type: Date },
  },
  { timestamps: true },
);

export type ApiKey = InferSchemaType<typeof apiKeySchema>;
export const ApiKeyModel = model("ApiKey", apiKeySchema, "api_keys");

import { Schema, model, type InferSchemaType } from "mongoose";
import { CLIENT_STATUS, DEFAULT_RATE_LIMIT_PER_MINUTE } from "../utils/constants.util";

// A consumer of the API, e.g. "Prodigy Pro". A client can hold several keys.
const apiClientSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    status: { type: String, enum: Object.values(CLIENT_STATUS), default: CLIENT_STATUS.ACTIVE },
    rateLimitPerMinute: { type: Number, required: true, default: DEFAULT_RATE_LIMIT_PER_MINUTE },
    lastUsedAt: { type: Date },
  },
  { timestamps: true },
);

export type ApiClient = InferSchemaType<typeof apiClientSchema>;
export const ApiClientModel = model("ApiClient", apiClientSchema, "api_clients");

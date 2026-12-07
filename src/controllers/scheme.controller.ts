import type { Types } from "mongoose";
import { AmcModel } from "../models/amc.model";
import { DocumentModel } from "../models/document.model";
import { SchemeModel } from "../models/scheme.model";
import { ApiError } from "../utils/api-error.util";
import { ApiResponse } from "../utils/api-response.util";
import { asyncHandler } from "../utils/async-handler.util";
import { AMC_DOC_TYPE, NEWEST_DOCUMENT_FIRST, SCHEME_DOC_TYPES, type SchemeDocType } from "../utils/constants.util";
import { toAmcSlug } from "../utils/normalize.util";
import { buildSearchPipeline, buildSearchTokens, toIstDate } from "../utils/search.util";
import { idParams } from "../validators/common.validator";
import { searchSchemesQuery } from "../validators/scheme.validator";

interface FoundScheme {
  _id: Types.ObjectId;
  name: string;
  amcId: Types.ObjectId;
  amcName: string;
}

interface DocumentSummary {
  pdfUrl: string;
  filingDate: string | null;
}

interface LatestDocument {
  _id: unknown;
  pdfUrl: string;
  filingDate: Date | null;
}

const toSummary = (doc: LatestDocument): DocumentSummary => ({
  pdfUrl: doc.pdfUrl,
  filingDate: toIstDate(doc.filingDate),
});

type LatestDocuments = Awaited<ReturnType<typeof getLatestDocuments>>;

function toSchemeResponse(s: FoundScheme, documents: LatestDocuments) {
  return {
    id: String(s._id),
    name: s.name,
    amc: { id: String(s.amcId), name: s.amcName },
    documents: documents.get(String(s._id)),
  };
}

// For a page of schemes, find each scheme's newest SID and KIM and each AMC's newest SAI.
// Two queries for the whole page (not one per scheme), each served by an index.
// Returns the same three keys for every scheme; a type with nothing on file is null.
export async function getLatestDocuments(schemes: FoundScheme[]) {
  const schemeIds = schemes.map((s) => s._id);
  const amcIds = [...new Map(schemes.map((s) => [String(s.amcId), s.amcId])).values()]; // unique AMCs

  const [schemeDocs, amcDocs] = await Promise.all([
    DocumentModel.aggregate<LatestDocument & { _id: { schemeId: Types.ObjectId; type: SchemeDocType } }>([
      { $match: { schemeId: { $in: schemeIds }, type: { $in: SCHEME_DOC_TYPES } } },
      { $sort: NEWEST_DOCUMENT_FIRST },
      { $group: { _id: { schemeId: "$schemeId", type: "$type" }, pdfUrl: { $first: "$pdfUrl" }, filingDate: { $first: "$filingDate" } } },
    ]),
    DocumentModel.aggregate<LatestDocument & { _id: Types.ObjectId }>([
      { $match: { amcId: { $in: amcIds }, type: AMC_DOC_TYPE } },
      { $sort: NEWEST_DOCUMENT_FIRST },
      { $group: { _id: "$amcId", pdfUrl: { $first: "$pdfUrl" }, filingDate: { $first: "$filingDate" } } },
    ]),
  ]);

  const bySchemeAndType = new Map(schemeDocs.map((d) => [`${d._id.schemeId}:${d._id.type}`, toSummary(d)]));
  const saiByAmc = new Map(amcDocs.map((d) => [String(d._id), toSummary(d)]));

  return new Map(
    schemes.map((s) => [
      String(s._id),
      {
        SID: bySchemeAndType.get(`${s._id}:SID`) ?? null,
        KIM: bySchemeAndType.get(`${s._id}:KIM`) ?? null,
        SAI: saiByAmc.get(String(s.amcId)) ?? null,
      },
    ]),
  );
}

// GET /v1/schemes?q=axsi bluchip&amc=axis&docType=SID&page=1&limit=20
export const searchSchemes = asyncHandler(async (req, res) => {
  const { q, amc, docType, page, limit } = searchSchemesQuery.parse(req.query);

  // The filter works on the AMC's id, so turn the slug into one. Unknown AMC: nothing can match.
  let amcId: Types.ObjectId | undefined;
  if (amc) {
    const found = await AmcModel.findOne({ slug: toAmcSlug(amc) }).select("_id");
    if (!found) return ApiResponse.ok(res, [], { page, limit, total: 0 });
    amcId = found._id;
  }

  const [result] = await SchemeModel.aggregate<{ data: FoundScheme[]; total: { count: number }[] }>(
    buildSearchPipeline({ tokens: buildSearchTokens(q), amcId, docType, page, limit }),
  );
  const schemes = result?.data ?? [];
  const total = result?.total[0]?.count ?? 0;

  const documents = schemes.length > 0 ? await getLatestDocuments(schemes) : new Map();

  ApiResponse.ok(res, schemes.map((s) => toSchemeResponse(s, documents)), { page, limit, total });
});

// GET /v1/schemes/:id: one scheme with its latest documents, in the same shape as a search result.
export const getScheme = asyncHandler(async (req, res) => {
  const { id } = idParams.parse(req.params);
  const scheme = await SchemeModel.findById(id).select("name amcId amcName").lean<FoundScheme>();
  if (!scheme) throw ApiError.notFound("SCHEME_NOT_FOUND", "No scheme with that id");

  ApiResponse.ok(res, toSchemeResponse(scheme, await getLatestDocuments([scheme])));
});

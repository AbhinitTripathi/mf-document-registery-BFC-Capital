import { NOISE_WORDS } from "./constants.util";

// Lowercase, "&" -> "and", punctuation removed, noise words dropped, spaces collapsed.
// Used as the stored `normalizedName` and as the scheme upsert key.
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((word) => word && !NOISE_WORDS.has(word))
    .join(" ");
}

// AMC identity key (the unique `amcs.slug`). SEBI spells the same AMC differently
// ("DSP Mutual  Fund", "Jio BlackRock" vs "JioBlackRock"), so we drop the trailing
// "mutual fund" / "mf" and remove ALL spaces and punctuation: -> "dsp", "jioblackrock".
export function toAmcSlug(amcName: string): string {
  return amcName
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s(mutual fund|mf)$/, "")
    .replace(/\s/g, "");
}

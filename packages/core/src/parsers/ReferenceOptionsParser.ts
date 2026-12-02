import type { ConstraintDeferrability, ConstraintInitially, MatchType, ReferentialAction } from "../models/CreateTableQuery";
import type { Lexeme } from "../models/Lexeme";

const MATCH_KEYWORDS = new Map<string, MatchType>([
    ["match full", "full"],
    ["match partial", "partial"],
    ["match simple", "simple"]
]);

const REFERENTIAL_ACTIONS = new Map<string, ReferentialAction>([
    ["cascade", "cascade"],
    ["restrict", "restrict"],
    ["no action", "no action"],
    ["set null", "set null"],
    ["set default", "set default"]
]);

const DEFERRABILITY_KEYWORDS = new Map<string, ConstraintDeferrability>([
    ["deferrable", "deferrable"],
    ["not deferrable", "not deferrable"]
]);

const INITIALLY_KEYWORDS = new Map<string, ConstraintInitially>([
    ["initially immediate", "immediate"],
    ["initially deferred", "deferred"]
]);

/** Reads only the options following a REFERENCES target and leaves the next clause to its caller. */
export function parseReferenceOptions(lexemes: Lexeme[], index: number) {
    let matchType: MatchType = null;
    let onDelete: ReferentialAction | null = null;
    let onUpdate: ReferentialAction | null = null;
    let deferrable: ConstraintDeferrability = null;
    let initially: ConstraintInitially = null;

    while (index < lexemes.length) {
        const keyword = lexemes[index].value.toLowerCase();
        if (MATCH_KEYWORDS.has(keyword)) {
            matchType = MATCH_KEYWORDS.get(keyword)!;
        } else if (keyword === "match") {
            // A separately tokenized MATCH descriptor is consumed even when unrecognized.
            index++;
            matchType = (lexemes[index]?.value.toLowerCase() ?? "") as MatchType;
        } else if (keyword === "on delete" || keyword === "on update") {
            index++;
            const action = REFERENTIAL_ACTIONS.get(lexemes[index]?.value.toLowerCase() ?? "") ?? null;
            if (keyword === "on delete") {
                onDelete = action;
            } else {
                onUpdate = action;
            }
        } else if (DEFERRABILITY_KEYWORDS.has(keyword)) {
            deferrable = DEFERRABILITY_KEYWORDS.get(keyword)!;
        } else if (INITIALLY_KEYWORDS.has(keyword)) {
            initially = INITIALLY_KEYWORDS.get(keyword)!;
        } else {
            break;
        }
        index++;
    }

    return { options: { matchType, onDelete, onUpdate, deferrable, initially }, newIndex: index };
}

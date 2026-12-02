import type { Lexeme } from "../models/Lexeme";
import type { ValueComponent } from "../models/ValueComponent";

interface TokenRange {
    first: number;
    last: number;
}

// Nested SELECTs share the input token array. Only source-aware parses allocate a range table.
const trackedInputs = new WeakMap<Lexeme[], WeakMap<ValueComponent, TokenRange>>();

export function trackExpressionRanges(lexemes: Lexeme[]): WeakMap<ValueComponent, TokenRange> {
    const ranges = new WeakMap<ValueComponent, TokenRange>();
    trackedInputs.set(lexemes, ranges);
    return ranges;
}

export function recordExpressionRange(lexemes: Lexeme[], expression: ValueComponent, first: number, next: number): void {
    trackedInputs.get(lexemes)?.set(expression, { first, last: next - 1 });
}

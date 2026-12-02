import { TokenType } from "../models/Lexeme";
import { ParenExpression, type ValueComponent } from "../models/ValueComponent";
import { trackExpressionRanges } from "../parsers/ExpressionSourceRanges";
import { parseCompleteSelectQuery } from "../parsers/SelectQueryParser";
import { SqlTokenizer } from "../parsers/SqlTokenizer";

export function parseOptionalConditionSource(sql: string) {
    const tokens = new SqlTokenizer(sql).readLexemes();
    const ranges = trackExpressionRanges(tokens);
    const query = parseCompleteSelectQuery(tokens);

    function sliceTokens(first: number, last: number) {
        const start = tokens[first].position!.startPosition;
        const end = tokens[last].position!.endPosition;
        return { start, end, text: sql.slice(start, end) };
    }

    function rangeOf(expression: ValueComponent) {
        const range = ranges.get(expression);
        if (!range) {
            return undefined;
        }

        const { first, last } = range;
        const previous = tokens[first - 1];
        const next = tokens[last + 1];
        let from = first;
        let to = last;
        if (previous?.type === TokenType.Operator && previous.value === "and") {
            from--;
        } else if (next?.type === TokenType.Operator && next.value === "and") {
            to++;
        } else if (previous?.type === TokenType.Command && previous.value === "where") {
            from--;
        }

        return {
            sourceRange: sliceTokens(first, last),
            removalRange: sliceTokens(from, to),
            // Preserve the existing token indices for branches that actually have wrapper parentheses.
            ...(expression instanceof ParenExpression ? { openParenIndex: first, closeParenIndex: last } : {})
        };
    }

    return { query, rangeOf };
}

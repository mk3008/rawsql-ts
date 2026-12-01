import { BaseTokenReader } from './BaseTokenReader';
import { Lexeme, TokenType } from '../models/Lexeme';
import { StringUtils } from '../utils/stringUtils';
import { KeywordTrie } from '../models/KeywordTrie';
import { KeywordParser } from '../parsers/KeywordParser';

const trie = new KeywordTrie([
    ["grouping", "sets"],
    // ARRAY has special syntax with [] arguments, so it is forcibly treated as a function
    ["array"],
]);
const keywordParser = new KeywordParser(trie);
export { trie as functionKeywordTrie };

/**
 * Reads SQL identifier tokens
 */
export class FunctionTokenReader extends BaseTokenReader {
    protected tryReadDialectSpecificToken(_previous: Lexeme | null): Lexeme | null {
        return null;
    }

    /**
     * Try to read an identifier token
     */
    public tryRead(previous: Lexeme | null): Lexeme | null {
        if (this.isEndOfInput()) {
            return null;
        }

        const dialectToken = this.tryReadDialectSpecificToken(previous);
        if (dialectToken) {
            return dialectToken;
        }

        // Check for keyword identifiers
        const keyword = keywordParser.parse(this.input, this.position);
        if (keyword !== null) {
            this.position = keyword.newPosition;
            return this.createLexeme(TokenType.Function, keyword.keyword);
        }

        // Regular identifier
        const result = StringUtils.tryReadRegularIdentifier(this.input, this.position);
        if (!result) {
            return null;
        }
        this.position = result.newPosition;

        if (FunctionTokenReader.hasOpeningParen(this.input, this.position)) {
            return this.createLexeme(TokenType.Function, result.identifier);
        }
        return null;
    }

    public static hasOpeningParen(input: string, position: number): boolean {
        const next = StringUtils.readWhiteSpaceAndComment(input, position).position;
        return input[next] === '(';
    }
}

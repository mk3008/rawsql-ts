import { BaseTokenReader } from './BaseTokenReader';
import { Lexeme, TokenType } from '../models/Lexeme';

/**
 * Reads SQL symbol tokens (., ,, (, ))
 */
export class SpecialSymbolTokenReader extends BaseTokenReader {
    private static readonly SPECIAL_SYMBOL_TOKENS: Record<string, TokenType> = {
        '.': TokenType.Dot,
        ',': TokenType.Comma,
        '(': TokenType.OpenParen,
        ')': TokenType.CloseParen,
        '[': TokenType.OpenBracket,
        ']': TokenType.CloseBracket,
    };

    /**
     * Try to read a symbol token
     */
    public tryRead(previous: Lexeme | null): Lexeme | null {
        if (this.isEndOfInput()) {
            return null;
        }

        const char = this.input[this.position];

        // A decimal fraction can start with a dot, e.g. .25.
        if (char === '.') {
            const next = this.input.charCodeAt(this.position + 1);
            if (next >= 48 && next <= 57) return null;
        }

        // symbol tokens
        if (char in SpecialSymbolTokenReader.SPECIAL_SYMBOL_TOKENS) {
            this.position++;
            return this.createLexeme(
                SpecialSymbolTokenReader.SPECIAL_SYMBOL_TOKENS[char],
                char
            );
        }
        return null;
    }
}

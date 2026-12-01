const delimiterCodes = new Uint8Array(128);
for (const delimiter of ".,()[]{}; \t\n\r+-*/%~@#^&:!<>=|?") {
    delimiterCodes[delimiter.charCodeAt(0)] = 1;
}

/**
 * Fast character classification utilities for SQL tokenization
 */
export class CharLookupTable {
    public static isWhitespace(char: string): boolean {
        if (char.length !== 1) return false;
        const code = char.charCodeAt(0);
        // Check for space(32), tab(9), line feed(10), carriage return(13)
        return code === 32 || code === 9 || code === 10 || code === 13;
    }

    public static isDigit(char: string): boolean {
        if (char.length !== 1) return false;
        const code = char.charCodeAt(0);
        // Check if within '0'(48) to '9'(57) range
        return code >= 48 && code <= 57;
    }

    public static isHexChar(char: string): boolean {
        if (char.length !== 1) return false;
        const code = char.charCodeAt(0);
        // Check if '0'(48) to '9'(57) or 'a'(97) to 'f'(102) or 'A'(65) to 'F'(70)
        return (code >= 48 && code <= 57) ||
            (code >= 97 && code <= 102) ||
            (code >= 65 && code <= 70);
    }

    public static isOperatorSymbol(char: string): boolean {
        if (char.length !== 1) return false;
        const code = char.charCodeAt(0);

        // Check for specific operator character codes
        // '+'=43, '-'=45, '*'=42, '/'=47, '%'=37, '~'=126, '@'=64, '#'=35, '^'=94, 
        // '&'=38, ':'=58, '!'=33, '<'=60, '>'=62, '='=61, '|'=124, '?'=63
        return code === 43 || code === 45 || code === 42 || code === 47 ||
            code === 37 || code === 126 || code === 64 || code === 35 ||
            code === 94 || code === 38 || code === 58 || code === 33 ||
            code === 60 || code === 62 || code === 61 || code === 124 || code === 63;
    }

    public static isDelimiter(char: string): boolean {
        if (char.length !== 1) return false;
        const code = char.charCodeAt(0);

        return this.isDelimiterCode(code);
    }

    /**
     * Check if a character code represents a SQL delimiter or operator token boundary.
     * @param code - Character code to classify.
     * @returns True when the character code should terminate identifiers.
     */
    public static isDelimiterCode(code: number): boolean {
        return delimiterCodes[code] === 1;
    }

    public static isNamedParameterPrefix(char: string): boolean {
        if (char.length !== 1) return false;
        const code = char.charCodeAt(0);

        // Check for parameter prefix characters: '@'=64, ':'=58, '$'=36
        return code === 64 || code === 58 || code === 36;
    }
}

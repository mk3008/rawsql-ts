import { Lexeme, TokenType } from '../models/Lexeme';
import { KeywordTrie } from '../models/KeywordTrie';
import { KeywordMatchResult } from '../parsers/KeywordParser';
import { StringUtils } from '../utils/stringUtils';
import { BaseTokenReader } from './BaseTokenReader';
import { commandKeywordTrie, joinTrie } from './CommandTokenReader';
import { FunctionTokenReader, functionKeywordTrie } from './FunctionTokenReader';
import { literalKeywordTrie } from './LiteralTokenReader';
import { operatorKeywordTrie, operatorOrTypeTrie } from './OperatorTokenReader';
import { TypeTokenReader, typeKeywordTrie } from './TypeTokenReader';

// A null entry needs a specialized reader (overlapping rules, lookahead or context).
function indexKeywords(): Map<string, TokenType | null> {
    const keywords = new Map<string, TokenType | null>();
    const sources: [KeywordTrie, TokenType | null][] = [
        [literalKeywordTrie, TokenType.Literal],
        [joinTrie, TokenType.Command],
        [commandKeywordTrie, TokenType.Command],
        [operatorOrTypeTrie, TokenType.Operator | TokenType.Type | TokenType.Identifier],
        [operatorKeywordTrie, TokenType.Operator],
        [typeKeywordTrie, TokenType.Type],
        [functionKeywordTrie, null],
    ];

    for (const [trie, type] of sources) {
        for (const [word, match] of trie.firstWords()) {
            keywords.set(word, keywords.has(word) || match !== KeywordMatchResult.Final ? null : type);
        }
    }
    return keywords;
}

const keywords = indexKeywords();

/** Recognizes unambiguous words before the specialized readers scan the same identifier. */
export class SimpleWordTokenReader extends BaseTokenReader {
    public tryRead(previous: Lexeme | null): Lexeme | null {
        const first = this.input.charCodeAt(this.position) | 32;
        if (first < 97 || first > 122) return null;

        const word = StringUtils.readRegularIdentifier(this.input, this.position);
        let type = keywords.get(word.identifier.toLowerCase());
        if (type === null) return null;
        if (type === undefined) {
            // ARRAY[] can split into a function and brackets in some contexts.
            if (word.identifier.endsWith('[]')) return null;
            type = TypeTokenReader.contextualType(previous) ??
                (FunctionTokenReader.hasOpeningParen(this.input, word.newPosition) ? TokenType.Function : TokenType.Identifier);
        }
        this.position = word.newPosition;
        return this.createLexeme(type, word.identifier);
    }
}

import { expect, test } from 'vitest';
import { TokenType } from '../../src/models/Lexeme';
import { SqlTokenizer } from '../../src/parsers/SqlTokenizer';

test('preserves casing, contextual types, and multi-word commands in the same statement', () => {
    const sql = 'SELECT Mixed AS Alias, Fn(Arg)::MyType, .25 FROM t GROUP BY Mixed';
    const tokens = new SqlTokenizer(sql).readLexemes();
    expect(tokens.map(({ type, value }) => [type, value])).toEqual([
        [TokenType.Command, 'select'], [TokenType.Identifier, 'Mixed'], [TokenType.Command, 'as'],
        [TokenType.Identifier | TokenType.Type, 'Alias'], [TokenType.Comma, ','],
        [TokenType.Function, 'fn'], [TokenType.OpenParen, '('], [TokenType.Identifier, 'Arg'],
        [TokenType.CloseParen, ')'], [TokenType.Operator, '::'], [TokenType.Type, 'MyType'],
        [TokenType.Comma, ','], [TokenType.Literal, '0.25'], [TokenType.Command, 'from'],
        [TokenType.Identifier, 't'], [TokenType.Command, 'group by'], [TokenType.Identifier, 'Mixed'],
    ]);
});

test('keeps absolute positions when reading statements out of order and relocates a late comment', () => {
    const sql = 'SELECT x;\r\nSELECT y, /* note */\n z;';
    const tokenizer = new SqlTokenizer(sql);
    const second = tokenizer.readNextStatement(sql.lastIndexOf('SELECT'))!;
    expect(second.lexemes[3]).toMatchObject({
        value: 'z',
        positionedComments: [{ position: 'before', comments: ['note'] }],
        position: { startPosition: 33, endPosition: 34, startLine: 3, startColumn: 2, endLine: 3, endColumn: 3 },
    });
    expect(tokenizer.readNextStatement(0)!.lexemes[0].position).toEqual({
        startPosition: 0, endPosition: 6, startLine: 1, startColumn: 1, endLine: 1, endColumn: 7,
    });
});

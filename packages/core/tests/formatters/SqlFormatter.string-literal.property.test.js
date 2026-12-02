import fc from 'fast-check';
import initSqlJs from 'sql.js';
import { expect, test } from 'vitest';
import { SelectQueryParser, SqlFormatter } from '../../src';

test('formatting a SQL string literal preserves its value and is idempotent', async () => {
    const text = fc.string({ unit: fc.constantFrom("'", 'a', '0', ' ', '\t', '\n', '日'), maxLength: 32 });
    const formatter = new SqlFormatter();
    const format = sql => formatter.format(SelectQueryParser.parse(sql)).formattedSql;
    const sqlite = await initSqlJs();
    const db = new sqlite.Database();
    try {
        fc.assert(fc.property(text, value => {
            const sql = `SELECT '${value.replace(/'/g, "''")}' AS v`;
            const formatted = format(sql);
            expect(db.exec(formatted)[0].values).toEqual([[value]]);
            expect(format(formatted)).toBe(formatted);
        }), {
            numRuns: 200,
            examples: [[''], ["'"], ["'a"], ["a'"], ["a'' b"]],
        });
    } finally {
        db.close();
    }
});

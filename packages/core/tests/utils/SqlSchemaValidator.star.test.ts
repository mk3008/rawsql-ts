import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { SelectQueryParser, SqlSchemaValidator } from '../../src';

const join = ' from t join u on t.id = u.id';

describe('star references in joined queries', () => {
    test.each([
        ['*', 't.id in (select 1 union all select 2)'],
        ['count(*)', 'exists (select 1 union all select 2)'],
        ['*', 'exists (select 1 union all select 2)'],
        ['count(*)', 't.id in (select 1 union all select 2)']
    ])('keeps the wildcard diagnostic for %s with %s', (projection, condition) => {
        const sql = `select ${projection}${join} where ${condition}`;
        const message = 'Column reference(s) without table name found in query: *';
        for (const input of [sql, SelectQueryParser.parse(sql)]) {
            expect(SqlSchemaValidator.analyze(input, () => ['id'])).toEqual({
                valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*'], message }]
            });
            expect(() => SqlSchemaValidator.validate(input, () => ['id'])).toThrow(message);
        }
    });

    test.each([[], ['t'], ['u'], ['t', 'u']].map(owners => ({ owners })))(
        'compares named-star diagnostics to SQLite for owners $owners', ({ owners }) => {
            const db = new DatabaseSync(':memory:');
            const resolve = (name: string) => owners.includes(name) ? ['id', '*'] : ['id'];
            try {
                for (const table of ['t', 'u']) {
                    db.exec(`create table ${table}(id int${owners.includes(table) ? ', "*" text' : ''})`);
                }
                for (const prefix of ['', 't.', 'u.']) {
                    const named = prefix + '"*"';
                    const candidates = prefix ? Number(owners.includes(prefix[0])) : owners.length;
                    for (const wildcard of ['*', 'count(*)', 't.*']) {
                        for (const fields of [[wildcard, named], [named, wildcard]]) {
                            const sql = 'select ' + fields.join(', ') + join;
                            const result = SqlSchemaValidator.analyze(sql, resolve);
                            expect(result.valid, sql).toBe(candidates === 1);
                            const codes = result.diagnostics.map(d => d.code);
                            if (wildcard !== 't.*') expect(codes).toContain('COLUMN_REFERENCE_UNRESOLVED');
                            if (candidates === 1) {
                                expect(() => db.prepare(sql), sql).not.toThrow();
                            } else {
                                expect(() => db.prepare(sql), sql).toThrow(candidates ? /ambiguous/ : /no such column/);
                                expect(codes).toContain(candidates ? 'COLUMN_REFERENCE_AMBIGUOUS' : 'COLUMN_NOT_DEFINED');
                            }
                        }
                    }
                }
            } finally {
                db.close();
            }
        }
    );

    test('keeps qualified and unqualified lookups independent across aliases', () => {
        const resolve = (table: string) => table === 'u' ? ['id', '*'] : ['id'];
        const sql = 'select *, "*", a."*" from t a join u b on a.id=b.id';
        expect(SqlSchemaValidator.analyze(sql, resolve)).toMatchObject({
            valid: false,
            diagnostics: [
                { code: 'COLUMN_REFERENCE_UNRESOLVED' },
                { code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*' }
            ]
        });
        expect(() => SqlSchemaValidator.validate('select "*" ' + join, () => ['id'])).toThrow('No source defines the column "*".');
        expect(() => SqlSchemaValidator.validate('select "*" ' + join, resolve)).not.toThrow();
    });
});

test.each([
    'select *, t."*" from (select 1 as "*") t join u on 1=1',
    'select *' + join + ' union all select 1, 2',
    'with a as (select * from t) select "*"' + join,
    'select *' + join + ' where exists (select 1 from v)',
])('keeps an unresolved limitation for uncertain scope in %s', sql => {
    expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toMatchObject({
        valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*'] }]
    });
});

test('does not promote unrelated unresolved names or unknown tables to missing star columns', () => {
    expect(SqlSchemaValidator.analyze('select *, missing' + join, () => ['id'])).toMatchObject({
        valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*', 'missing'] }]
    });
    expect(SqlSchemaValidator.analyze('select *, "*"' + join, table => table === 't' ? ['id'] : [])).toMatchObject({
        valid: false, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }, { code: 'TABLE_NOT_DEFINED', tableName: 'u' }]
    });
});

describe('star output aliases', () => {
    test('does not treat a sort key as a missing physical column', () => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('create table t(id int); create table u(id int); insert into t values(2),(1); insert into u values(2),(1)');
            for (const alias of ['"*"', 'x']) {
                const sql = `select *, t.id as ${alias}${join} order by ${alias}`;
                const statement = db.prepare(sql);
                const outputName = alias === 'x' ? 'x' : '*';
                expect(statement.columns().map(column => column.name)).toEqual(['id', 'id', outputName]);
                expect(statement.all()).toEqual([{ id: 1, [outputName]: 1 }, { id: 2, [outputName]: 2 }]);
                for (const input of [sql, SelectQueryParser.parse(sql)]) {
                    expect(SqlSchemaValidator.analyze(input, () => ['id'])).toMatchObject({
                        valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }]
                    });
                }
            }
        } finally {
            db.close();
        }
    });

    test.each(['order by "*"', 'group by "*"', 'where "*" > 0', 'group by t.id having "*" > 0'])(
        'keeps a possible alias separate from input columns in %s', clause => {
            const sql = `select t.id as "*" from t ${clause}`;
            expect(() => SqlSchemaValidator.validate(sql, () => ['id'])).not.toThrow();
        }
    );

    test('still diagnoses SELECT references independently of the order key', () => {
        const sql = 'select *, t.id as "*", "*"' + join + ' order by "*"';
        for (const [columns, code] of [
            [['id'], 'COLUMN_NOT_DEFINED'],
            [['id', '*'], 'COLUMN_REFERENCE_AMBIGUOUS']
        ] as const) {
            expect(SqlSchemaValidator.analyze(sql, () => [...columns])).toMatchObject({
                valid: false, diagnostics: expect.arrayContaining([expect.objectContaining({ code })])
            });
        }
        expect(SqlSchemaValidator.analyze('select *, t."*"' + join + ' order by "*"', () => ['id']))
            .toMatchObject({ valid: false, diagnostics: expect.arrayContaining([
                expect.objectContaining({ code: 'COLUMN_NOT_DEFINED', tableName: 't' })
            ]) });
        expect(SqlSchemaValidator.analyze('select *, t.id as x' + join + ' order by "*"', () => ['id']).valid).toBe(false);
    });
});

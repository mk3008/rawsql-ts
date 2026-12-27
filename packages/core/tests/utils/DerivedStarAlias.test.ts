import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { SelectQueryParser, SqlSchemaValidator } from '../../src';

describe('sort aliases across derived query scopes', () => {
    test.each(['"*"', '"answer"'])('isolates an outer %s from physical columns', alias => {
        for (const present of [false, true]) {
            const db = new DatabaseSync(':memory:');
            try {
                db.exec(`create table t(id integer${present ? ', "*" text' : ''})`);
                const schema = [{ name: 't', columns: present ? ['id', '*'] : ['id'] }];
                for (const order of ['', ` order by ${alias}`]) {
                    for (const inner of [
                        'select t.id, t."*" from t',
                        'select t.id from t where exists (select 1 where t."*" is null)',
                        'select a.id from t a where exists (select 1 where a."*" is null)',
                        'select t.id from t where (select t."*") is null',
                        'select t.id, "*" from t',
                        'select a.id, a.[*] from t as a',
                        'select b.id from (select t.id, t."*" from t) as b',
                        'select t.id, t."*" from t union all select t.id, 1 from t',
                    ]) {
                        const sql = `select x.id as ${alias} from (${inner}) x${order}`;
                        if (present) expect(() => db.prepare(sql), sql).not.toThrow();
                        else expect(() => db.prepare(sql), sql).toThrow(/no such column/);
                        for (const input of [sql, SelectQueryParser.parse(sql)]) {
                            const result = SqlSchemaValidator.analyze(input, schema);
                            if (present) {
                                expect(result, sql).toEqual({ valid: true, diagnostics: [] });
                                expect(() => SqlSchemaValidator.validate(input, schema)).not.toThrow();
                            } else {
                                expect(result, sql).toMatchObject({
                                    valid: false,
                                    diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*' }]
                                });
                                expect(() => SqlSchemaValidator.validate(input, schema)).toThrow("Table 't' contains undefined columns: *.");
                            }
                        }
                    }
                }
            } finally {
                db.close();
            }
        }
    });

    test.each([
        'select t.id,t.id as "*" from t order by "*"',
        'select t.id from t where exists (select 1 from (select 1 as "*") t where t."*" is null)',
    ])('respects inner aliases and shadowing in %s', inner => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('create table t(id integer)');
            for (const outer of ['x.id', 'x.id as "*"']) {
                const sql = `select ${outer} from (${inner}) x`;
                expect(() => db.prepare(sql)).not.toThrow();
                for (const input of [sql, SelectQueryParser.parse(sql)]) {
                    expect(SqlSchemaValidator.analyze(input, () => ['id'])).toEqual({ valid: true, diagnostics: [] });
                    expect(() => SqlSchemaValidator.validate(input, () => ['id'])).not.toThrow();
                }
            }
        } finally {
            db.close();
        }
    });

    test('does not attribute an unqualified name across multiple inner sources', () => {
        const sql = 'select x.id as "*" from (select t.id, "*" from t join u on t.id=u.id) x order by "*"';
        const schema = [{ name: 't', columns: ['id'] }, { name: 'u', columns: ['id', '*'] }];
        expect(SqlSchemaValidator.analyze(sql, schema)).toMatchObject({
            valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }]
        });
    });

    test('keeps an unresolved wildcard separate from a missing column on an aliased joined source', () => {
        const sql = 'select *, x.id as "*" from u join (select a.id, a."*" from t a) x on u.id=x.id order by "*"';
        expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toMatchObject({
            valid: false, diagnostics: [
                { code: 'COLUMN_REFERENCE_UNRESOLVED' },
                { code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*' }
            ]
        });
    });
});

describe('physical star owners in nested queries', () => {
    test.each(['t', 'z'])('binds an inner reference to u as %s independently of the outer sort', alias => {
        for (const present of [true, false]) {
            const db = new DatabaseSync(':memory:');
            try {
                db.exec(`create table t(id integer); create table u(id integer${present ? ', "*" integer' : ''})`);
                const schema = [{ name: 't', columns: ['id'] }, { name: 'u', columns: present ? ['id', '*'] : ['id'] }];
                for (const order of ['', ' order by "*"']) {
                    const inner = `select t.id from t where exists(select 1 from u as ${alias} where ${alias}."*" is null)`;
                    const sql = `select x.id as "*" from (${inner}) x${order}`;
                    if (present) expect(() => db.prepare(sql).all()).not.toThrow();
                    else expect(() => db.prepare(sql).all()).toThrow(/no such column/);
                    for (const input of [sql, SelectQueryParser.parse(sql)]) {
                        const result = SqlSchemaValidator.analyze(input, schema);
                        if (present) {
                            expect(result).toEqual({ valid: true, diagnostics: [] });
                            expect(() => SqlSchemaValidator.validate(input, schema)).not.toThrow();
                        } else {
                            expect(result).toMatchObject({
                                valid: false,
                                diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 'u', columnName: '*' }]
                            });
                            expect(() => SqlSchemaValidator.validate(input, schema)).toThrow("Table 'u' contains undefined columns: *.");
                        }
                    }
                }
            } finally {
                db.close();
            }
        }
    });

    test.each(['', ' order by "*"'])('reports a possible outer fallback only for a shadowed qualifier with sort %s', order => {
        const sql = `select x.id as "*" from (select t.id from t where exists(select 1 from u as t where t."*" is null)) x${order}`;
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('create table t(id integer, "*" integer); create table u(id integer)');
            expect(() => db.prepare(sql).all()).not.toThrow();
            const schema = [{ name: 't', columns: ['id', '*'] }, { name: 'u', columns: ['id'] }];
            for (const input of [sql, SelectQueryParser.parse(sql)]) {
                expect(SqlSchemaValidator.analyze(input, schema)).toMatchObject({
                    valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*'] }]
                });
                expect(SqlSchemaValidator.analyze(input, () => ['id', '*'])).toEqual({ valid: true, diagnostics: [] });
            }
            const distinct = sql.replace('u as t where t.', 'u as z where z.');
            expect(SqlSchemaValidator.analyze(distinct, schema)).toMatchObject({
                valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 'u', columnName: '*' }]
            });
        } finally {
            db.close();
        }
    });

    test('keeps distinct physical owners when the same qualifier occurs at both levels', () => {
        const sql = 'select t."*" from t where exists(select 1 from u as t where t."*" is null)';
        expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toMatchObject({
            valid: false,
            diagnostics: [
                { code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*' },
                { code: 'COLUMN_NOT_DEFINED', tableName: 'u', columnName: '*' }
            ]
        });
    });
});

describe('visible named stars in correlated scopes', () => {
    test.each([
        'select id from t where exists (select [*] from t)',
        'select id from t where exists (select [*] from t as inner_t)',
        'select (select "*") from t',
        'select (select (select [*] from t)) from t',
    ])('checks the missing column even with a parent scope in %s', sql => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('create table t(id integer)');
            expect(() => db.prepare(sql)).toThrow(/no such column/);
            for (const input of [sql, SelectQueryParser.parse(sql)]) {
                expect(SqlSchemaValidator.analyze(input, () => ['id'])).toMatchObject({
                    valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*' }]
                });
                expect(() => SqlSchemaValidator.validate(input, () => ['id'])).toThrow("Table 't' contains undefined columns: *.");
                expect(SqlSchemaValidator.analyze(input, () => ['id', '*'])).toEqual({ valid: true, diagnostics: [] });
            }
        } finally {
            db.close();
        }
    });

    test.each([
        ['select (select [*] from t) from u', 't'],
        ['select (select [*] from t) from u', 'u'],
        ['select (select (select [*] from t)) from u', 'u'],
    ])('accepts %s when %s supplies the column', (sql, owner) => {
        const db = new DatabaseSync(':memory:');
        try {
            const resolver = (table: string) => table === owner ? ['id', '*'] : ['id'];
            db.exec(`create table t(id integer); create table u(id integer); alter table ${owner} add column "*" integer`);
            expect(() => db.prepare(sql)).not.toThrow();
            expect(SqlSchemaValidator.analyze(sql, resolver)).toEqual({ valid: true, diagnostics: [] });
        } finally {
            db.close();
        }
    });

    test.each([
        'select (select a."*" from t as a("*")) from u',
        'select (select "*" from t as a("*")) from u',
        'select (select a."*") from t as a("*")',
        'select a."*" from t as a("*")',
        'select (select [*] from t) from u as a("*")',
    ])('uses the source column alias rather than a physical star in %s', sql => {
        for (const input of [sql, SelectQueryParser.parse(sql)]) {
            expect(SqlSchemaValidator.analyze(input, () => ['id'])).toEqual({ valid: true, diagnostics: [] });
            expect(() => SqlSchemaValidator.validate(input, () => ['id'])).not.toThrow();
        }
    });

    test.each([
        'select (select a."*" from t as a("*")) from u',
        'select (select "*" from u) from t as a("*")',
    ])('detects a source alias colliding with an unrenamed column in %s', sql => {
        expect(SqlSchemaValidator.analyze(sql, name => name === 't' ? ['id', '*'] : ['id'])).toMatchObject({
            valid: false, diagnostics: [{ code: 'COLUMN_REFERENCE_AMBIGUOUS', columnNames: ['*'] }]
        });
    });

    test('counts an aliased star once when classifying unqualified join references', () => {
        const sql = 'select "*" from t as a("*") join u on 1=1';
        expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toEqual({ valid: true, diagnostics: [] });
        expect(SqlSchemaValidator.analyze(sql, name => name === 't' ? ['id'] : ['id', '*'])).toMatchObject({
            valid: false, diagnostics: [{ code: 'COLUMN_REFERENCE_AMBIGUOUS', columnNames: ['*'] }]
        });
    });

    test('keeps the unaliased suffix and independent references to the same table', () => {
        const sql = 'select t."*", (select a."*" from t as a("*")) from t';
        expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toMatchObject({
            valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*' }]
        });
        const partial = 'select (select a."*" from t as a(first_col)) from u';
        expect(SqlSchemaValidator.analyze(partial, () => ['id', '*'])).toEqual({ valid: true, diagnostics: [] });
        expect(SqlSchemaValidator.analyze(partial, () => ['id']).valid).toBe(false);
    });

    test('keeps a limitation when an outer derived source might supply a missing local name', () => {
        const sql = 'select (select [*] from t) from (select 1 as "*") u';
        expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toMatchObject({
            valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*'] }]
        });
    });
});

describe('named stars resolved against derived output columns', () => {
    test.each([
        ['select id from t', false, false],
        ['select id from t', true, true],
        ['select id as "*" from t', false, true],
        ['select * from t', false, false],
        ['select * from t', true, true],
        ['select id from (select id from t) nested', false, false],
    ] as const)('checks %s with an outer star present: %s', (inner, present, valid) => {
        const sql = `select id from t where exists (select "*" from (${inner}) d)`;
        const db = new DatabaseSync(':memory:');
        try {
            db.exec(`create table t(id integer${present ? ', "*" integer' : ''})`);
            if (valid) expect(() => db.prepare(sql)).not.toThrow();
            else expect(() => db.prepare(sql)).toThrow(/no such column/);
            const schema = [{ name: 't', columns: present ? ['id', '*'] : ['id'] }];
            for (const input of [sql, SelectQueryParser.parse(sql)]) {
                const result = SqlSchemaValidator.analyze(input, schema);
                if (valid) expect(result).toEqual({ valid: true, diagnostics: [] });
                else expect(result).toMatchObject({ valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', columnName: '*' }] });
                if (valid) expect(() => SqlSchemaValidator.validate(input, schema)).not.toThrow();
                else expect(() => SqlSchemaValidator.validate(input, schema)).toThrow();
            }
        } finally {
            db.close();
        }
    });

    test('retains a limitation when a derived output name is unknown', () => {
        const sql = 'select id from t where exists (select "*" from (select 1) d)';
        expect(SqlSchemaValidator.analyze(sql, () => ['id'])).toMatchObject({
            valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*'] }]
        });
    });

    test('does not infer absence from a partial alias list in a wildcard input', () => {
        const sql = 'select (select "*" from (select * from t a(x)) d) from u';
        expect(SqlSchemaValidator.analyze(sql, table => table === 't' ? ['id', '*'] : ['id'])).toMatchObject({
            valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', columnNames: ['*'] }]
        });
    });

    test('does not allow an outer name to satisfy a qualified derived reference', () => {
        const sql = 'select id from t where exists (select d."*" from (select id from t) d)';
        expect(SqlSchemaValidator.analyze(sql, () => ['id', '*'])).toMatchObject({
            valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', columnName: '*' }]
        });
    });

    test.each([['*', '1', true], ['1', '*', false]] as const)('uses source declaration order for %s, %s', (first, second, valid) => {
        const sql = 'select (select a."*" from t as a("*")) from u';
        for (const input of [sql, SelectQueryParser.parse(sql)]) {
            const result = SqlSchemaValidator.analyze(input, table => table === 't' ? [first, second] : ['id']);
            if (valid) expect(result).toEqual({ valid: true, diagnostics: [] });
            else expect(result).toMatchObject({ valid: false, diagnostics: [{ code: 'COLUMN_REFERENCE_AMBIGUOUS' }] });
        }
    });
});

describe('positional derived aliases after joined wildcards', () => {
    const schema = [{ name: 't', columns: ['*', 'id'] }, { name: 'u', columns: ['id'] }];

    test.each([
        'select * from t join u using(id)',
        'select * from t natural join u',
        'select * from (select * from t join u using(id)) nested',
        'select nested.* from (select * from t join u using(id)) nested',
    ])('leaves the merged key position unresolved for %s', inner => {
        const sql = `select d."*" from (${inner}) d(k)`;
        for (const input of [sql, SelectQueryParser.parse(sql)]) {
            expect(SqlSchemaValidator.analyze(input, schema)).toMatchObject({
                valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }]
            });
        }
    });

    test.each([
        'select t.* from t join u using(id)',
        'select t."*", t.id from t join u using(id)',
        'select * from t join u on t.id = u.id',
        'select t.* from t where exists (select * from t join u using(id))',
        'select t."*", t.id from (select * from t join u using(id)) t',
        'select t.* from t join (select * from t join u using(id)) b on true',
    ])('still detects a renamed first column for %s', inner => {
        const sql = `select d."*" from (${inner}) d(k)`;
        for (const input of [sql, SelectQueryParser.parse(sql)]) {
            const result = SqlSchemaValidator.analyze(input, schema);
            expect(result.valid).toBe(false);
            expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'COLUMN_NOT_DEFINED', columnName: '*' }));
        }
    });
});

describe('positional aliases require existing source columns', () => {
    const schema = [{ name: 't', columns: ['id'] }, { name: 'u', columns: ['id'] }];

    test.each([
        'select a."*" from t a(id, "*")',
        'select a."*" from t a("*", id)',
        'select "*" from t a(id, "*") join u on true',
        'select (select a."*" from t a(id, "*")) from u',
        'select a."*" from (select id from t) a(id, "*")',
        'select a."*" from (select * from t) a("*", id)',
        'select a."*" from (select 1) a(id, "*")',
        'select a."*" from (select * from t join u on true) a(id, x, "*")',
    ])('rejects excess aliases in %s', sql => {
        for (const input of [sql, SelectQueryParser.parse(sql)]) {
            const result = SqlSchemaValidator.analyze(input, schema);
            expect(result.valid).toBe(false);
            expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'COLUMN_NOT_DEFINED' }));
            expect(() => SqlSchemaValidator.validate(input, schema)).toThrow(/column aliases/);
        }
    });

    test.each([
        'select a."*" from (select id as "*" from t) a',
        'select a."*" from (select id, id as "*" from t) a(id)',
        'select a."*" from (select id, id from t) a(id, "*")',
        'select a."*" from (select 1) a("*")',
        'select a."*" from (select * from t) a("*")',
    ])('keeps zero, partial and complete alias lists in %s', sql => {
        expect(SqlSchemaValidator.analyze(sql, schema)).toEqual({ valid: true, diagnostics: [] });
    });

    test('preserves proven duplicate aliases when USING key order varies', () => {
        const sql = 'select d."*" from (select * from t join u using(id)) d("*", "*")';
        const result = SqlSchemaValidator.analyze(sql, table => table === 't' ? ['*', 'id'] : ['id']);
        expect(result.valid).toBe(false);
        expect(result.diagnostics).toContainEqual(expect.objectContaining({ code: 'COLUMN_REFERENCE_AMBIGUOUS' }));
    });

    test.each([
        'select d."*" from (select * from t a(id)) d(id, "*")',
        'select (select d."*" from (select * from t join u using(id)) d(id, "*")) from u',
    ])('keeps a limitation when expansion cannot prove positions in %s', sql => {
        expect(SqlSchemaValidator.analyze(sql, () => ['id', 'x'])).toMatchObject({
            valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }]
        });
    });
});

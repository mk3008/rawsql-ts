import { DatabaseSync } from 'node:sqlite';
import { cloneColumnReference } from '../../src/transformers/PredicateExpressionUtils';
import { describe, expect, test } from 'vitest';
import {
    ColumnReference, ColumnReferenceCollector, SchemaCollector, SelectableColumnCollector,
    DeleteQueryParser, DeleteResultSelectConverter, InsertQueryParser, InsertResultSelectConverter,
    UpdateQueryParser, UpdateResultSelectConverter, SqlSchemaValidator,
    SelectOutputCollector, SelectQueryParser, SelectValueCollector, SqlFormatter,
    WildcardColumnInferenceCollector
} from '../../src';

const formatter = new SqlFormatter();
const parse = (sql: string) => SelectQueryParser.parse(sql);
const resolve = () => ['*', 'b'];

describe('quoted star column references', () => {
    test('keeps legacy wildcard construction and allows resolved literal names', () => {
        expect(new ColumnReference('t', '*').isWildcard).toBe(true);
        const named = ColumnReference.fromName('t', '*');
        expect(named.column.name).toBe('*');
        expect(named.isWildcard).toBe(false);
        expect(formatter.format(named).formattedSql).toBe('"t"."*"');
    });

    test.each(['quote', 'backtick', 'bracket', 'none'] as const)('preserves star semantics with %s escaping', identifierEscape => {
        const sql = new SqlFormatter({ identifierEscape, identifierEscapeTarget: 'minimal' })
            .format(parse('select t."*", t.*, count(*), count("*") from t')).formattedSql;
        const references = new ColumnReferenceCollector().collect(parse(sql));
        expect(references.map(reference => reference.isWildcard)).toEqual([false, true, true, false]);
    });

    test.each(['"*"', 't."*"', '"t"."*"', 't.`*`', '[t].[*]', '[*]', 'main.t."*"'])(
        'round trips %s as a single named column', expression => {
            const query = parse(`select ${expression} from t`);
            const roundTrip = parse(formatter.format(query).formattedSql);
            for (const model of [query, roundTrip]) {
                expect(new ColumnReferenceCollector().collect(model)).toMatchObject([
                    { isWildcard: false, column: { name: '*' } }
                ]);
                expect(new SelectValueCollector(resolve).collect(model).map(item => item.name)).toEqual(['*']);
            }
        }
    );

    test('matches SQLite column names and rows before and after formatting', () => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec(`create table t ("*" integer, b text);
                     insert into t values (42, 'x'), (null, 'y');`);
            for (const projection of [
                '"*"', 't."*"', '"t"."*"', 't.`*`', '[t].[*]', 'b as "*"',
                '*', 't.*', 'count(*) as n', 'count("*") as n',
                'json_array("*", b) as j', `json_object('value', t."*") as j`
            ]) {
                const sql = `select ${projection} from t`;
                const formatted = formatter.format(parse(sql)).formattedSql;
                expect(db.prepare(formatted).all(), projection).toEqual(db.prepare(sql).all());
            }
        } finally {
            db.close();
        }
    });

    test('expands only bare stars and preserves duplicate names, order and source metadata', () => {
        const query = parse('select a.*, a."*", a.b as "*" from t as a');
        const outputs = new SelectOutputCollector(resolve).collect(query);
        expect(outputs.map(item => [item.outputIndex, item.name, item.sourceAlias, item.sourceName, item.sourceColumnName])).toEqual([
            [0, '*', 'a', 't', '*'], [1, 'b', 'a', 't', 'b'],
            [2, '*', 'a', 't', '*'], [3, '*', 'a', 't', 'b']
        ]);
        const values = new SelectValueCollector(resolve, null, true).collect(query);
        for (const items of [outputs, values]) {
            expect(items.map(item => formatter.format(item.value).formattedSql))
                .toEqual(['"a"."*"', '"a"."b"', '"a"."*"', '"a"."b"']);
        }
        expect(new SelectValueCollector(resolve).collect(parse('select *, "*" from t')).map(item => item.name))
            .toEqual(['*', 'b', '*']);
    });

    test('collects named stars without a resolver and infers them across CTE boundaries', () => {
        const query = parse('select t."*" from t');
        expect(new SchemaCollector().collect(query)).toMatchObject([{ name: 't', columns: ['*'] }]);
        expect(new SelectableColumnCollector().collect(query).map(item => item.name)).toEqual(['*']);
        expect(new SchemaCollector().analyze(parse('select t.* from t')).unresolvedColumns).toContain('t.*');
        const infer = (sql: string) => new WildcardColumnInferenceCollector().collect(parse(sql));
        expect(infer('with c as (select t."*" from t) select c.* from c')).toEqual([]);
        expect(infer('with c as (select t.* from t) select c."*" from c')).toMatchObject([
            { requiredColumns: [{ outputName: '*', sourceColumnName: '*' }] }
        ]);
    });
});

test('distinguishes resolved star identifiers from wildcards in joins', () => {
    const resolver = (table: string) => table === 't' ? ['*', 'id'] : ['id'];
    const check = (projection: string) => SqlSchemaValidator.analyze(
        parse(`select ${projection} from t join u on t.id = u.id`), resolver
    ).diagnostics;
    expect(check('"*"')).toEqual([]);
    expect(check('*')).toMatchObject([{ code: 'COLUMN_REFERENCE_UNRESOLVED' }]);
});

test.each(['"*"', '*'])('preserves RETURNING %s when converting DML into projections', projection => {
    const columns = resolve().map(name => ({ name, typeName: 'int' }));
    const options = {
        tableDefinitions: { t: { name: 't', columns } },
        fixtureTables: [{ tableName: 't', columns, rows: [[2, 3]] }]
    };
    const queries = [
        InsertResultSelectConverter.toSelectQuery(InsertQueryParser.parse(
            `insert into t("*", b) values (2, 1) returning ${projection}`), options),
        UpdateResultSelectConverter.toSelectQuery(UpdateQueryParser.parse(
            `update t set b = 1 returning ${projection}`), options),
        DeleteResultSelectConverter.toSelectQuery(DeleteQueryParser.parse(
            `delete from t returning ${projection}`), options)
    ];
    for (const query of queries) {
        const outputs = new SelectOutputCollector().collect(parse(formatter.format(query).formattedSql));
        expect(outputs.map(output => output.name)).toEqual(projection === '*' ? resolve() : ['*']);
        expect(outputs[0].value).toMatchObject({ isWildcard: false });
    }
});

test('keeps distinct aggregate arguments when cloning predicate references', () => {
    const query = parse('select array_agg(*), array_agg("*") from t');
    const references = new ColumnReferenceCollector().collect(query);
    expect(references.map(reference => cloneColumnReference(reference).isWildcard)).toEqual([true, false]);
    expect(formatter.format(query).formattedSql).toBe('select array_agg(*), array_agg("*") from "t"');
    expect(() => parse('select array_agg(*, id) from t')).toThrow('Expected closing parenthesis after wildcard');
});

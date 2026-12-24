import { describe, expect, test } from 'vitest';
import { SelectQueryParser } from '../../src/parsers/SelectQueryParser';
import { SqlFormatter } from '../../src/transformers/Formatter';
import { SelectOutputCollector } from '../../src/transformers/SelectOutputCollector';
import { TableColumnResolver } from '../../src/transformers/TableColumnResolver';

const formatter = new SqlFormatter();

describe('SelectOutputCollector', () => {
    test('keeps duplicate output names with distinct output indexes', () => {
        const sql = `
            SELECT
                c.id,
                o.id
            FROM customers AS c
            JOIN orders AS o ON o.customer_id = c.id
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'id', outputIndex: 0, sourceAlias: 'c', sourceName: 'customers', sourceColumnName: 'id', sql: '"c"."id"' },
            { name: 'id', outputIndex: 1, sourceAlias: 'o', sourceName: 'orders', sourceColumnName: 'id', sql: '"o"."id"' }
        ]);
    });

    test('resolves qualified explicit source metadata from source aliases', () => {
        const sql = `
            SELECT
                c.id AS customer_id,
                o.id
            FROM customers AS c
            JOIN orders AS o ON o.customer_id = c.id
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'customer_id', outputIndex: 0, sourceAlias: 'c', sourceName: 'customers', sourceColumnName: 'id', sql: '"c"."id"' },
            { name: 'id', outputIndex: 1, sourceAlias: 'o', sourceName: 'orders', sourceColumnName: 'id', sql: '"o"."id"' }
        ]);
    });

    test('leaves unqualified explicit source metadata null', () => {
        const sql = `
            SELECT
                id,
                amount
            FROM orders
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'id', outputIndex: 0, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"id"' },
            { name: 'amount', outputIndex: 1, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"amount"' }
        ]);
    });

    test('leaves non-alias qualified metadata null when source alias exists', () => {
        const sql = `
            SELECT
                customers.id
            FROM customers AS c
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'id', outputIndex: 0, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"customers"."id"' }
        ]);
    });

    test('resolves qualified explicit CTE source metadata', () => {
        const sql = `
            WITH scored AS (
                SELECT
                    customer_id,
                    amount
                FROM orders
            )
            SELECT
                s.customer_id
            FROM scored AS s
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'customer_id', outputIndex: 0, sourceAlias: 's', sourceName: 'scored', sourceColumnName: 'customer_id', sql: '"s"."customer_id"' }
        ]);
    });

    test('resolves qualified explicit derived-table source metadata', () => {
        const sql = `
            SELECT
                d.a
            FROM (
                SELECT
                    a
                FROM t
            ) AS d
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'a', outputIndex: 0, sourceAlias: 'd', sourceName: null, sourceColumnName: 'a', sql: '"d"."a"' }
        ]);
    });

    test('leaves ambiguous qualified source metadata null', () => {
        const sql = `
            SELECT
                users.id
            FROM public.users
            JOIN archive.users ON archive.users.id = public.users.id
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'id', outputIndex: 0, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"users"."id"' }
        ]);
    });

    test('preserves wildcard plus explicit output order with resolver expansion', () => {
        const resolver: TableColumnResolver = tableName => {
            if (tableName === 'scored') {
                return ['customer_id', 'amount'];
            }
            return [];
        };
        const sql = `
            SELECT
                s.*,
                s.amount * 2 AS score
            FROM scored AS s
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector(resolver).collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'customer_id', outputIndex: 0, sourceAlias: 's', sourceName: 'scored', sourceColumnName: 'customer_id', sql: '"s"."customer_id"' },
            { name: 'amount', outputIndex: 1, sourceAlias: 's', sourceName: 'scored', sourceColumnName: 'amount', sql: '"s"."amount"' },
            { name: 'score', outputIndex: 2, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"s"."amount" * 2' }
        ]);
    });

    test('expands CTE wildcard outputs from syntax with stable output indexes', () => {
        const sql = `
            WITH scored AS (
                SELECT
                    customer_id,
                    amount,
                    amount * 2 AS doubled
                FROM orders
            )
            SELECT
                s.*,
                s.amount + 1 AS adjusted_amount
            FROM scored AS s
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'customer_id', outputIndex: 0, sourceAlias: 's', sourceName: 'scored', sourceColumnName: 'customer_id', sql: '"s"."customer_id"' },
            { name: 'amount', outputIndex: 1, sourceAlias: 's', sourceName: 'scored', sourceColumnName: 'amount', sql: '"s"."amount"' },
            { name: 'doubled', outputIndex: 2, sourceAlias: 's', sourceName: 'scored', sourceColumnName: 'doubled', sql: '"s"."doubled"' },
            { name: 'adjusted_amount', outputIndex: 3, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"s"."amount" + 1' }
        ]);
    });

    test('expands derived table wildcard outputs with source metadata', () => {
        const sql = `
            SELECT
                d.*,
                d.a + d.b AS total
            FROM (
                SELECT
                    a,
                    b
                FROM t
            ) AS d
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'a', outputIndex: 0, sourceAlias: 'd', sourceName: null, sourceColumnName: 'a', sql: '"d"."a"' },
            { name: 'b', outputIndex: 1, sourceAlias: 'd', sourceName: null, sourceColumnName: 'b', sql: '"d"."b"' },
            { name: 'total', outputIndex: 2, sourceAlias: null, sourceName: null, sourceColumnName: null, sql: '"d"."a" + "d"."b"' }
        ]);
    });

    test('keeps duplicate wildcard output names with source metadata', () => {
        const sql = `
            SELECT
                d.*
            FROM (
                SELECT
                    c.id,
                    o.id
                FROM customers AS c
                JOIN orders AS o ON o.customer_id = c.id
            ) AS d
        `;
        const query = SelectQueryParser.parse(sql);

        const outputs = new SelectOutputCollector().collect(query);

        expect(outputs.map(item => ({
            name: item.name,
            outputIndex: item.outputIndex,
            sourceAlias: item.sourceAlias,
            sourceName: item.sourceName,
            sourceColumnName: item.sourceColumnName,
            sql: formatter.format(item.value).formattedSql
        }))).toEqual([
            { name: 'id', outputIndex: 0, sourceAlias: 'd', sourceName: null, sourceColumnName: 'id', sql: '"d"."id"' },
            { name: 'id', outputIndex: 1, sourceAlias: 'd', sourceName: null, sourceColumnName: 'id', sql: '"d"."id"' }
        ]);
    });
});

describe('complete named projection collection', () => {
    const resolver = (table: string) => table === 't' ? ['id', '*'] : [];
    const complete = new SelectOutputCollector(resolver, null, { requireComplete: true });

    test.each([
        'select x.* from (select 1, t."*" from t) x',
        'with x as (select t."*", count(*) from t) select x.* from x',
        'select * from t join u on t.id=u.id',
        'select * from u join t on t.id=u.id',
        'with x as (delete from t returning 1, id) select * from x',
        'with x as (delete from t returning *, id) select * from x'
    ])('rejects partial output only when requested for %s', sql => {
        const query = SelectQueryParser.parse(sql);
        expect(new SelectOutputCollector(resolver).collect(query).length).toBeGreaterThan(0);
        expect(complete.collect(query)).toEqual([]);
    });

    test.each([
        'with x as (select 1 as id, t."*" from t) select x.* from x',
        'select x.* from (select t.* from t) x',
        'with x as (delete from t returning id, "*") select * from x',
        'select t.* from t join u on t.id=u.id'
    ])('retains complete projections for %s', sql => {
        expect(complete.collect(SelectQueryParser.parse(sql)).map(item => item.name)).toEqual(['id', '*']);
    });
});

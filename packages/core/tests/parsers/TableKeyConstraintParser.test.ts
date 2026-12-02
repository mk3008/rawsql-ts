import { describe, expect, it } from 'vitest';
import { AlterTableAddConstraint, AlterTableStatement, CreateTableQuery, IdentifierString, TableConstraintDefinition, SqlFormatter, SqlParser } from '../../src';

const mysql = new SqlFormatter({ preset: 'mysql', identifierEscape: 'none' });
const postgres = new SqlFormatter({ preset: 'postgres', identifierEscape: 'none' });

function parseKey(sql: string) {
    const statement = SqlParser.parse(sql);
    if (statement instanceof CreateTableQuery) {
        return { statement, key: statement.tableConstraints[0] };
    }
    if (statement instanceof AlterTableStatement && statement.actions[0] instanceof AlterTableAddConstraint) {
        return { statement, key: statement.actions[0].constraint };
    }
    throw new Error('Expected a table key constraint');
}

for (const statementKind of ['create', 'alter']) {
    const statementSql = (body: string) => statementKind === 'create'
        ? `create table orders(customer_id int, region int, ${body})`
        : `alter table orders add ${body}`;

    for (const keyword of ['unique key', 'foreign key']) {
        const reference = keyword === 'foreign key' ? ' references customers(id, region) on delete cascade' : '';
        const columnList = '(customer_id, region)' + reference;

        describe(`${statementKind.toUpperCase()} ${keyword.toUpperCase()}`, () => {
            it.each([
                [undefined, undefined],
                ['constraint_sym', undefined],
                [undefined, 'index_name'],
                ['constraint_sym', 'index_name'],
                ['same_name', 'same_name'],
            ])('preserves constraint symbol %s and inline index %s', (symbol, index) => {
                const mysqlKey = (symbol ? `constraint ${symbol} ` : '') + keyword + (index ? ` ${index}` : '') + columnList;
                const sql = statementSql(mysqlKey);
                const { statement, key } = parseKey(sql);
                expect(key.constraintSymbol?.name).toBe(symbol);
                expect(key.indexName?.name).toBe(index);
                expect(key.constraintName?.name).toBe(symbol ?? index);
                expect(key.columns?.map(column => column.name)).toEqual(['customer_id', 'region']);

                const formatted = mysql.format(statement).formattedSql;
                expect(formatted).toBe(sql);
                expect(parseKey(formatted).key).toEqual(key);

                const effective = symbol ?? index;
                const postgresKey = (effective ? `constraint ${effective} ` : '')
                    + (keyword === 'unique key' ? 'unique' : keyword) + columnList;
                expect(postgres.format(statement).formattedSql).toBe(statementSql(postgresKey));
            });
        });
    }
}

it('keeps quoted identifier case and subsequent ALTER actions', () => {
    const sql = 'ALTER TABLE t ADD CONSTRAINT `check` UNIQUE KEY `Mixed Case` (id), DROP COLUMN obsolete';
    const { statement, key } = parseKey(sql);
    const mysqlQuoted = new SqlFormatter({ preset: 'mysql' });
    expect(key.constraintSymbol?.name).toBe('check');
    expect(key.indexName?.name).toBe('Mixed Case');
    const formatted = mysqlQuoted.format(statement).formattedSql;
    expect(formatted).toContain('constraint `check` unique key `Mixed Case`');
    expect(formatted).toContain('drop column `obsolete`');
    expect(parseKey(formatted).key).toEqual(key);
});

// API output shape review: constraintName remains writable while constraintSymbol and indexName preserve both SQL positions for AST consumers.
it.each(['unique key', 'foreign key'])('keeps the writable effective name in sync for an index-only %s', keyword => {
    const reference = keyword === 'foreign key' ? ' references parent(id)' : '';
    const { key, statement } = parseKey(`create table t(id int, ${keyword} before_name(id)${reference})`);
    const renamed = new IdentifierString('renamed');
    key.constraintName = renamed;
    expect(key.indexName).toBe(renamed);
    expect(mysql.format(statement).formattedSql).toBe(`create table t(id int, ${keyword} renamed(id)${reference})`);
    key.indexName = undefined;
    expect(key.constraintName).toBeUndefined();
    key.constraintName = renamed;
    expect(key.constraintSymbol).toBeUndefined();
    expect(key.indexName).toBe(renamed);
    key.indexName = new IdentifierString('other_name');
    expect(key.constraintName?.name).toBe('other_name');
});

it('retains MySQL inline styling for a programmatic constraintName without a declared SQL position', () => {
    const key = new TableConstraintDefinition({
        kind: 'unique', columns: [new IdentifierString('id')], constraintName: new IdentifierString('old_name')
    });
    expect(mysql.format(key).formattedSql).toBe('unique key old_name(id)');
    expect(postgres.format(key).formattedSql).toBe('constraint old_name unique(id)');
});

it.each(['(a b)', '(a,', '(a'])('rejects an incomplete named index column list %s', columns => {
    expect(() => SqlParser.parse(`alter table t add unique key idx ${columns}`)).toThrow();
});

it('uses names assigned to a previously unnamed AST and preserves their independent roles', () => {
    const { key, statement } = parseKey('alter table t add unique (id)');
    key.indexName = new IdentifierString('idx');
    expect(key.constraintName?.name).toBe('idx');
    key.constraintSymbol = new IdentifierString('sym');
    expect(key.constraintName?.name).toBe('sym');
    key.constraintName = new IdentifierString('renamed');
    expect(key.constraintSymbol?.name).toBe('renamed');
    expect(key.indexName?.name).toBe('idx');
    expect(mysql.format(statement).formattedSql).toBe('alter table t add constraint renamed unique key idx(id)');
});

import { describe, expect, it } from 'vitest';
import { inspectQueryContract, validateSql } from '../index';

const join = ' from t join u on t.id = u.id';
const ddl = [{ sql: 'create table t (id int); create table u (id int);' }];
const warning = { code: 'WILDCARD_OUTPUT_UNRESOLVED', severity: 'warning' };

describe('validateSql with mixed star references', () => {
  it.each([
    'select *' + join + ' where t.id in (select 1 union all select 2)',
    'select count(*)' + join + ' where exists (select 1 union all select 2)',
  ])('returns the existing limitation for %s', sql => {
    expect(validateSql({ sql, ddl })).toMatchObject({
      valid: true,
      diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', category: 'limitation', severity: 'warning' }],
    });
  });

  it.each(['*, "*"', '"*", *', 'count(*), "*"', '"*", count(*)'])('checks ownership separately for %s', projection => {
    const sql = 'select ' + projection + join;
    const tables = (t: boolean, u: boolean) => [{
      sql: `create table t (id int${t ? ', "*" text' : ''}); create table u (id int${u ? ', "*" text' : ''});`,
    }];
    expect(validateSql({ sql, ddl: tables(true, true) })).toMatchObject({
      valid: false,
      diagnostics: expect.arrayContaining([expect.objectContaining({
        code: 'COLUMN_REFERENCE_AMBIGUOUS', columnNames: ['*'], severity: 'error',
      })]),
    });
    expect(validateSql({ sql, ddl: tables(false, true) })).toMatchObject({
      valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }],
    });
    expect(validateSql({ sql, ddl })).toMatchObject({
      valid: false,
      diagnostics: expect.arrayContaining([expect.objectContaining({ code: 'COLUMN_NOT_DEFINED', columnName: '*' })]),
    });
  });

  it('checks qualified identifiers even when wildcard diagnostics share the name', () => {
    expect(validateSql({ sql: 'select *, t."*"' + join, ddl })).toMatchObject({
      valid: false,
      diagnostics: expect.arrayContaining([expect.objectContaining({
        code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*', severity: 'error',
      })]),
    });
  });
});

describe('inspectQueryContract with mixed star projections', () => {
  const sql = 'select t.*, t."*" from t';
  const definition = [{ sql: 'create table t (id int, "*" text, b int);' }];

  it('stops before a wildcard whose output width is unknown', () => {
    expect(inspectQueryContract({ sql })).toMatchObject({ diagnostics: [warning], outputColumns: [] });
    expect(inspectQueryContract({ sql: 'select t."*", t.*, t."*" from t' })).toMatchObject({
      diagnostics: [warning], outputColumns: [{ name: '*', outputIndex: 0 }],
    });
    expect(inspectQueryContract({ sql: 'select t.*, u.*, t."*"' + join, ddl: definition })).toMatchObject({
      diagnostics: [warning], outputColumns: [{ name: 'id' }, { name: '*' }, { name: 'b' }],
    });
    expect(inspectQueryContract({ sql: 'select *, t."*"' + join, ddl: definition })).toMatchObject({
      diagnostics: [warning], outputColumns: [],
    });
  });

  it('uses the exact expanded width when DDL or a CTE proves it', () => {
    const result = inspectQueryContract({ sql, ddl: definition });
    expect(result.diagnostics).toEqual([]);
    expect(result.outputColumns.map(column => [column.name, column.outputIndex]))
      .toEqual([['id', 0], ['*', 1], ['b', 2], ['*', 3]]);
    expect(result.outputColumns[3]).toMatchObject({ source: { tableName: 't', columnName: '*' }, type: 'text' });
    expect(inspectQueryContract({ sql: 'with t as (select 1 as "*") ' + sql })).toMatchObject({
      diagnostics: [], outputColumns: [{ name: '*', outputIndex: 0 }, { name: '*', outputIndex: 1 }],
    });
  });
});

describe('star aliases and output positions', () => {
  const schema = [{ sql: 'create table t (id int, "*" text);' }];

  it('allows an output alias in ORDER BY while still rejecting invalid SELECT references', () => {
    for (const alias of ['"*"', 'x']) {
      const sql = `select *, t.id as ${alias}${join} order by ${alias}`;
      expect(validateSql({ sql, ddl })).toMatchObject({
        valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED' }],
      });
    }
    const sql = 'select *, t.id as "*", "*"' + join + ' order by "*"';
    expect(validateSql({ sql, ddl })).toMatchObject({ valid: false, diagnostics: expect.arrayContaining([
      expect.objectContaining({ code: 'COLUMN_NOT_DEFINED', columnName: '*' }),
    ]) });
    const both = [...schema, { sql: 'create table u (id int, "*" text);' }];
    expect(validateSql({ sql, ddl: both })).toMatchObject({ valid: false, diagnostics: expect.arrayContaining([
      expect.objectContaining({ code: 'COLUMN_REFERENCE_AMBIGUOUS', columnNames: ['*'] }),
    ]) });
  });

  it.each(['json_array(t."*")', 'count(*)', '1'])('preserves a slot for %s with and without a name', expression => {
    for (const alias of ['', ' as v']) {
      const sql = `select ${expression}${alias}, t."*", t.* from t`;
      const first = alias ? { outputIndex: 0, name: 'v' } : { outputIndex: 0 };
      const partial = inspectQueryContract({ sql });
      expect(partial.diagnostics).toMatchObject([warning]);
      expect(partial.outputColumns).toMatchObject([first, { outputIndex: 1, name: '*' }]);
      if (!alias) expect(partial.outputColumns[0]).not.toHaveProperty('name');
      expect(inspectQueryContract({ sql, ddl: schema })).toMatchObject({
        diagnostics: [], outputColumns: [first, { name: '*', outputIndex: 1 },
          { name: 'id', outputIndex: 2 }, { name: '*', outputIndex: 3 }],
      });
      const reversed = `select t.*, ${expression}${alias}, t."*" from t`;
      expect(inspectQueryContract({ sql: reversed })).toMatchObject({ diagnostics: [warning], outputColumns: [] });
      expect(inspectQueryContract({ sql: reversed, ddl: schema }).outputColumns.map(c => [c.outputIndex, c.name]))
        .toEqual([[0, 'id'], [1, '*'], [2, alias ? 'v' : undefined], [3, '*']]);
    }
  });

  it.each(['derived', 'cte'])('rejects partial %s expansion but accepts a complete named projection', kind => {
    for (const ddl of [undefined, schema]) {
      for (const expression of ['1', 'count(*)', 'json_array(t."*")']) {
        for (const alias of ['', ' as v']) {
          for (const reversed of [true, false]) {
            const fields = [expression + alias, 't."*"'];
            if (reversed) fields.reverse();
            const inner = 'select ' + fields.join(', ') + ' from t';
            const sql = kind === 'cte'
              ? `with x as (${inner}) select x.*, x."*" from x`
              : `select x.*, x."*" from (${inner}) x`;
            const result = inspectQueryContract({ sql, ddl });
            if (alias) {
              expect(result.diagnostics).toEqual([]);
              expect(result.outputColumns.map(c => [c.outputIndex, c.name])).toEqual([
                [0, reversed ? '*' : 'v'], [1, reversed ? 'v' : '*'], [2, '*'],
              ]);
            } else {
              expect(result).toMatchObject({ diagnostics: [warning], outputColumns: [] });
            }
          }
        }
      }
    }
  });
});

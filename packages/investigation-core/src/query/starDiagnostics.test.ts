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

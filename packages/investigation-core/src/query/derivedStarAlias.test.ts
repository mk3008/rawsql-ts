import { expect, test } from 'vitest';
import { validateSql } from '../index';

test.each(['"*"', '"answer"'])('keeps derived table errors independent of an outer %s alias', alias => {
  for (const sort of ['', ` order by ${alias}`]) {
    const sql = `select x.id as ${alias} from (select t.id, t."*" from t) x${sort}`;
    expect(validateSql({ sql, ddl: [{ sql: 'create table t(id integer)' }] })).toMatchObject({
      valid: false,
      diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*', severity: 'error' }],
    });
    expect(validateSql({ sql, ddl: [{ sql: 'create table t(id integer, "*" text)' }] })).toMatchObject({
      valid: true, diagnostics: [],
    });
  }
});

test('resolves a correlated physical name independently of an outer alias', () => {
  const sql = 'select x.id as "*" from (select t.id from t where exists (select 1 where t."*" is null)) x order by "*"';
  expect(validateSql({ sql, ddl: [{ sql: 'create table t(id integer)' }] })).toMatchObject({
    valid: false,
    diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*', severity: 'error' }],
  });
  expect(validateSql({ sql, ddl: [{ sql: 'create table t(id integer, "*" text)' }] })).toMatchObject({
    valid: true, diagnostics: [],
  });
});

test.each([
  'select x.id as "*" from (select t.id,t.id as "*" from t order by "*") x',
  'select x.id as "*" from (select t.id from t where exists (select 1 from (select 1 as "*") t where t."*" is null)) x order by "*"',
])('keeps a legal inner name in %s', sql => {
  expect(validateSql({ sql, ddl: [{ sql: 'create table t(id integer)' }] })).toMatchObject({
    valid: true, diagnostics: [],
  });
});

test.each(['', ' order by "*"'])('uses the inner physical table for a shadowing alias with sort %s', order => {
  const sql = `select x.id as "*" from (select t.id from t where exists(select 1 from u as t where t."*" is null)) x${order}`;
  const present = [{ sql: 'create table t(id integer); create table u(id integer, "*" integer);' }];
  const missing = [{ sql: 'create table t(id integer); create table u(id integer);' }];
  expect(validateSql({ sql, ddl: present })).toMatchObject({ valid: true, diagnostics: [] });
  expect(validateSql({ sql, ddl: missing })).toMatchObject({
    valid: false,
    diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 'u', columnName: '*', severity: 'error' }],
  });
});

test.each(['', ' order by "*"'])('warns when only the shadowed outer table has the column with sort %s', order => {
  const sql = `select x.id as "*" from (select t.id from t where exists(select 1 from u as t where t."*" is null)) x${order}`;
  const ddl = [{ sql: 'create table t(id integer, "*" integer); create table u(id integer);' }];
  expect(validateSql({ sql, ddl })).toMatchObject({
    valid: true,
    diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', category: 'limitation', severity: 'warning', columnNames: ['*'] }],
  });
});

test('distinguishes a missing correlated column from a declared source alias', () => {
  const ddl = [{ sql: 'create table t(id integer); create table u(id integer);' }];
  expect(validateSql({ sql: 'select id from t where exists (select [*] from t)', ddl })).toMatchObject({
    valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', tableName: 't', columnName: '*', severity: 'error' }],
  });
  expect(validateSql({ sql: 'select (select a."*" from t as a("*")) from u', ddl }))
    .toMatchObject({ valid: true, diagnostics: [] });
});

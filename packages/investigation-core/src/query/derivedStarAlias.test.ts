import { expect, test } from 'vitest';
import { parseSchemaFactsFromDdl, validateSql } from '../index';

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

test('checks a derived source before searching the outer scope for a named star', () => {
  const sql = 'select id from t where exists (select "*" from (select id from t) d)';
  const ddl = [{ sql: 'create table t(id integer)' }];
  expect(validateSql({ sql, ddl })).toMatchObject({
    valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', columnName: '*', severity: 'error' }],
  });
  expect(validateSql({ sql: sql.replace('select id from t)', 'select id as "*" from t)'), ddl }))
    .toMatchObject({ valid: true, diagnostics: [] });
  expect(validateSql({ sql, ddl: [{ sql: 'create table t(id integer, "*" integer)' }] }))
    .toMatchObject({ valid: true, diagnostics: [] });
});

test.each([
  ['create table t("*" int, "1" int)', true],
  ['create table t("1" int, "*" int)', false],
  ['create table t("*" int); alter table t add column "1" int', true],
] as const)('preserves declared column positions for %s', (definition, valid) => {
  const sql = 'select (select a."*" from t as a("*")) from u';
  const ddl = [{ sql: `${definition}; create table u(id int);` }];
  const schemaFacts = JSON.parse(JSON.stringify(parseSchemaFactsFromDdl(ddl)));
  for (const result of [validateSql({ sql, ddl }), validateSql({ sql, schemaFacts })]) {
    if (valid) expect(result).toMatchObject({ valid: true, diagnostics: [] });
    else expect(result).toMatchObject({ valid: false, diagnostics: [{ code: 'COLUMN_REFERENCE_AMBIGUOUS' }] });
  }
});

test.each([
  'select (select a."*" from t as a("*")) from u',
  'select (select a."*" from (select * from t) as a("*")) from u',
  'select "*" from t as a("*") join u on true',
])('does not infer positions from unordered schema facts for %s', sql => {
  expect(validateSql({ sql, schemaFacts: {
    kind: 'schema-facts', version: 1, tables: {
      t: { name: 't', columns: { '*': { name: '*' }, '1': { name: '1' } } },
      u: { name: 'u', columns: { id: { name: 'id' } } },
    },
  } })).toMatchObject({ valid: true, diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', severity: 'warning' }] });
});

test('warns when a derived alias could rename either the USING key or the named star', () => {
  const ddl = [{ sql: 'create table t("*" integer, id integer); create table u(id integer);' }];
  const sql = 'select d."*" from (select * from t join u using(id)) d(k)';
  expect(validateSql({ sql, ddl })).toMatchObject({
    valid: true,
    diagnostics: [{ code: 'COLUMN_REFERENCE_UNRESOLVED', category: 'limitation', severity: 'warning' }],
  });
});

test('validates source alias counts separately from column order', () => {
  const sql = 'select a."*" from t as a(id, "*")';
  for (const input of [
    { ddl: [{ sql: 'create table t(id int)' }] },
    { schemaFacts: { kind: 'schema-facts' as const, version: 1 as const, tables: { t: { name: 't', columns: { id: { name: 'id' } } } } } },
  ]) {
    expect(validateSql({ sql, ...input })).toMatchObject({
      valid: false, diagnostics: [{ code: 'COLUMN_NOT_DEFINED', severity: 'error', columnName: '*' }],
    });
  }
  expect(validateSql({ sql, ddl: [{ sql: 'create table t(id int, x int)' }] }))
    .toMatchObject({ valid: true, diagnostics: [] });
});

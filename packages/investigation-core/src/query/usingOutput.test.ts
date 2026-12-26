import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { inspectQueryContract } from '../index';

const ddl = [{ sql: 'create table t(id integer, "*" text); create table u(id integer);' }];
const simple = [{ sql: 'create table t(id integer); create table u(id integer); create table v(id integer);' }];
const composite = [{ sql: `
  create table a(label text, id integer, k text, "*" integer);
  create table b(k text, other text, id integer, "*" integer);
  create table c(id integer, extra text);` }];

test.each([
  ['select *, t."*" from t join u using(id)', ddl],
  ['select *, t.id from t join u using(id)', ddl],
  ['select *, t."*" from t join u on t.id = u.id', ddl],
  ['select t.*, u.*, t.id, u.id from t join u using(id)', ddl],
  ['select *, u.*, t.*, u.id from t left join u using(id)', ddl],
  ['select *, a.id from a join b using(k, id)', composite, true],
  ['select *, a."*" from a join b using("*")', composite, true],
  ['select *, x.id from a x left join b y using(id, k) join c z using(id)', composite, true],
  ['select *, a.id from a join b using(id)', composite, true],
  ['select a.*, b.*, a.id from a join b using(k, id)', composite],
  ['select *, b.id from b join a using(k)', composite],
  ['with q(skip,id,x) as (select 1,t.* from t) select *,u.id from u join q using(id)', ddl],
  ['with q(id,x,last) as (select t.*,1 from t) select *,u.id from q join u using(id)', ddl],
  ['with q(n,id) as (select id,1 as x from t) select *,u.id from u join q using(id)', simple],
  ['with q(n,id) as (select id,1 from t) select *,u.id from u join q using(id)', simple],
  ['select t.*, u.*, v.*, t.id from t join u using(id) natural join v', simple],
  ['select *, u.id from t right join u using(id)', ddl],
  ['select *, u.id from t full join u using(id)', ddl],
  ['select *, x.id from (select * from t join u using(id)) x', ddl],
  ['with x as (select * from t join u using(id)) select *, x.id from x', ddl],
] as const)('matches SQLite result metadata for %s', (sql, definitions, orderVaries?: boolean) => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(definitions[0].sql);
    const expected = db.prepare(sql).columns().map(({ name }, i) => [name, i]);
    const contract = inspectQueryContract({ sql, ddl: definitions });
    expect(contract.diagnostics).toEqual(orderVaries
      ? [expect.objectContaining({ code: 'USING_OUTPUT_ORDER_DIALECT_DEPENDENT', severity: 'warning' })]
      : []);
    expect(contract.outputColumns.map(column => [column.name, column.outputIndex])).toEqual(expected);
  } finally {
    db.close();
  }
});

test.each([
  'select t.id, *, t.id from t join unknown_table using(id)',
  'select t.id, *, t.id from t join u using(missing)',
  'select t.id, *, t.id from t join (select 1, id from u) x using(id)',
])('stops before an unproven width in %s', sql => {
  expect(inspectQueryContract({ sql, ddl })).toMatchObject({
    diagnostics: [{ code: 'WILDCARD_OUTPUT_UNRESOLVED', severity: 'warning' }],
    outputColumns: [{ name: 'id', outputIndex: 0 }],
  });
});

test('warns before an unsupported NATURAL join can shift a trailing index', () => {
  const sql = 'select *,t.id from t join u using(id) natural join v';
  expect(inspectQueryContract({ sql, ddl: simple })).toMatchObject({
    diagnostics: [{ code: 'WILDCARD_OUTPUT_UNRESOLVED', severity: 'warning' }],
    outputColumns: [],
  });
});

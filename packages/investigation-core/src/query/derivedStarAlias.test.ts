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

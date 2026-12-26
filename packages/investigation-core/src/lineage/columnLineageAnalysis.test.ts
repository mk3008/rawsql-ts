import { describe, expect, it } from 'vitest';
import type { ColumnLineageAnalysisV1 } from '../index';
import { analyzeColumnLineage } from './columnLineageAnalysis';

describe('analyzeColumnLineage', () => {
  it('returns the selected column lineage together with its static investigation plan', () => {
    const result = analyzeColumnLineage({
      sql: 'select sum(o.amount) as total_amount from orders o where o.status = :status',
      targetColumn: 'total_amount',
    });
    const typedResult: ColumnLineageAnalysisV1 = result;
    const version: 1 = typedResult.version;

    expect(result).toMatchObject({
      analysisMode: 'original',
      kind: 'column-lineage-analysis',
      target: { columnName: 'total_amount', nodeId: 'main_output' },
      investigationPlan: { kind: 'investigation-plan', target: { columnName: 'total_amount', nodeId: 'main_output' } },
    });
    expect(version).toBe(1);
    expect(result.columnLineage.sourceLeaves).toEqual(expect.arrayContaining([
      expect.objectContaining({ columnName: 'amount', nodeId: 'table_orders' }),
    ]));
    expect(result.rowLineage.influences).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'where', mechanism: 'where' }),
    ]));
  });

  it('traces both sources of a FULL JOIN USING key through a derived wildcard', () => {
    const result = analyzeColumnLineage({
      sql: 'select q.id as result from (select * from t full join u using(id)) q order by 1',
      ddl: [{ sql: 'create table t(id integer); create table u(id integer);' }],
      targetColumn: 'result',
    });

    expect(result.columnLineage.sourceLeaves.map(leaf => [leaf.nodeId, leaf.columnName]))
      .toEqual([['table_t', 'id'], ['table_u', 'id']]);
  });

  it('requires a unique final output-column name instead of accepting an internal target id', () => {
    expect(() => analyzeColumnLineage({
      sql: 'select 1 as repeated, 2 as repeated',
      targetColumn: 'repeated',
    })).toThrow(expect.objectContaining({ code: 'DUPLICATE_OUTPUT_COLUMN' }));
  });

  it('rejects an output-column name that the final select does not expose', () => {
    expect(() => analyzeColumnLineage({
      sql: 'select 1 as total_amount',
      targetColumn: 'missing_column',
    })).toThrow(expect.objectContaining({ code: 'TARGET_COLUMN_NOT_FOUND' }));
  });

  it('does not resolve unqualified inline-query columns against outer sources', () => {
    const result = analyzeColumnLineage({
      sql: 'select o.customer_id from orders o order by (select max(amount) from payments)',
      targetColumn: 'customer_id',
    });

    const orderBy = result.rowLineage.influences.find((influence) => influence.kind === 'order_by');
    expect(orderBy?.references).not.toContainEqual(expect.objectContaining({
      columnName: 'amount',
      nodeId: 'table_orders',
    }));
  });

  it('splits parenthesized top-level AND conditions into individual influences', () => {
    const result = analyzeColumnLineage({
      sql: 'select o.id from orders o where (o.a = :a and o.b = :b) and o.c = :c',
      targetColumn: 'id',
    });

    expect(result.rowLineage.influences.filter((influence) => influence.kind === 'where').map((influence) => influence.expressionSql))
      .toEqual(['o.a = :a', 'o.b = :b', 'o.c = :c']);
  });
});

it('traces a named star inside COUNT and JSON expressions but excludes the count wildcard', () => {
  const sources = (expression: string) => analyzeColumnLineage({
    sql: `select ${expression} as v from t`,
    targetColumn: 'v',
  }).columnLineage.sourceLeaves.map(leaf => leaf.columnName);
  expect(sources('count("*")')).toEqual(['*']);
  expect(sources('count(*)')).toEqual([]);
  expect(sources('json_array(t."*", t.b)')).toEqual(['*', 'b']);
});

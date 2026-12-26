import { expect, test } from 'vitest';
import { SelectOutputCollector, SelectQueryParser, SqlFormatter } from '../../src';

const resolver = (table: string) => table === 't' ? ['id', '*'] : ['id', 'name'];

test('merges only USING keys in an unqualified expansion and preserves source aliases', () => {
    const query = SelectQueryParser.parse('select *, a.id, b.id, b.* from t a join u b using (id)');
    for (const requireComplete of [false, true]) {
        const columns = new SelectOutputCollector(resolver, null, { requireComplete }).collect(query);
        expect(columns.map(c => [c.name, c.outputIndex, c.sourceAlias, c.sourceName])).toEqual([
            ['id', 0, 'a', 't'], ['*', 1, 'a', 't'], ['name', 2, 'b', 'u'],
            ['id', 3, 'a', 't'], ['id', 4, 'b', 'u'], ['id', 5, 'b', 'u'], ['name', 6, 'b', 'u']
        ]);
    }
});

test('does not attribute a merged FULL JOIN key exclusively to the left source', () => {
    const query = SelectQueryParser.parse('select * from t full join u using(id)');
    const columns = new SelectOutputCollector(resolver).collect(query);
    expect(columns[0]).toMatchObject({ name: 'id', sourceAlias: null, sourceName: null, sourceColumnName: null });
    expect(new SqlFormatter().format(columns[0].value).formattedSql).toBe('coalesce("t"."id", "u"."id")');
});

test('retains earlier key expressions through chained FULL JOINs with aliases', () => {
    const query = SelectQueryParser.parse('select * from t a full join u b using(id) full join v c using(id)');
    const columns = new SelectOutputCollector(resolver, null, { requireComplete: true }).collect(query);
    expect(columns.map(column => column.name)).toEqual(['id', '*', 'name', 'name']);
    expect(new SqlFormatter().format(columns[0].value).formattedSql).toBe('coalesce(coalesce("a"."id", "b"."id"), "c"."id")');
});

test('resolves a USING key by the declared CTE column names and preserves its public metadata', () => {
    const query = SelectQueryParser.parse('with q(n,id) as (select id,1 as x from t) select *,r.* from u join q r using(id)');
    const columns = new SelectOutputCollector(resolver, null, { requireComplete: true }).collect(query);
    expect(columns.map(c => [c.name, c.sourceAlias, c.sourceName, c.sourceColumnName])).toEqual([
        ['id', 'u', 'u', 'id'], ['name', 'u', 'u', 'name'], ['n', 'r', 'q', 'n'],
        ['n', 'r', 'q', 'n'], ['id', 'r', 'q', 'id']
    ]);
});

test('does not infer a complete joined row through NATURAL JOIN', () => {
    const query = SelectQueryParser.parse('select *,t.id from t join u using(id) natural join v');
    expect(new SelectOutputCollector(resolver, null, { requireComplete: true }).collect(query)).toEqual([]);
});

test.each([
    ['1, t.*', 'skip,id,x'],
    ['t.*, 1', 'id,x,skip'],
    ['1, t.*, 2', 'skip,id,x,last'],
])('applies CTE aliases at expanded positions for %s', (projection, names) => {
    const query = SelectQueryParser.parse(`with q(${names}) as (select ${projection} from t) select q.* from q`);
    for (const requireComplete of [false, true]) {
        // API output shape review: each output retains its public name, position and CTE reference.
        const columns = new SelectOutputCollector(() => ['id', 'x'], null, { requireComplete }).collect(query);
        expect(columns.map(c => [c.name, c.outputIndex, c.sourceAlias, c.sourceColumnName]))
            .toEqual(names.split(',').map((name, i) => [name, i, 'q', name]));
    }
});

import { expect, test } from 'vitest';
import { SelectOutputCollector, SelectQueryParser } from '../../src';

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
});

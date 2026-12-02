import initSqlJs from 'sql.js';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { SSSQLFilterBuilder, SqlFormatter } from '../../src';

const source = `select p.id, p.name from products p
    where p.active = 1 /* current */ or p.featured = 1 -- keep this comment
    order by p.id;`;
const scalar = { kind: 'scalar', target: 'products.name', parameterName: 'name' };
const exists = {
    kind: 'exists',
    anchorColumns: ['products.id'],
    parameterName: 'name',
    query: 'select 1 from labels l where l.product_id = $c0 and l.label = :name'
};
const matchingLabel = 'exists (select 1 from labels l where l.product_id = p.id and l.label = :name)';
let db;

beforeAll(async () => {
    const sqlite = await initSqlJs();
    db = new sqlite.Database();
    db.run(`create table products (id, name, active, featured);
        insert into products values (1,'A',1,0), (2,'B',0,1), (3,'B',0,0), (4,'B',1,0);
        create table labels (product_id, label);
        insert into labels select id, name from products;`);
});
afterAll(() => db?.close());

test.each([
    { spec: scalar, predicate: 'p.name = :name', expectedIds: [2, 4] },
    { spec: exists, predicate: matchingLabel, expectedIds: [2, 4] },
    { spec: { ...exists, kind: 'not-exists' }, predicate: 'not ' + matchingLabel, expectedIds: [1] }
])(
    'adding a $spec.kind filter applies it to both arms of OR', ({ spec, predicate, expectedIds }) => {
        const builder = new SSSQLFilterBuilder();
        const plan = builder.planScaffoldBranch(source, spec);
        expect(plan.ok).toBe(true);
        expect(plan.requiresFullReformat).toBe(false);
        expect(plan.safety.commentsPreserved).toBe(true);
        const replay = [...plan.edits].sort((a, b) => b.start - a.start)
            .reduce((text, edit) => text.slice(0, edit.start) + edit.after + text.slice(edit.end), source);
        expect(replay).toBe(plan.sql);
        const formatted = new SqlFormatter().format(builder.scaffoldBranch(source, spec)).formattedSql;
        const reference = `select p.id from products p
            where (p.active = 1 or p.featured = 1) and (:name is null or ${predicate}) order by p.id`;
        for (const name of ['B', null]) {
            const ids = sql => db.exec(sql, { ':name': name })[0].values.map(row => row[0]);
            const referenceIds = ids(reference);
            expect(referenceIds).toEqual(name === null ? [1, 2, 4] : expectedIds);
            expect(ids(plan.sql)).toEqual(referenceIds);
            expect(ids(formatted)).toEqual(referenceIds);
        }
    });

test.each(['', ' where p.active = 1'])('inserts a filter before a trailing line comment (%s)', where => {
    const sql = 'select p.id, p.name from products p' + where + ' -- report';
    const plan = new SSSQLFilterBuilder().planScaffold(sql, { 'products.name': 'B' });
    expect(plan.ok).toBe(true);
    expect(plan.safety.commentsPreserved).toBe(true);
    expect(db.exec(plan.sql, { ':products_name': 'B' })[0].values.map(row => row[0])).toEqual(where ? [4] : [2, 3, 4]);
});

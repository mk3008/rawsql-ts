import initSqlJs from 'sql.js';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { SSSQLFilterBuilder, SqlFormatter } from '../../src';

const optional = '(:name is null or p.name = :name)';
const spec = { parameterName: 'name', kind: 'scalar' };
let db;

beforeAll(async () => {
    const sqlite = await initSqlJs();
    db = new sqlite.Database();
    db.run(`
        create table products (id integer, age integer, active integer, name text);
        insert into products values (1, 0, 1, 'A'), (2, 0, 0, 'B'), (3, 1, 1, 'C');
    `);
});

afterAll(() => db?.close());

test.each([
    ['fixed condition before the optional condition', `p.age = 0 and (p.active = 1 and ${optional})`, true],
    ['fixed condition after the optional condition', `p.age = 0 and (${optional} and p.active = 1)`, true],
    ['line comment before AND', `p.age = 0 -- keep the age check
        and ${optional} and p.active = 1`, true],
    ['compact AND after the optional condition', `p.age = 0 and ${optional}AND p.active = 1`, true],
    ['comment inside the deleted range', `p.age = 0 and p.active = 1 and /* name filter */ ${optional}`, false],
])('planRemove keeps both fixed predicates (%s)', (_, condition, commentsPreserved) => {
    const builder = new SSSQLFilterBuilder();
    const sql = `select p.id from products p where ${condition} order by p.id`;
    const expected = new SqlFormatter().format(builder.remove(sql, spec)).formattedSql;
    const plan = builder.planRemove(sql, spec);

    expect(plan.ok).toBe(true);
    expect(plan.requiresFullReformat).toBe(false);
    expect(plan.safety.commentsPreserved).toBe(commentsPreserved);
    expect(plan.safety.changedOnlyTargetBranches).toBe(commentsPreserved);
    expect(plan.edits).toHaveLength(1);
    const [edit] = plan.edits;
    expect(sql.slice(0, edit.start) + edit.after + sql.slice(edit.end)).toBe(plan.sql);
    expect(plan.sql).not.toContain(':name');
    expect(db.exec(expected)[0].values).toEqual([[1]]);
    expect(db.exec(plan.sql)[0].values).toEqual([[1]]);
});

test('planRemove removes the WHERE filter when a LEFT JOIN uses the identical predicate', () => {
    const builder = new SSSQLFilterBuilder();
    const sql = `select p.id, q.id from products p
        left join products q on q.id = p.id and (:name is null or q.name = :name)
        where :name is null or q.name = :name
        order by p.id`;
    const plan = builder.planRemove(sql, spec);

    expect(plan.ok).toBe(true);
    expect(plan.requiresFullReformat).toBe(false);
    expect(plan.safety.changedOnlyTargetBranches).toBe(true);
    expect(plan.edits[0].start).toBe(sql.indexOf('where :name'));
    expect(plan.sql).toContain('left join products q on q.id = p.id and (:name is null or q.name = :name)');
    expect(builder.list(plan.sql)).toEqual([]);
    const expected = new SqlFormatter().format(builder.remove(sql, spec)).formattedSql;
    const rows = [[1, null], [2, 2], [3, null]];
    expect(db.exec(expected, { ':name': 'B' })[0].values).toEqual(rows);
    expect(db.exec(plan.sql, { ':name': 'B' })[0]?.values).toEqual(rows);
});

test('planRemove removes the whole matched expression when its inner guard uses the same parameter', () => {
    const builder = new SSSQLFilterBuilder();
    const sql = `select p.id from products p
        where :name is null or p.active = 1 and ${optional}
        order by p.id`;
    const removeExpression = { parameterName: 'name', kind: 'expression' };
    const plan = builder.planRemove(sql, removeExpression);

    expect(plan.ok).toBe(true);
    expect(plan.sql).not.toContain(':name');
    expect(plan.requiresFullReformat).toBe(false);
    expect(plan.safety.changedOnlyTargetBranches).toBe(true);
    expect(db.exec(plan.sql)[0].values).toEqual([[1], [2], [3]]);
});

test('planRemove selects a specific WHERE branch when a CTE and the outer query reuse the parameter', () => {
    const builder = new SSSQLFilterBuilder();
    const inner = '(:name is null or p.name = :name)';
    const outer = '(:name is null or q.name = :name)';
    const sql = [
        `with visible as (select '🍀' as label, p.* from products p where ${inner})`,
        `select q.id, '${outer}' as example from visible q where q.active = 1 and ${outer}`,
        'order by q.id',
    ].join('\r\n');

    expect(builder.planRemove(sql, spec).ok).toBe(false);
    for (const [target, deletion, offset] of [
        ['p.name', 'where ' + inner, sql.indexOf('where ' + inner)],
        ['q.name', 'and ' + outer, sql.lastIndexOf('and ' + outer)],
    ]) {
        const plan = builder.planRemove(sql, { ...spec, target });
        expect(plan.ok).toBe(true);
        expect(plan.requiresFullReformat).toBe(false);
        expect(plan.safety.changedOnlyTargetBranches).toBe(true);
        expect(plan.edits).toMatchObject([{ start: offset, end: offset + deletion.length, before: deletion }]);
        expect(plan.sql).toBe(sql.slice(0, offset) + sql.slice(offset + deletion.length));
    }
});

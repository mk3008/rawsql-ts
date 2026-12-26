import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { SelectOutputCollector, SelectQueryParser, SelectValueCollector, SqlFormatter } from '../../src';

describe('INSERT selection by output name', () => {
    // API output shape review: conversion keeps an InsertQuery model. Only the caller formats it for SQLite.
    test.each([
        ['*', '9 as "*"', 'src', '*'],
        ['src.*', 't."*"', 'src cross join t', '*'],
        ['s.*', 'v.[*]', 'src s cross join t v', '*'],
        ['src.*', 't.`*`', 'src cross join t', '*'],
        ['*', '9 as answer', 'src', 'answer'],
    ])('selects %s and %s in either order from %s', (wildcard, named, source, name) => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('create table src(x integer); insert into src values (5); create table t("*" integer); insert into t values (9)');
            db.exec('create table dst("*" integer, answer integer)');
            for (const projection of [[wildcard, named], [named, wildcard]]) {
                const sql = `select ${projection.join(', ')} from ${source}`;
                const original = db.prepare(sql);
                expect(original.columns().filter(column => column.name === name)).toHaveLength(1);
                expect(original.get()?.[name]).toBe(9);
                const insert = SelectQueryParser.parse(sql).toInsertQuery({ target: 'dst', columns: [name] });
                db.exec(new SqlFormatter().format(insert).formattedSql);
                expect(db.prepare(`select "${name}" from dst`).all(), sql).toEqual([{ [name]: 9 }]);
                db.exec('delete from dst');
            }
        } finally {
            db.close();
        }
    });

    test.each([
        ['select 1 as n, 2 as N, 9 as answer order by answer', ['answer'], { answer: 9 }],
        ['select 1 as n, 2 as n, 9 as answer order by answer', ['answer'], { answer: 9 }],
        ['select *, 10-x as "*" from src order by 1 limit 1', ['*'], { '*': 5 }],
        ['select *, 10-main.src.x as "*" from main.src order by 1 desc limit 1', ['*'], { '*': 4 }],
        ['select s.*, 10-s.x as "*" from main.src s where s.x > 5 order by 1 limit 1', ['*'], { '*': 4 }],
        ['select *, 10-main.src.x as answer, main.src.x as n from main.src order by 1 desc limit 1', ['n', 'answer'], { n: 6, answer: 4 }],
        ['select 10-src.x as "*", src.* from src where src.x > 5 order by 1 limit 1', ['*'], { '*': 4 }],
        ['select 10-src.x as "*", 1 as n, 2 as n from src order by 1 limit 1', ['*'], { '*': 4 }],
        ['select 10-s.x as answer, s.* from main.src s where s.x > 4 order by 1 desc limit 1', ['answer'], { answer: 5 }],
        ['select 7 as n, 10-s.x as answer, s.* from src s order by 2, 1 limit 1', ['n', 'answer'], { n: 7, answer: 4 }],
        ['select s.*, 10-s.x as answer from src s order by s.x desc limit 1', ['answer'], { answer: 4 }],
        ['select 1 as n, 2 as n, 10-src.x as answer from src order by 3 limit 1', ['answer'], { answer: 4 }],
        ['select x as n, 10-x as answer from src order by 1 limit 1', ['answer', 'n'], { answer: 5, n: 5 }],
        ['select s.*, 10-x as answer from src s order by 1 desc limit 1', ['answer'], { answer: 4 }],
        ['select s.*, 12-s.x as answer, 7 as n from src s order by 1 limit 1 offset 1', ['n', 'answer'], { n: 7, answer: 6 }],
        ['select *, 10-src.x as answer, rowid as n from src order by 1 desc limit 1', ['n', 'answer'], { n: 2, answer: 4 }],
        ['select *, rowid as answer from src order by 1 desc limit 1', ['answer'], { answer: 2 }],
        ['with d(x) as (select 5 as "*") select 9 as "*", d.* from d', ['*'], { '*': 9 }],
        ['with d(x) as (select 5 as answer) select 9 as answer, d.* from d', ['answer'], { answer: 9 }],
        ['with d("*") as (select 5 as x) select a.*, 7 as n from d a', ['n', '*'], { n: 7, '*': 5 }],
        ['select d.*, 7 as n from (select 9 as "*") d', ['n', '*'], { n: 7, '*': 9 }],
        ['select d.*, 7 as n from (select 1 as x, 9 as "*", 3 as answer) d', ['answer', '*'], { answer: 3, '*': 9 }],
    ] as const)('preserves the requested values from %s', (sql, columns, expected) => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec('create table src(x integer); insert into src values (5),(6); create table dst(n integer, "*" integer, answer integer)');
            expect(db.prepare(sql).get()).toMatchObject(expected);
            // API output shape review: the projected INSERT remains a model, formatted only by the caller.
            const insert = SelectQueryParser.parse(sql).toInsertQuery({ target: 'dst', columns: [...columns] });
            db.exec(new SqlFormatter().format(insert).formattedSql);
            expect(db.prepare('select * from dst').all()).toMatchObject([expected]);
        } finally {
            db.close();
        }
    });

    test.each([
        'with d(x) as (select 1 as a, 9 as answer) select d.* from d',
        'with d(x) as (select 1, 9 as answer) select q.* from d q',
        'with d(x) as (delete from src returning x as a, 9 as answer) select d.* from d',
    ])('keeps trailing outputs after a partial CTE alias list in %s', sql => {
        const query = SelectQueryParser.parse(sql);
        for (const collector of [new SelectValueCollector(), new SelectOutputCollector(),
            new SelectOutputCollector(null, null, { requireComplete: true })]) {
            expect(collector.collect(query).map(item => item.name)).toEqual(['x', 'answer']);
        }
        expect(query.toInsertQuery({ target: 'dst', columns: ['answer'] }).insertClause.columns?.map(c => c.name))
            .toEqual(['answer']);
    });

    test.each(['x', 'src.x'])('projects %s only once across an ordered wildcard', reference => {
        const query = SelectQueryParser.parse(`select *, 10-${reference} as answer from src order by 1 limit 1`);
        const insert = query.toInsertQuery({ target: 'dst', columns: ['answer'] });
        expect(new SqlFormatter().format(insert).formattedSql).toBe(
            'insert into "dst"("answer") select "insert_source"."answer" from (select 10 - ' +
            (reference === 'x' ? '"x"' : '"src"."x"') + ' as "answer", * from "src" order by 2 limit 1) as "insert_source"');
    });

    test.each([
        ['answer', 'select "x" as "answer" from "d" order by "answer"'],
        ['2', 'select "insert_source"."answer" from (select "x" as "answer", 0 as "n" from "d" order by 2) as "insert_source"'],
    ])('keeps writable CTEs at INSERT scope with ORDER BY %s', (key, expected) => {
        const query = SelectQueryParser.parse(`with d as (delete from src where false returning x)
            select x as answer, 0 as n from d order by ${key}`);
        const insert = query.toInsertQuery({ target: 'dst', columns: ['answer'] });
        expect(new SqlFormatter().format(insert).formattedSql).toBe(
            'with "d" as (delete from "src" where false returning "x") insert into "dst"("answer") ' +
            expected);
    });

    test.each([
        ['ANSWER', 'answer'],
        ['answer', 'answer'],
        ['*', '*'],
    ])('keeps the explicit alias when the ordered wildcard contains %s', (physical, name) => {
        const db = new DatabaseSync(':memory:');
        try {
            db.exec(`create table src("${physical}" integer); insert into src values (5); create table dst("${name}" integer)`);
            const expression = `9 as "${name}"`;
            for (const projection of [`*, ${expression}`, `${expression}, src.*`]) {
                const sql = `select ${projection} from src order by 1 limit 1`;
                const insert = SelectQueryParser.parse(sql).toInsertQuery({ target: 'dst', columns: [name] });
                db.exec(new SqlFormatter().format(insert).formattedSql);
                expect(db.prepare('select * from dst').all(), sql).toEqual([{ [name]: 9 }]);
                db.exec('delete from dst');
            }
        } finally {
            db.close();
        }
    });

    test.each([
        'select 5 as "ANSWER", 9 as answer order by 1',
        'select d.*, 9 as answer from (select 5 as "ANSWER") d order by 1',
        'with d("ANSWER") as (select 5 as x) select d.*, 9 as answer from d order by 1',
        'select *, 9 as answer from src order by 2 limit 1',
        'select 9 as answer, *, count(*) as n from src order by 1',
        'select src.*, d.* from src cross join (select 9 as answer) d',
        'select d.* from (select *, 9 as answer from src) d',
    ])('rejects an unsafe derived column reference in %s', sql => {
        expect(() => SelectQueryParser.parse(sql).toInsertQuery({ target: 'dst', columns: ['answer'] }))
            .toThrow(/safely/);
    });

    test.each(['*', 'answer'])('rejects a duplicate name exposed by the CTE column list (%s)', name => {
        const sql = `with d("${name}") as (select 5 as x) select d.*, 9 as "${name}" from d`;
        expect(() => SelectQueryParser.parse(sql).toInsertQuery({ target: 'dst', columns: [name] }))
            .toThrow(`Column '${name}' is ambiguous in the select list.`);
    });

    test('filters and reorders the requested outputs, including a literal star', () => {
        const query = SelectQueryParser.parse('select s.*, 3 as n, 9 as "*", 7 as extra from src s');
        const insert = query.toInsertQuery({ target: 'dst', columns: ['*', 'n', 'n'] });
        expect(new SqlFormatter().format(insert).formattedSql)
            .toBe('insert into "dst"("*", "n") select 9 as "*", 3 as "n" from "src" as "s"');
    });

    test.each([
        'select * from src',
        'select src.* from src',
        'select 1 as "*", 2 as "*"',
        'select d.*, 2 as "*" from (select 1 as "*") d'
    ])('rejects a missing or ambiguous explicit mapping in %s', sql => {
        expect(() => SelectQueryParser.parse(sql).toInsertQuery({ target: 'dst', columns: ['*'] })).toThrow();
    });
});

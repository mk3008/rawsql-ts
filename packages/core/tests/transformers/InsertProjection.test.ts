import { DatabaseSync } from 'node:sqlite';
import { describe, expect, test } from 'vitest';
import { SelectQueryParser, SqlFormatter } from '../../src';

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
        ['select *, 10-x as "*" from src order by 1 limit 1', ['*'], { '*': 5 }],
        ['select s.*, 10-x as answer from src s order by 1 desc limit 1', ['answer'], { answer: 4 }],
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

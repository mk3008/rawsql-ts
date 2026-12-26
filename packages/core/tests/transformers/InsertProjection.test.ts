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

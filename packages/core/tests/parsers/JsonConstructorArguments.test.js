import initSqlJs from 'sql.js';
import { expect, test } from 'vitest';
import {
    ColumnReferenceCollector, ParameterCollector, RawString, SelectQueryParser,
    SqlFormatter, SqlParameterBinder
} from '../../src';

test('formatting and rebinding ordinary JSON constructors preserves SQLite results', async () => {
    const sqlite = await initSqlJs();
    const db = new sqlite.Database();
    try {
        db.run(`CREATE TABLE users ("Display Name" TEXT, enabled INTEGER);
            INSERT INTO users VALUES ('Mina', 1), ('Other', 0)`);
        const sql = `SELECT json_object('name', u."Display Name", 'notes', json_array(:memo, upper(:memo)))
            FROM users u WHERE u.enabled = :enabled`;
        const query = SelectQueryParser.parse(sql);
        const bindings = { memo: 'hello', enabled: 1 };
        const named = { ':memo': bindings.memo, ':enabled': bindings.enabled };
        const original = db.exec(sql, named)[0].values;
        expect(JSON.parse(original[0][0])).toEqual({ name: 'Mina', notes: ['hello', 'HELLO'] });

        const formatted = new SqlFormatter().format(query).formattedSql;
        expect(db.exec(formatted, named)[0].values).toEqual(original);
        expect(ParameterCollector.collect(query).map(p => p.name.value)).toEqual(['memo', 'memo', 'enabled']);
        expect(new ColumnReferenceCollector().collect(query).map(c => c.column.name)).toEqual(['Display Name', 'enabled']);
        const bound = new SqlParameterBinder().bind(query, bindings);
        const { formattedSql, params } = new SqlFormatter({ parameterStyle: 'indexed', parameterSymbol: '$' }).format(bound);
        expect(params).toEqual(['hello', 'hello', 1]);
        expect(db.exec(formattedSql, params)[0].values).toEqual(original);
    } finally {
        db.close();
    }
});

test('binding JSON parameters preserves exact SQL numbers and their SQLite storage class', async () => {
    const sqlite = await initSqlJs();
    const db = new sqlite.Database();
    try {
        const sql = `SELECT json_array(9223372036854775807, -9223372036854775808, 1.00,
            coalesce(:missing, 1e2), :n)`;
        const original = db.exec(sql, { ':missing': null, ':n': 2 })[0].values;
        expect(original).toEqual([['[9223372036854775807,-9223372036854775808,1.0,100.0,2]']]);
        const query = new SqlParameterBinder().bind(SelectQueryParser.parse(sql), { missing: null, n: 2 });
        const { formattedSql, params } = new SqlFormatter({ parameterStyle: 'indexed', parameterSymbol: '$' }).format(query);
        expect(params).toEqual([null, 2]);
        expect(db.exec(formattedSql, params)[0].values).toEqual(original);
    } finally {
        db.close();
    }
});

test.each([
    "json_object('key' VALUE :v ABSENT ON NULL WITH UNIQUE KEYS RETURNING jsonb)",
    "json_object('a' : :a, 'b':-1)",
    "json_object('a':-1, 'b':+2)",
    'json_object(WITH UNIQUE KEYS)',
    'json_array(:v NULL ON NULL)',
    'json_array(:v FORMAT JSON RETURNING jsonb)',
    'json_array(RETURNING jsonb)',
    'json_array(SELECT 1)',
    'json_array(VALUES (1), (2))',
    'json_scalar(:v)',
    'json_serialize(:v RETURNING text)'
])('preserves the SQL/JSON argument form %s', call => {
    const query = SelectQueryParser.parse('select ' + call);
    expect(query.selectClause.items[0].value.argument).toBeInstanceOf(RawString);
});

test('ordinary expressions can contain quoted keywords, casts and nested scalar queries', () => {
    const query = SelectQueryParser.parse(`SELECT json_array("returning", p.value, 'ABSENT ON NULL', :v::text,
        (SELECT max(p.id) FROM products p WHERE p.id = :id)) FROM products p`);
    expect(ParameterCollector.collect(query).map(p => p.name.value)).toEqual(['v', 'id']);
});

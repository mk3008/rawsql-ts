import { describe, expect, it } from "vitest";
import { SqlFormatter, SqlParser } from "../../src";

describe("foreign key reference options", () => {
    const references = "REFERENCES auth.parents(id) MATCH FULL ON UPDATE CASCADE ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE";
    const reference = {
        matchType: "full",
        onUpdate: "cascade",
        onDelete: "set null",
        deferrable: "not deferrable",
        initially: "immediate"
    };
    const parentColumn = {
        name: { name: "parent_id" },
        constraints: [{ kind: "references", reference }, { kind: "not-null" }]
    };
    const labelColumn = { name: { name: "label" } };
    const foreignKey = { kind: "foreign-key", reference };

    it.each([
        {
            route: "CREATE TABLE column",
            sql: `CREATE TABLE child (parent_id INT ${references} NOT NULL, label TEXT)`,
            expected: { columns: [parentColumn, labelColumn] }
        },
        {
            route: "CREATE TABLE constraint",
            sql: `CREATE TABLE child (parent_id INT, FOREIGN KEY (parent_id) ${references}, UNIQUE (parent_id))`,
            expected: { tableConstraints: [foreignKey, { kind: "unique" }] }
        },
        {
            route: "ALTER TABLE ADD COLUMN",
            sql: `ALTER TABLE child ADD COLUMN parent_id INT ${references} NOT NULL, ADD COLUMN label TEXT`,
            expected: { actions: [{ column: parentColumn }, { column: labelColumn }] }
        },
        {
            route: "ALTER TABLE ADD CONSTRAINT",
            sql: `ALTER TABLE child ADD CONSTRAINT fk_parent FOREIGN KEY (parent_id) ${references} NOT VALID, ADD COLUMN label TEXT`,
            expected: { actions: [{ constraint: foreignKey, notValid: true }, { column: labelColumn }] }
        }
    ])("preserves the options and following clauses in $route", ({ sql, expected }) => {
        const ast = SqlParser.parse(sql);
        expect(ast).toMatchObject(expected);

        const formatted = new SqlFormatter().format(ast).formattedSql;
        expect(formatted).toContain('references "auth"."parents"("id") match full on delete set null on update cascade not deferrable initially immediate');
        expect(SqlParser.parse(formatted)).toMatchObject(expected);
    });
});

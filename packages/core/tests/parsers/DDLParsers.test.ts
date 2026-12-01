import { describe, it, expect } from "vitest";
import { DropTableParser } from "../../src/parsers/DropTableParser";
import { DropIndexParser } from "../../src/parsers/DropIndexParser";
import { CreateIndexParser } from "../../src/parsers/CreateIndexParser";
import { AlterTableParser } from "../../src/parsers/AlterTableParser";
import { SqlParser } from "../../src/parsers/SqlParser";
import { DropConstraintParser } from "../../src/parsers/DropConstraintParser";
import { CreateSequenceParser, AlterSequenceParser } from "../../src/parsers/SequenceParser";
import { CreateSchemaParser } from "../../src/parsers/CreateSchemaParser";
import { DropSchemaParser } from "../../src/parsers/DropSchemaParser";
import { CommentOnParser } from "../../src/parsers/CommentOnParser";
import { SqlFormatter } from "../../src/transformers/SqlFormatter";
import { BinaryExpression, FunctionCall, LiteralValue, TypeValue } from "../../src/models/ValueComponent";
import {
    CreateIndexStatement,
    AlterTableStatement,
    AlterTableAddColumn,
    AlterTableAddConstraint,
    AlterTableDropConstraint,
    AlterTableDropColumn,
    AlterTableAlterColumnDefault,
    AlterTableRenameTable,
    AlterTableRenameColumn,
    CommentOnStatement,
    SequenceRestartClause,
    SequenceOwnedByClause,
    SequenceMinValueClause,
    SequenceMaxValueClause
} from "../../src/models/DDLStatements";


describe("DDL Parsers", () => {
    it("parses DROP TABLE with behavior", () => {
        const sql = "DROP TABLE IF EXISTS public.users, audit.log CASCADE";
        const ast = DropTableParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.ifExists).toBe(true);
        expect(ast.tables).toHaveLength(2);
        expect(ast.behavior).toBe("cascade");
        expect(formatted).toBe('drop table if exists "public"."users", "audit"."log" cascade');
    });

    it("parses CREATE INDEX with options", () => {
        const sql = `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS idx_users_email
ON public.users USING btree (lower(email) DESC NULLS LAST, created_at ASC)
INCLUDE (tenant_id)
WITH (fillfactor = 80)
TABLESPACE fastdisk
WHERE active = true`;

        const ast = CreateIndexParser.parse(sql) as CreateIndexStatement;
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.unique).toBe(true);
        expect(ast.concurrently).toBe(true);
        expect(ast.ifNotExists).toBe(true);
        expect(ast.columns).toHaveLength(2);
        expect(ast.include).toHaveLength(1);
        expect(ast.where).toBeTruthy();
        expect(formatted).toContain('create unique index concurrently if not exists "idx_users_email" on "public"."users" using "btree"');
        expect(formatted).toContain('include ("tenant_id")');
        expect(formatted).toContain('where "active" = true');
    });

    it("parses CREATE INDEX ... ON ONLY ... with quoted and schema-qualified table", () => {
        const sql = 'CREATE INDEX idx_parent_created_at ON ONLY "audit"."ParentTable" ("created_at")';

        const ast = CreateIndexParser.parse(sql) as CreateIndexStatement;
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.tableName.toString()).toBe("audit.ParentTable");
        expect(ast.columns).toHaveLength(1);
        expect(formatted).toContain('create index "idx_parent_created_at" on "audit"."ParentTable" ("created_at")');
    });

    it("parses DROP INDEX with modifiers", () => {
        const sql = "DROP INDEX CONCURRENTLY IF EXISTS idx_users_email, idx_users_active RESTRICT";
        const ast = DropIndexParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.concurrently).toBe(true);
        expect(ast.ifExists).toBe(true);
        expect(ast.indexNames).toHaveLength(2);
        expect(ast.behavior).toBe("restrict");
        expect(formatted).toBe('drop index concurrently if exists "idx_users_email", "idx_users_active" restrict');
    });

    it("rejects DROP INDEX when options are out of order", () => {
        const sql = "DROP INDEX IF EXISTS CONCURRENTLY idx_users_email";
        expect(() => DropIndexParser.parse(sql)).toThrow(/expected index name immediately after if exists/i);
    });

    it.each(["ADD COLUMN", "ADD"])("parses ALTER TABLE %s as a column addition", (add) => {
        const ast = SqlParser.parse(`ALTER TABLE sample_item ${add} label TEXT;`) as AlterTableStatement;

        expect(ast).toBeInstanceOf(AlterTableStatement);
        expect(ast.actions).toHaveLength(1);
        const action = ast.actions[0] as AlterTableAddColumn;
        expect(action).toBeInstanceOf(AlterTableAddColumn);
        expect(action.column.name.name).toBe("label");
        expect((action.column.dataType as TypeValue).getTypeName().toLowerCase()).toBe("text");
        expect(action.column.constraints).toEqual([]);
    });

    it("keeps a CHECK list inside the added column definition", () => {
        const sql = `ALTER TABLE sample_item ADD COLUMN status TEXT NOT NULL DEFAULT 'new'
            CHECK (status IN ('new', 'done'));`;
        const ast = SqlParser.parse(sql) as AlterTableStatement;

        expect(ast.actions).toHaveLength(1);
        const action = ast.actions[0] as AlterTableAddColumn;
        expect(action).toBeInstanceOf(AlterTableAddColumn);
        expect(action.column.name.name).toBe("status");
        expect((action.column.dataType as TypeValue).getTypeName().toLowerCase()).toBe("text");
        expect(action.column.constraints.map((constraint) => constraint.kind)).toEqual(["not-null", "default", "check"]);
        expect(action.column.constraints[1].defaultValue).toMatchObject({ value: "new" });
        expect(action.column.constraints[2].checkExpression).toBeInstanceOf(BinaryExpression);
        expect(new SqlFormatter().format(ast).formattedSql).toContain(`"status" in ('new', 'done')`);
    });

    it("separates ALTER TABLE actions at top-level commas", () => {
        const sql = `ALTER TABLE sample_item
            ADD COLUMN IF NOT EXISTS amount NUMERIC(10, 2) CHECK (amount IN (1, 2)),
            ADD label TEXT,
            ADD CONSTRAINT item_owner_fk FOREIGN KEY (owner_id) REFERENCES accounts(id),
            ADD CHECK (amount > 0);`;
        const ast = SqlParser.parse(sql) as AlterTableStatement;

        expect(ast.actions).toHaveLength(4);
        const [first, second, third, fourth] = ast.actions;
        expect(first).toBeInstanceOf(AlterTableAddColumn);
        const amount = first as AlterTableAddColumn;
        expect(amount.ifNotExists).toBe(true);
        expect(amount.column.name.name).toBe("amount");
        expect(new SqlFormatter().format(ast).formattedSql).toContain("NUMERIC(10, 2)");
        expect(amount.column.constraints[0].kind).toBe("check");
        expect(second).toBeInstanceOf(AlterTableAddColumn);
        expect((second as AlterTableAddColumn).column.name.name).toBe("label");
        expect(third).toBeInstanceOf(AlterTableAddConstraint);
        const foreignKey = (third as AlterTableAddConstraint).constraint;
        expect(foreignKey.kind).toBe("foreign-key");
        expect(foreignKey.constraintName?.name).toBe("item_owner_fk");
        expect(foreignKey.reference?.targetTable.toString()).toBe("accounts");
        expect(fourth).toBeInstanceOf(AlterTableAddConstraint);
        expect((fourth as AlterTableAddConstraint).constraint.kind).toBe("check");
    });

    it("keeps nested commas in a column clause preserved as raw SQL", () => {
        const sql = `ALTER TABLE sample_item
            ADD label TEXT GENERATED ALWAYS AS (coalesce(primary_label, fallback_label)) STORED,
            ADD active BOOLEAN;`;
        const ast = SqlParser.parse(sql) as AlterTableStatement;

        expect(ast.actions).toHaveLength(2);
        const [label, active] = ast.actions as AlterTableAddColumn[];
        expect(label.column.constraints).toHaveLength(1);
        expect(active.column.name.name).toBe("active");
        expect(new SqlFormatter().format(ast).formattedSql)
            .toContain("coalesce (primary_label, fallback_label)) STORED, add column");
    });

    it.each([
        "INDEX idx_label (label)",
        "KEY (label)",
        "INDEX idx_label USING BTREE (label)",
        "FULLTEXT INDEX idx_label (label)",
        "SPATIAL idx_point (point)",
        "PARTITION (PARTITION p VALUES LESS THAN (10))"
    ])("rejects unsupported table additions (%s) instead of creating a column", (addition) => {
        expect(() => SqlParser.parse(`ALTER TABLE sample_item ADD ${addition}`)).toThrow(/unexpected token/i);
    });

    it("preserves the raw AST for a partition count addition", () => {
        const ast = SqlParser.parse("ALTER TABLE sample_item ADD PARTITION PARTITIONS 3") as AlterTableStatement;
        const [action] = ast.actions as AlterTableAddConstraint[];

        expect(action).toBeInstanceOf(AlterTableAddConstraint);
        expect(action.constraint.kind).toBe("raw");
    });

    it.each([
        ['"column" TEXT', "column"],
        ['"constraint" TEXT', "constraint"],
        ['"index" custom_type(label)', "index"],
        ["index NUMERIC(10, 2)", "index"],
        ["key TEXT", "key"]
    ])("parses a column whose name resembles an ADD keyword (%s)", (definition, name) => {
        const ast = SqlParser.parse(`ALTER TABLE sample_item ADD ${definition}`) as AlterTableStatement;
        const [action] = ast.actions as AlterTableAddColumn[];

        expect(action).toBeInstanceOf(AlterTableAddColumn);
        expect(action.column.name.name).toBe(name);
    });

    it.each([
        ["ADD IF NOT EXISTS CHECK (amount > 0)", undefined],
        ["ADD IF NOT EXISTS positive_amount CHECK (amount > 0)", "positive_amount"],
        ["ADD CONSTRAINT IF NOT EXISTS positive_amount CHECK (amount > 0)", "positive_amount"]
    ])("keeps IF NOT EXISTS on table constraints (%s)", (constraintSql, constraintName) => {
        const sql = `ALTER TABLE sample_item ${constraintSql}, ADD IF NOT EXISTS label TEXT`;
        const ast = SqlParser.parse(sql) as AlterTableStatement;
        const [constraint, column] = ast.actions as [AlterTableAddConstraint, AlterTableAddColumn];

        expect(constraint).toBeInstanceOf(AlterTableAddConstraint);
        expect(constraint.constraint.kind).toBe("check");
        expect(constraint.constraint.constraintName?.name).toBe(constraintName);
        expect(constraint.ifNotExists).toBe(true);
        expect(column).toBeInstanceOf(AlterTableAddColumn);
        expect(column.column.name.name).toBe("label");
        expect(column.ifNotExists).toBe(true);
        expect(SqlParser.parse(new SqlFormatter().format(ast).formattedSql)).toEqual(ast);
    });

    it("round-trips a table rename with schema qualification and escaped identifier quotes", () => {
        const sql = 'ALTER TABLE IF EXISTS "Tenant.Space"."Old""Table" RENAME TO "New""Table"';
        const ast = SqlParser.parse(sql) as AlterTableStatement;

        expect(ast).toBeInstanceOf(AlterTableStatement);
        expect(ast.ifExists).toBe(true);
        expect(ast.table.namespaces?.map((namespace) => namespace.name)).toEqual(["Tenant.Space"]);
        expect(ast.table.name).toMatchObject({ name: 'Old"Table' });
        expect(ast.actions).toHaveLength(1);
        const [action] = ast.actions as AlterTableRenameTable[];
        expect(action).toBeInstanceOf(AlterTableRenameTable);
        expect(action.newTableName.name).toBe('New"Table');

        const formatted = new SqlFormatter().format(ast).formattedSql;
        expect(formatted).toBe('alter table if exists "Tenant.Space"."Old""Table" rename to "New""Table"');
        expect(SqlParser.parse(formatted)).toEqual(ast);
    });

    it.each([
        ['COLUMN "Old Name" TO "New.Name"', "Old Name", "New.Name"],
        ['"to" TO "column"', "to", "column"],
        ['"column" TO "*"', "column", "*"]
    ])("round-trips a column rename (%s)", (rename, oldName, newName) => {
        const ast = SqlParser.parse(`ALTER TABLE "App"."Items" RENAME ${rename}`) as AlterTableStatement;

        expect(ast.table.namespaces?.map((namespace) => namespace.name)).toEqual(["App"]);
        expect(ast.table.name).toMatchObject({ name: "Items" });
        expect(ast.actions).toHaveLength(1);
        const [action] = ast.actions as AlterTableRenameColumn[];
        expect(action).toBeInstanceOf(AlterTableRenameColumn);
        expect(action.oldColumnName.name).toBe(oldName);
        expect(action.newColumnName.name).toBe(newName);

        const formatted = new SqlFormatter().format(ast).formattedSql;
        expect(formatted).toBe(`alter table "App"."Items" rename column "${oldName}" to "${newName}"`);
        expect(SqlParser.parse(formatted)).toEqual(ast);
    });

    it("keeps the TO keyword quoted when it is a column name with minimal escaping", () => {
        const ast = SqlParser.parse('ALTER TABLE items RENAME "to" TO renamed');
        const formatted = new SqlFormatter({ identifierEscape: "quote", identifierEscapeTarget: "minimal" }).format(ast).formattedSql;

        expect(formatted).toBe('alter table items rename column "to" to renamed');
        expect(SqlParser.parse(formatted)).toEqual(ast);
    });

    it("keeps rename actions in order with surrounding DDL", () => {
        const statements = SqlParser.parseMany(`
            CREATE TABLE sample_item (id INTEGER PRIMARY KEY);
            CREATE TABLE sample_entry (item_id INTEGER REFERENCES sample_item(id));
            ALTER TABLE sample_item RENAME COLUMN id TO item_key;
            ALTER TABLE sample_item RENAME TO sample_product;
            ALTER TABLE sample_product ADD COLUMN label TEXT;
        `);
        const changes = statements.slice(2) as AlterTableStatement[];

        expect(statements).toHaveLength(5);
        expect(changes.map((statement) => statement.table.toString())).toEqual(["sample_item", "sample_item", "sample_product"]);
        expect(changes[0].actions[0]).toBeInstanceOf(AlterTableRenameColumn);
        expect(changes[1].actions[0]).toBeInstanceOf(AlterTableRenameTable);
        expect(changes[2].actions[0]).toBeInstanceOf(AlterTableAddColumn);
    });

    it.each([
        "RENAME TO",
        "RENAME TO other.items",
        "RENAME COLUMN other.id TO item_key",
        "RENAME COLUMN id item_key",
        "RENAME COLUMN id TO *",
        "RENAME CONSTRAINT old_constraint TO new_constraint"
    ])("rejects malformed or unsupported rename syntax (%s)", (action) => {
        expect(() => SqlParser.parse(`ALTER TABLE sample_item ${action}`)).toThrow(/Failed to parse ALTER TABLE/i);
    });

    it("parses ALTER TABLE constraint actions", () => {
        const sql = `ALTER TABLE IF EXISTS ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email),
    ADD CONSTRAINT users_role_fk FOREIGN KEY (role_id) REFERENCES public.roles(id) DEFERRABLE INITIALLY DEFERRED,
    DROP CONSTRAINT IF EXISTS users_old_fk CASCADE`;

        const ast = AlterTableParser.parse(sql) as AlterTableStatement;
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.ifExists).toBe(true);
        expect(ast.only).toBe(true);
        expect(ast.actions).toHaveLength(3);
        const addAction = ast.actions[0] as AlterTableAddConstraint;
        expect(addAction.constraint.kind).toBe("unique");
        const dropAction = ast.actions[2] as AlterTableDropConstraint;
        expect(dropAction.ifExists).toBe(true);
        expect(dropAction.behavior).toBe("cascade");
        expect(formatted).toContain('alter table if exists only "public"."users" add constraint "users_email_key" unique("email"),');
        expect(formatted).toContain('drop constraint if exists "users_old_fk" cascade');
    });

    it("parses ALTER TABLE drop column action", () => {
        const sql = `ALTER TABLE public.child_table DROP COLUMN IF EXISTS child_name_text CASCADE`;

        const ast = AlterTableParser.parse(sql) as AlterTableStatement;
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.actions).toHaveLength(1);
        const dropColumn = ast.actions[0] as AlterTableDropColumn;
        expect(dropColumn.columnName.name).toBe("child_name_text");
        expect(dropColumn.ifExists).toBe(true);
        expect(dropColumn.behavior).toBe("cascade");
        expect(formatted).toBe('alter table "public"."child_table" drop column if exists "child_name_text" cascade');
    });

    it("parses standalone DROP CONSTRAINT", () => {
        const sql = "DROP CONSTRAINT IF EXISTS orphan_check RESTRICT";
        const ast = DropConstraintParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.ifExists).toBe(true);
        expect(ast.behavior).toBe("restrict");
        expect(formatted).toBe('drop constraint if exists "orphan_check" restrict');
    });

    it("parses CREATE SCHEMA with IF NOT EXISTS and AUTHORIZATION", () => {
        const sql = "CREATE SCHEMA IF NOT EXISTS tenant AUTHORIZATION admin";
        const ast = CreateSchemaParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.ifNotExists).toBe(true);
        expect(ast.schemaName.toString()).toBe("tenant");
        expect(ast.authorization?.name).toBe("admin");
        expect(formatted).toBe('create schema if not exists "tenant" authorization "admin"');
    });

    it("parses DROP SCHEMA with multiple targets and behavior", () => {
        const sql = "DROP SCHEMA IF EXISTS public, audit CASCADE";
        const ast = DropSchemaParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.ifExists).toBe(true);
        expect(ast.schemaNames.map(schema => schema.toString())).toEqual(["public", "audit"]);
        expect(ast.behavior).toBe("cascade");
        expect(formatted).toBe('drop schema if exists "public", "audit" cascade');
    });

    it("parses COMMENT ON TABLE with literal value", () => {
        const sql = "COMMENT ON TABLE public.users IS 'application users'";
        const ast = CommentOnParser.parse(sql) as CommentOnStatement;
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.targetKind).toBe("table");
        expect(ast.target.toString()).toBe("public.users");
        expect(formatted).toBe('comment on table "public"."users" is \'application users\'');
    });

    it("parses COMMENT ON COLUMN with NULL value", () => {
        const sql = "COMMENT ON COLUMN public.users.email IS NULL";
        const ast = CommentOnParser.parse(sql) as CommentOnStatement;
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.targetKind).toBe("column");
        expect(ast.target.toString()).toBe("public.users.email");
        expect(ast.comment).toBeNull();
        expect(formatted).toBe('comment on column "public"."users"."email" is null');
    });

    it("parses CREATE SEQUENCE with sequence options", () => {
        const sql = `CREATE SEQUENCE user_id_seq
    INCREMENT BY 1
    START WITH 1
    MINVALUE 1
    MAXVALUE 9223372036854775807
    CACHE 1`;
        const ast = CreateSequenceParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        expect(ast.sequenceName.toString()).toBe("user_id_seq");
        expect(ast.clauses.map((clause) => clause.kind)).toEqual([
            "increment",
            "start",
            "minValue",
            "maxValue",
            "cache"
        ]);
        const minClause = ast.clauses.find(
            (clause): clause is SequenceMinValueClause => clause.kind === "minValue"
        );
        const maxClause = ast.clauses.find(
            (clause): clause is SequenceMaxValueClause => clause.kind === "maxValue"
        );
        expect(minClause?.value).toBeInstanceOf(LiteralValue);
        expect((minClause?.value as LiteralValue).value).toBe(1);
        expect(maxClause?.value).toBeInstanceOf(LiteralValue);
        // Note: 9223372036854775807 exceeds Number.MAX_SAFE_INTEGER, so the parsed literal is rounded.
        expect((maxClause?.value as LiteralValue).value).toBe(9223372036854776000);
        expect(formatted).toContain('create sequence "user_id_seq"');
        expect(formatted).toContain("increment by 1");
        expect(formatted).toContain("start with 1");
        expect(formatted).toContain("minvalue 1");
        expect(formatted).toContain("maxvalue");
        expect(formatted).toContain("cache 1");
    });

    it("parses ALTER SEQUENCE restart and ownership clauses", () => {
        const sql = `ALTER SEQUENCE user_id_seq
    RESTART WITH 1000
    OWNED BY users.id`;
        const ast = AlterSequenceParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        const restartClause = ast.clauses.find(
            (clause): clause is SequenceRestartClause => clause.kind === "restart"
        );
        expect(restartClause?.value).toBeInstanceOf(LiteralValue);
        expect((restartClause?.value as LiteralValue).value).toBe(1000);

        const ownedClause = ast.clauses.find(
            (clause): clause is SequenceOwnedByClause => clause.kind === "ownedBy"
        );
        expect(ownedClause?.target?.toString()).toBe("users.id");
        expect(formatted).toContain('alter sequence "user_id_seq" restart with 1000 owned by "users"."id"');
    });

    it("parses ALTER SEQUENCE restart without WITH clause", () => {
        const sql = `ALTER SEQUENCE user_id_seq
    RESTART 5000
    OWNED BY users.id`;
        const ast = AlterSequenceParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        const restartClause = ast.clauses.find(
            (clause): clause is SequenceRestartClause => clause.kind === "restart"
        );
        expect(restartClause?.value).toBeInstanceOf(LiteralValue);
        expect((restartClause?.value as LiteralValue).value).toBe(5000);
        expect(formatted).toContain('alter sequence "user_id_seq" restart with 5000 owned by "users"."id"');
    });

    it("parses ALTER TABLE ALTER COLUMN SET DEFAULT", () => {
        const sql = `ALTER TABLE ONLY users
    ALTER COLUMN id
    SET DEFAULT nextval('user_id_seq')`;
        const ast = AlterTableParser.parse(sql);
        const formatted = new SqlFormatter().format(ast).formattedSql;

        const alterAction = ast.actions.find(
            (action) => action instanceof AlterTableAlterColumnDefault
        ) as AlterTableAlterColumnDefault;
        expect(alterAction).toBeTruthy();
        expect(alterAction.columnName.name).toBe("id");
        expect(alterAction.setDefault).toBeInstanceOf(FunctionCall);
        expect(alterAction.dropDefault).toBe(false);
        expect(formatted).toContain('alter table only "users" alter column "id" set default nextval(');
    });
});

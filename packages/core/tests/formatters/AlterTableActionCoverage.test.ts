import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import * as ddl from "../../src/models/DDLStatements";
import { SqlPrintTokenParser } from "../../src/parsers/SqlPrintTokenParser";

it("registers a formatter handler for every AlterTableAction", () => {
    // The public union is erased at runtime, and structurally identical actions can have different kind symbols.
    const path = resolve(__dirname, "../../src/models/DDLStatements.ts");
    const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest);
    const actionType = source.statements.filter(ts.isTypeAliasDeclaration)
        .find(declaration => declaration.name.text === "AlterTableAction");
    if (!actionType || !ts.isUnionTypeNode(actionType.type)) {
        throw new Error("Expected AlterTableAction to be a union of named action classes");
    }

    const handlers = new SqlPrintTokenParser()["handlers"];
    const registeredNames = new Set(Object.entries(ddl)
        .filter(([, model]) => typeof model === "function" && "kind" in model && handlers.has(model.kind))
        .map(([name]) => name));
    const missing = actionType.type.types
        .map(member => member.getText(source))
        .filter(name => !registeredNames.has(name));

    expect(missing, "AlterTableAction variants missing a formatter handler").toEqual([]);
});

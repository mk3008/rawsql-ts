import { ReferenceDefinition, TableConstraintDefinition } from "../models/CreateTableQuery";
import { Lexeme, TokenType } from "../models/Lexeme";
import { IdentifierString, QualifiedName } from "../models/ValueComponent";
import { FullNameParser } from "./FullNameParser";
import { parseReferenceOptions } from "./ReferenceOptionsParser";

type ParserName = "CreateTableParser" | "AlterTableParser";

function parseColumns(lexemes: Lexeme[], index: number, parser: ParserName) {
    if (lexemes[index]?.type !== TokenType.OpenParen) {
        throw new Error(`[${parser}] Expected '(' to start identifier list at index ${index}.`);
    }

    const columns: IdentifierString[] = [];
    let idx = index + 1;
    while (idx < lexemes.length) {
        const column = FullNameParser.parseFromLexeme(lexemes, idx);
        columns.push(column.name);
        idx = column.newIndex;
        if (lexemes[idx]?.type === TokenType.CloseParen) {
            return { columns, newIndex: idx + 1 };
        }
        if (lexemes[idx]?.type !== TokenType.Comma) {
            throw new Error(`[${parser}] Expected ',' or ')' after identifier at index ${idx}.`);
        }
        idx++;
    }
    throw new Error(`[${parser}] Expected identifier in key column list at index ${idx}.`);
}

export function parseReferenceDefinition(lexemes: Lexeme[], index: number, parser: ParserName) {
    if (lexemes[index]?.value.toLowerCase() !== "references") {
        throw new Error(`[${parser}] Expected REFERENCES clause at index ${index}.`);
    }
    const table = FullNameParser.parseFromLexeme(lexemes, index + 1);
    const targetTable = new QualifiedName(table.namespaces, table.name);
    const list = lexemes[table.newIndex]?.type === TokenType.OpenParen
        ? parseColumns(lexemes, table.newIndex, parser)
        : { columns: null, newIndex: table.newIndex };
    const { options, newIndex } = parseReferenceOptions(lexemes, list.newIndex);
    return { value: new ReferenceDefinition({ targetTable, columns: list.columns, ...options }), newIndex };
}

/** Shared table-level PRIMARY, UNIQUE and FOREIGN KEY constraint bodies. */
export function parseTableKeyConstraint(lexemes: Lexeme[], index: number, constraintName: IdentifierString | undefined, parser: ParserName) {
    const keyword = lexemes[index]?.value.toLowerCase();
    if (keyword !== "primary key" && keyword !== "foreign key" && keyword !== "unique key" && keyword !== "unique") {
        return undefined;
    }

    let idx = index + 1;
    let indexName: IdentifierString | undefined;
    const next = lexemes[idx];
    if (keyword !== "primary key" && next && next.type !== TokenType.OpenParen && !(next.type & TokenType.Command)) {
        const inlineName = FullNameParser.parseFromLexeme(lexemes, idx);
        indexName = inlineName.name;
        idx = inlineName.newIndex;
    }
    const list = parseColumns(lexemes, idx, parser);
    if (keyword === "foreign key") {
        const { value: reference, newIndex } = parseReferenceDefinition(lexemes, list.newIndex, parser);
        return {
            value: new TableConstraintDefinition({
                kind: "foreign-key",
                constraintSymbol: constraintName,
                indexName,
                columns: list.columns,
                reference,
                deferrable: reference.deferrable,
                initially: reference.initially
            }),
            newIndex
        };
    }
    return {
        value: new TableConstraintDefinition({
            kind: keyword === "primary key" ? "primary-key" : "unique",
            constraintName,
            constraintSymbol: keyword === "primary key" ? undefined : constraintName,
            indexName,
            columns: list.columns
        }),
        newIndex: list.newIndex
    };
}

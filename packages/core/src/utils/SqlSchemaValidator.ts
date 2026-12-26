import { SchemaCollector, TableSchema } from '../transformers/SchemaCollector';
import { SqlComponent } from '../models/SqlComponent';
import { TableColumnResolver } from '../transformers/TableColumnResolver';
import { SelectQueryParser } from '../parsers/SelectQueryParser';
import { SimpleSelectQuery } from '../models/SimpleSelectQuery';
import { BinarySelectQuery } from '../models/BinarySelectQuery';
import { JoinUsingClause, SubQuerySource, TableSource } from '../models/Clause';
import { ClauseScopedColumnReferenceCollector, ClauseScopedColumnReferenceInfo } from '../transformers/ClauseScopedColumnReferenceCollector';
import { CTECollector } from '../transformers/CTECollector';
import { TableSourceCollector } from '../transformers/TableSourceCollector';

/** Stable diagnostic codes returned by static schema validation. */
export type SqlSchemaValidationDiagnosticCode =
    | 'COLUMN_NOT_DEFINED'
    | 'COLUMN_REFERENCE_AMBIGUOUS'
    | 'COLUMN_REFERENCE_UNRESOLVED'
    | 'TABLE_NOT_DEFINED';

/** One table or column resolution failure found without executing SQL. */
export interface SqlSchemaValidationDiagnostic {
    code: SqlSchemaValidationDiagnosticCode;
    columnName?: string;
    columnNames?: string[];
    message: string;
    tableName?: string;
}

/** Structured result for callers that need proven failures and unresolved limitations as data. */
export interface SqlSchemaValidationResult {
    diagnostics: SqlSchemaValidationDiagnostic[];
    /** True when no schema-invalid reference was proven; unresolved limitations may remain. */
    valid: boolean;
}

// API output shape review: schema validation returns diagnostics only and does
// not transform SQL or expose generated SQL text.

/**
 * Validates SQL query structures against known tables and columns.
 *
 * @example
 * ```typescript
 * const tables = [
 *   { name: 'users', columns: ['id', 'email'] }
 * ];
 *
 * SqlSchemaValidator.validate('SELECT id FROM users', tables);
 * ```
 * Related tests: packages/core/tests/utils/SqlSchemaValidator.validate.test.ts
 */

export class SqlSchemaValidator {
    /**
     * Analyzes table and column references without throwing for domain-invalid SQL.
     * Syntax parsing remains the caller's responsibility when a string is supplied.
     */
    public static analyze(
        sql: string | SqlComponent,
        tableResolver: TableColumnResolver | TableSchema[]
    ): SqlSchemaValidationResult {
        const sqlComponent = typeof sql === 'string' ? SelectQueryParser.parse(sql) : sql;
        const resolver = Array.isArray(tableResolver)
            ? (tableName: string) => {
                const schema = tableResolver.find((table) => table.name === tableName);
                return schema ? schema.columns : [];
            }
            : tableResolver;
        const schemaAnalysis = new SchemaCollector(resolver).analyze(sqlComponent);
        const tableSchemas = schemaAnalysis.schemas;
        const diagnostics: SqlSchemaValidationDiagnostic[] = [];
        const unresolvedColumnNames = [...new Set(schemaAnalysis.unresolvedColumns)];

        const hasStarOutput = sqlComponent instanceof SimpleSelectQuery &&
            sqlComponent.selectClause.items.some(item => item.identifier?.name === '*');
        const stars = sqlComponent instanceof SimpleSelectQuery && (unresolvedColumnNames.includes('*') || hasStarOutput)
            ? collectStarUsage(sqlComponent, hasStarOutput)
            : undefined;

        if (unresolvedColumnNames.length > 0) {
            const resolution = classifyUnqualifiedColumns(sqlComponent, resolver, unresolvedColumnNames, stars);
            if (resolution.missingStar) {
                diagnostics.push({
                    code: 'COLUMN_NOT_DEFINED',
                    columnName: '*',
                    message: 'No source defines the column "*".',
                });
            }
            if (resolution.ambiguous.length > 0) {
                diagnostics.push({
                    code: 'COLUMN_REFERENCE_AMBIGUOUS',
                    columnNames: resolution.ambiguous,
                    message: resolution.ambiguous.includes('*')
                        ? `Ambiguous column reference(s): ${resolution.ambiguous.join(', ')}`
                        : diagnosticMessage(schemaAnalysis.error, unresolvedColumnNames, resolution.ambiguous),
                });
            }
            if (resolution.unresolved.length > 0) {
                diagnostics.push({
                    code: 'COLUMN_REFERENCE_UNRESOLVED',
                    columnNames: resolution.unresolved,
                    message: diagnosticMessage(stars ? undefined : schemaAnalysis.error, unresolvedColumnNames, resolution.unresolved),
                });
            }
        } else if (schemaAnalysis.error) {
            diagnostics.push({
                code: 'COLUMN_REFERENCE_UNRESOLVED',
                message: schemaAnalysis.error,
            });
        }

        // Only proven source references can contradict a table definition.
        const unownedNames = new Set(unresolvedColumnNames);
        if (stars?.aliasUse && !stars.unqualified) unownedNames.add('*');
        for (const tableSchema of tableSchemas) {
            const resolvedColumns = resolver(tableSchema.name);
            if (resolvedColumns.length === 0) {
                diagnostics.push({
                    code: 'TABLE_NOT_DEFINED',
                    message: `Table '${tableSchema.name}' is not defined.`,
                    tableName: tableSchema.name,
                });
                continue;
            }

            for (const columnName of tableSchema.columns.filter((column) =>
                !resolvedColumns.includes(column) &&
                (!unownedNames.has(column) || (column === '*' && stars?.ownedTables.has(tableSchema.name)))
            )) {
                diagnostics.push({
                    code: 'COLUMN_NOT_DEFINED',
                    columnName,
                    message: `Table '${tableSchema.name}' contains undefined column: ${columnName}.`,
                    tableName: tableSchema.name,
                });
            }
        }

        return {
            diagnostics,
            valid: diagnostics.every((diagnostic) => diagnostic.code === 'COLUMN_REFERENCE_UNRESOLVED'),
        };
    }

    /**
     * Validates a SQL query structure against a provided TableColumnResolver or TableSchema array.
     * @param sql The SQL query structure to validate, can be a SQL string or a SqlComponent.
     * @param tableResolver The TableColumnResolver or TableSchema array to validate against.
     * @throws Error if the query contains undefined tables or columns.
     */
    public static validate(
        sql: string | SqlComponent,
        tableResolver: TableColumnResolver | TableSchema[]
    ): void {
        const result = this.analyze(sql, tableResolver);
        if (result.diagnostics.length > 0) {
            const messages = result.diagnostics.reduce<string[]>((accumulator, diagnostic) => {
                if (diagnostic.code === 'COLUMN_REFERENCE_AMBIGUOUS' || diagnostic.code === 'COLUMN_REFERENCE_UNRESOLVED') {
                    accumulator.push(diagnostic.message);
                    return accumulator;
                }
                if (diagnostic.code === 'TABLE_NOT_DEFINED' || !diagnostic.tableName) {
                    accumulator.push(diagnostic.message);
                    return accumulator;
                }
                const previous = accumulator[accumulator.length - 1];
                const prefix = `Table '${diagnostic.tableName}' contains undefined columns: `;
                if (previous?.startsWith(prefix)) {
                    accumulator[accumulator.length - 1] = `${previous.slice(0, -1)}, ${diagnostic.columnName}.`;
                } else {
                    accumulator.push(`${prefix}${diagnostic.columnName}.`);
                }
                return accumulator;
            }, []);
            throw new Error(messages.join('\n'));
        }
    }
}

// Schema summaries collapse both kinds of star to the same string. Only
// references owned by this query can affect its join diagnostics.
function collectStarUsage(query: SimpleSelectQuery, hasStarOutput: boolean) {
    const clauses = new ClauseScopedColumnReferenceCollector().collect(query);
    const references: ClauseScopedColumnReferenceInfo[] = Object.values(clauses).flat();
    const ownedTables = new Set<string>();
    let wildcard = false;
    let unqualified = false;
    let aliasUse = false;
    for (const { clause, column, namespace, reference } of references) {
        if (column !== '*') continue;
        if (!namespace) {
            if (reference.isWildcard) {
                wildcard = true;
            } else if (hasStarOutput && ['orderBy', 'groupBy', 'having', 'where', 'joinOn'].includes(clause)) {
                // Alias visibility varies by dialect. This occurrence alone
                // cannot establish that an input column is required.
                aliasUse = true;
            } else {
                unqualified = true;
            }
        } else if (!reference.isWildcard) {
            const source = query.fromClause?.getSources().find(item => item.getAliasName() === namespace);
            if (source?.datasource instanceof TableSource) {
                ownedTables.add(source.datasource.getSourceName());
            }
        }
    }
    // SchemaCollector consolidates physical columns across query bodies. Carry
    // their proven owners across that boundary, but keep alias use local.
    for (const source of query.fromClause?.getSources() ?? []) {
        if (source.datasource instanceof SubQuerySource) {
            collectDerivedStarOwners(source.datasource.query, ownedTables);
        }
    }
    return { wildcard, unqualified, aliasUse, ownedTables };
}

function collectDerivedStarOwners(query: SqlComponent, owners: Set<string>): void {
    if (query instanceof BinarySelectQuery) {
        collectDerivedStarOwners(query.left, owners);
        collectDerivedStarOwners(query.right, owners);
    } else if (query instanceof SimpleSelectQuery) {
        const hasStarOutput = query.selectClause.items.some(item => item.identifier?.name === '*');
        const nested = collectStarUsage(query, hasStarOutput);
        nested.ownedTables.forEach(table => owners.add(table));
        const sources = query.fromClause?.getSources() ?? [];
        if (nested.unqualified && sources.length === 1 && sources[0].datasource instanceof TableSource) {
            owners.add(sources[0].datasource.getSourceName());
        }
    }
}

function classifyUnqualifiedColumns(
    sqlComponent: SqlComponent,
    resolver: TableColumnResolver,
    columnNames: string[],
    stars: ReturnType<typeof collectStarUsage> | undefined,
): { ambiguous: string[]; unresolved: string[]; missingStar?: boolean } {
    if (!(sqlComponent instanceof SimpleSelectQuery) || !sqlComponent.fromClause) {
        return { ambiguous: [], unresolved: columnNames };
    }

    if (new CTECollector().collect(sqlComponent).length > 0) {
        return { ambiguous: [], unresolved: columnNames };
    }

    if ((sqlComponent.fromClause.joins ?? []).some((join) =>
        join.condition instanceof JoinUsingClause || join.joinType.value.toLowerCase().includes('natural')
    )) {
        return { ambiguous: [], unresolved: columnNames };
    }

    const directSources = sqlComponent.fromClause.getSources().map((source) => source.datasource);
    if (!directSources.every((source): source is TableSource => source instanceof TableSource)) {
        return { ambiguous: [], unresolved: columnNames };
    }

    const allPhysicalSources = new TableSourceCollector(false, false).collect(sqlComponent);
    if (
        allPhysicalSources.length !== directSources.length
        || allPhysicalSources.some((source) => !directSources.includes(source))
    ) {
        return { ambiguous: [], unresolved: columnNames };
    }

    const sourceColumns = directSources.map((source) => resolver(source.getSourceName()));
    if (sourceColumns.some((columns) => columns.length === 0)) {
        return { ambiguous: [], unresolved: columnNames };
    }

    const ambiguous: string[] = [];
    const unresolved: string[] = [];
    let missingStar = false;
    for (const columnName of columnNames) {
        if (columnName === '*') {
            if (stars?.wildcard || !stars?.unqualified) unresolved.push(columnName);
            if (!stars?.unqualified) continue;
        }
        const candidateCount = sourceColumns.filter((columns) => columns.includes(columnName)).length;
        if (candidateCount > 1) {
            ambiguous.push(columnName);
        } else if (candidateCount === 0 && columnName === '*') {
            missingStar = true;
        } else if (candidateCount === 0) {
            unresolved.push(columnName);
        }
    }
    return { ambiguous, unresolved, missingStar };
}

function diagnosticMessage(
    analysisError: string | undefined,
    allColumns: string[],
    diagnosticColumns: string[],
): string {
    if (analysisError && diagnosticColumns.length === allColumns.length) {
        return analysisError;
    }
    return `Column reference(s) without table name found in query: ${diagnosticColumns.join(', ')}`;
}

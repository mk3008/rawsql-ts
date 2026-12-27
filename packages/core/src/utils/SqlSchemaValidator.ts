import { SchemaCollector, TableSchema } from '../transformers/SchemaCollector';
import { SqlComponent } from '../models/SqlComponent';
import { TableColumnResolver } from '../transformers/TableColumnResolver';
import { SelectQueryParser } from '../parsers/SelectQueryParser';
import { ColumnReference } from '../models/ValueComponent';
import { SimpleSelectQuery } from '../models/SimpleSelectQuery';
import { QueryScopeCollector, queryScopeSelectorKey } from '../transformers/QueryScopeCollector';
import { SelectOutputCollector } from '../transformers/SelectOutputCollector';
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
        const resolver: TableColumnResolver = Array.isArray(tableResolver)
            ? (tableName: string) => {
                const schema = tableResolver.find((table) => table.name === tableName);
                return schema ? schema.columns : [];
            }
            : tableResolver;
        const schemaAnalysis = new SchemaCollector(resolver).analyze(sqlComponent);
        const diagnostics: SqlSchemaValidationDiagnostic[] = [];
        const unresolvedColumnNames = [...new Set(schemaAnalysis.unresolvedColumns)];

        // The flattened summary can omit an entire subquery source. It cannot
        // tell us whether there is a named star or which table owns it.
        const stars = sqlComponent instanceof SimpleSelectQuery ? collectStarUsage(sqlComponent, resolver) : undefined;
        const tableSchemas = stars ? withStarOwners(schemaAnalysis.schemas, stars.ownedTables) : schemaAnalysis.schemas;

        if (stars) diagnostics.push(...stars.aliasErrors);
        let missingStar = stars?.missingDerived ?? false;
        if (unresolvedColumnNames.length > 0) {
            const resolution = classifyUnqualifiedColumns(sqlComponent, resolver, unresolvedColumnNames, stars);
            missingStar ||= !!resolution.missingStar;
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

        if (missingStar && !stars?.aliasErrors.some(error => error.columnName === '*')) {
            diagnostics.push({
                code: 'COLUMN_NOT_DEFINED',
                columnName: '*',
                message: 'No source defines the column "*".',
            });
        }
        if (stars?.ambiguous && !diagnostics.some(d => d.code === 'COLUMN_REFERENCE_AMBIGUOUS' && d.columnNames?.includes('*'))) {
            diagnostics.push({
                code: 'COLUMN_REFERENCE_AMBIGUOUS',
                columnNames: ['*'],
                message: 'Ambiguous column reference(s): *',
            });
        }
        if (stars?.uncertain && !unresolvedColumnNames.includes('*')) {
            diagnostics.push({
                code: 'COLUMN_REFERENCE_UNRESOLVED',
                columnNames: ['*'],
                message: 'The source of the column "*" could not be determined in the visible query scopes.',
            });
        }
        if (stars?.possibleOuterFallback) {
            diagnostics.push({
                code: 'COLUMN_REFERENCE_UNRESOLVED',
                columnNames: ['*'],
                message: 'Only an outer source with the same qualifier defines "*". Resolution depends on the SQL dialect.',
            });
        }

        // Only proven source references can contradict a table definition.
        const unownedNames = new Set(unresolvedColumnNames);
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

// Replace only the named-star entries. A shadowing alias can put the name on
// the wrong table in the summary, or omit the actual owner altogether.
function withStarOwners(schemas: TableSchema[], owners: ReadonlySet<string>): TableSchema[] {
    const remaining = new Set(owners);
    const tables = schemas.map(table => {
        const ownsStar = remaining.delete(table.name);
        if (table.columns.includes('*') === ownsStar) return table;
        const columns = ownsStar ? ['*', ...table.columns] : table.columns.filter(column => column !== '*');
        return new TableSchema(table.name, columns);
    });
    for (const name of remaining) tables.push(new TableSchema(name, ['*']));
    return tables;
}

type StarSource = {
    table: string | null;
    aliases: string[];
    derived?: SubQuerySource;
    derivedCount?: number | null;
};

// A source column list renames only the positions it covers. If a physical
// star might be on either side of the boundary, its position matters.
function countVisibleStars(columns: string[], aliases: string[], orderKnown = true): number | null {
    const renamed = aliases.slice(0, columns.length).filter(name => name === '*').length;
    if (!orderKnown && aliases.length && aliases.length < columns.length && columns.includes('*') && renamed < 2) {
        return null;
    }
    return renamed + columns.slice(aliases.length).filter(name => name === '*').length;
}

function hasMergedJoinKeys(query: SimpleSelectQuery): boolean {
    return query.fromClause?.joins?.some(join =>
        join.condition instanceof JoinUsingClause || join.joinType.value.toLowerCase().includes('natural')
    ) ?? false;
}

// A derived source exposes its SELECT outputs. A partial alias list on a
// wildcard input may hide a suffix from the collector, so do not infer absence
// or uniqueness from that expansion.
function derivedStarOutput(
    source: SubQuerySource, aliases: string[], visibleCtes: string[], resolver: TableColumnResolver
): { width: number; count: number | null } | null {
    // A complete alias list supplies all names, even for unnamed expressions.
    if (aliases.includes('*') && source.query instanceof SimpleSelectQuery) {
        const items = source.query.selectClause.items;
        if (aliases.length >= items.length && !items.some(({ value }) => value instanceof ColumnReference && value.isWildcard)) {
            return { width: items.length, count: aliases.slice(0, items.length).filter(name => name === '*').length };
        }
    }
    let orderKnown = true;
    let mergedWildcard = false;
    // Follow only stars expanded into this output. A merged key can move to
    // the front of a joined row, but not of an individual table's qualified star.
    const expanded = new Set([source.query]);
    for (const { query } of new QueryScopeCollector().collect(source.query)) {
        if (!(query instanceof SimpleSelectQuery)) continue;
        const stars = query.selectClause.items.map(item => item.value)
            .filter((value): value is ColumnReference => value instanceof ColumnReference && value.isWildcard);
        if (!stars.length) continue;
        const inputs = query.fromClause?.getSources() ?? [];
        if (inputs.some(input => input.aliasExpression?.columns?.length)) return null;
        if (!expanded.has(query)) continue;
        if (hasMergedJoinKeys(query) && stars.some(star => star.namespaces === null)) mergedWildcard = true;
        for (const input of inputs) {
            if (!(input.datasource instanceof SubQuerySource)) continue;
            if (stars.some(star => star.namespaces === null || star.getNamespace() === input.getAliasName())) {
                expanded.add(input.datasource.query);
            }
        }
    }
    const outputs = new SelectOutputCollector(name => {
        if (visibleCtes.includes(name)) return [];
        if (resolver.isColumnOrderKnown?.(name) === false) orderKnown = false;
        return resolver(name);
    }, null, { requireComplete: true }).collect(source.query);
    if (!outputs.length) return null;
    // A collector that lists both copies of a merged key gives an upper
    // bound, not proof that every alias in a multi-column list has a slot.
    // Two explicit stars already conflict regardless of the remaining names.
    if (mergedWildcard && aliases.length > 1 && aliases.length <= outputs.length
        && aliases.filter(name => name === '*').length === 1) return null;
    return {
        width: outputs.length,
        count: countVisibleStars(outputs.map(output => output.name), aliases, orderKnown && !mergedWildcard),
    };
}

// SchemaCollector combines tables across scopes. Resolve physical references
// before combining them, but keep join classification local to the root.
function collectStarUsage(query: SimpleSelectQuery, resolver: TableColumnResolver) {
    const ownedTables = new Set<string>();
    const aliasErrors: SqlSchemaValidationDiagnostic[] = [];
    // Keep same-name bindings nearest first, only across correlation boundaries.
    // The null namespace follows unqualified lookup, one level at a time.
    const bindings = new Map<string, Map<string | null, (StarSource | null)[]>>();
    const visibleStars = (source: StarSource | null): number | null => {
        if (!source?.table) return null;
        const columns = resolver(source.table);
        return columns.length ? countVisibleStars(columns, source.aliases, resolver.isColumnOrderKnown?.(source.table)) : null;
    };
    let ambiguous = false;
    let uncertain = false;
    let possibleOuterFallback = false;
    let missingDerived = false;
    let wildcard = false;
    let unqualified = false;
    let named = false;

    for (const scope of new QueryScopeCollector().collect(query)) {
        const parent = scope.allowsOuterReferences && scope.parentSelector
            ? bindings.get(queryScopeSelectorKey(scope.parentSelector))
            : undefined;
        const visible = new Map(parent);
        bindings.set(queryScopeSelectorKey(scope.selector), visible);
        if (!(scope.query instanceof SimpleSelectQuery)) continue;

        const sources = scope.query.fromClause?.getSources() ?? [];
        if (sources.length > 1) visible.set(null, [null, ...(parent?.get(null) ?? [])]);
        for (const source of sources) {
            const alias = source.getAliasName();
            const table = source.datasource instanceof TableSource ? source.datasource.getSourceName() : null;
            // A derived source or CTE also shadows a physical table of the same name.
            const owner: StarSource = {
                table: table && !scope.visibleCteNames.includes(table) ? table : null,
                derived: source.datasource instanceof SubQuerySource ? source.datasource : undefined,
                aliases: source.aliasExpression?.columns?.map(column => column.name) ?? [],
            };
            // Check the source once, before a join or outer lookup can hide it.
            // A known width is enough even if column positions are unavailable.
            if (owner.aliases.includes('*')) {
                const output = owner.derived
                    ? derivedStarOutput(owner.derived, owner.aliases, scope.visibleCteNames, resolver) : null;
                if (owner.derived) owner.derivedCount = output?.count ?? null;
                const width = owner.table ? resolver(owner.table).length : output?.width;
                if (width && owner.aliases.length > width) {
                    aliasErrors.push({
                        code: 'COLUMN_NOT_DEFINED',
                        columnName: owner.aliases[width],
                        message: `Source '${alias}' has ${owner.aliases.length} column aliases for ${width} available column${width === 1 ? '' : 's'}.`,
                    });
                } else if (!owner.table && !output) {
                    uncertain = true;
                }
            }
            if (sources.length === 1) visible.set(null, [owner, ...(parent?.get(null) ?? [])]);
            if (!alias) continue;
            visible.set(alias, [owner, ...(parent?.get(alias) ?? [])]);
            if (!source.aliasExpression && source.datasource instanceof TableSource && source.datasource.table.name !== alias) {
                const name = source.datasource.table.name;
                visible.set(name, [owner, ...(parent?.get(name) ?? [])]);
            }
        }

        const hasAlias = scope.query.selectClause.items.some(item => item.identifier?.name === '*');
        const clauses = new ClauseScopedColumnReferenceCollector().collect(scope.query);
        const references: ClauseScopedColumnReferenceInfo[] = Object.values(clauses).flat();
        for (const { clause, column, namespace, reference } of references) {
            if (column !== '*') continue;
            if (reference.isWildcard) {
                if (!namespace && scope.kind === 'root') wildcard = true;
                continue;
            }
            named = true;
            if (!namespace) {
                if (hasAlias && ['orderBy', 'groupBy', 'having', 'where', 'joinOn'].includes(clause)) continue;
                if (scope.kind === 'root') unqualified = true;
            }
            const [owner, ...outer] = visible.get(namespace) ?? [];
            if (!owner) {
                if (!namespace && parent?.size) uncertain = true;
                continue;
            }

            const local = owner.derivedCount !== undefined ? owner.derivedCount : owner.derived
                ? derivedStarOutput(owner.derived, owner.aliases, scope.visibleCteNames, resolver)?.count ?? null
                : visibleStars(owner);
            if (local === null) {
                if (owner.table && !resolver(owner.table).length) ownedTables.add(owner.table);
                else if (owner.table || owner.derived || parent?.size) uncertain = true;
                continue;
            }
            if (local > 1) {
                ambiguous = true;
                continue;
            }
            if (owner.aliases.includes('*')) continue;

            // An unqualified name can fall back to the nearest outer match.
            // Fallback for a shadowed qualifier remains dialect-dependent.
            if (local === 0) {
                const match = outer.map(visibleStars).find(count => count !== 0);
                if (match !== undefined) {
                    if (match === null) uncertain = true;
                    else if (namespace) possibleOuterFallback = true;
                    else if (match > 1) ambiguous = true;
                    continue;
                }
                if (owner.derived) {
                    missingDerived = true;
                    continue;
                }
                if (owner.table && owner.aliases.length && resolver(owner.table).includes('*')) {
                    uncertain = true;
                    continue;
                }
            }
            if (owner.table) ownedTables.add(owner.table);
        }
    }
    return named || wildcard ? { wildcard, unqualified, ownedTables, possibleOuterFallback, missingDerived, uncertain, ambiguous, aliasErrors } : undefined;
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

    if (hasMergedJoinKeys(sqlComponent)) {
        return { ambiguous: [], unresolved: columnNames };
    }

    const sources = sqlComponent.fromClause.getSources();
    const directSources = sources.map((source) => source.datasource);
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
        let candidateCount = sourceColumns.filter(columns => columns.includes(columnName)).length;
        if (columnName === '*') {
            const counts = sourceColumns.map((columns, i) => countVisibleStars(
                columns, sources[i].aliasExpression?.columns?.map(alias => alias.name) ?? [],
                resolver.isColumnOrderKnown?.(directSources[i].getSourceName())
            ));
            candidateCount = counts.reduce<number>((sum, count) => sum + (count ?? 0), 0);
            if (counts.includes(null) && candidateCount < 2) {
                if (!unresolved.includes(columnName)) unresolved.push(columnName);
                continue;
            }
        }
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

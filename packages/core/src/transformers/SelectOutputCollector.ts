import { CommonTable, CTEQuery, FromClause, JoinClause, JoinUsingClause, ParenSource, ReturningClause, SelectItem, SourceExpression, SubQuerySource, TableSource } from "../models/Clause";
import { InsertQuery } from "../models/InsertQuery";
import { DeleteQuery } from "../models/DeleteQuery";
import { MergeQuery } from "../models/MergeQuery";
import { SelectQuery, SimpleSelectQuery } from "../models/SelectQuery";
import { SqlComponent } from "../models/SqlComponent";
import { UpdateQuery } from "../models/UpdateQuery";
import { ColumnReference, ValueComponent, ValueList } from "../models/ValueComponent";
import { CTECollector } from "./CTECollector";
import { TableColumnResolver } from "./TableColumnResolver";

export interface SelectOutputColumn {
    name: string;
    value: ValueComponent;
    outputIndex: number;
    sourceAlias: string | null;
    sourceName: string | null;
    sourceColumnName: string | null;
}

type RawSelectOutputColumn = Omit<SelectOutputColumn, "outputIndex">;

/**
 * Collects SELECT output columns without collapsing duplicate output names.
 *
 * This collector is intended for callers that need stable SELECT-list positions.
 * It keeps output order and assigns outputIndex after supported wildcard expansion.
 * By default, unnamed items are omitted. Set requireComplete to return no
 * columns if any item or expanded source cannot supply its full named output.
 */
export class SelectOutputCollector {
    private commonTableCollector = new CTECollector();
    private commonTables: CommonTable[];

    constructor(
        private tableColumnResolver: TableColumnResolver | null = null,
        initialCommonTables: CommonTable[] | null = null,
        private readonly options: {
            requireComplete?: boolean;
            /** Signals when moving USING keys to the front would change the reported order. */
            onUsingOrderDifference?: () => void;
        } = {}
    ) {
        this.commonTables = initialCommonTables ?? [];
    }

    public collect(arg: SqlComponent): SelectOutputColumn[] {
        const rawColumns = this.collectRaw(arg);
        return rawColumns.map((item, outputIndex) => ({
            ...item,
            outputIndex
        }));
    }

    private collectRaw(arg: SqlComponent): RawSelectOutputColumn[] {
        if (arg instanceof SimpleSelectQuery) {
            return this.collectSimpleSelectQuery(arg);
        }

        if (arg instanceof SourceExpression) {
            return this.collectSourceExpression(arg.getAliasName(), arg);
        }

        if (arg instanceof FromClause) {
            return this.collectFromClause(arg, true);
        }

        return [];
    }

    private collectSimpleSelectQuery(query: SimpleSelectQuery): RawSelectOutputColumn[] {
        const previousCommonTables = this.commonTables;
        if (this.commonTables.length === 0) {
            this.commonTables = this.commonTableCollector.collect(query);
        }

        try {
            const outputs: RawSelectOutputColumn[] = [];
            for (const item of query.selectClause.items) {
                const columns = this.collectSelectItem(item, query.fromClause);
                if (this.options.requireComplete && columns.length === 0) return [];
                outputs.push(...columns);
            }
            return outputs;
        } finally {
            this.commonTables = previousCommonTables;
        }
    }

    private collectSelectItem(item: SelectItem, fromClause: FromClause | null): RawSelectOutputColumn[] {
        if (item.identifier) {
            return [this.createExplicitOutput(item.identifier.name, item.value, fromClause)];
        }

        if (!(item.value instanceof ColumnReference)) {
            return [];
        }

        const columnName = item.value.column.name;
        if (item.value.isWildcard) {
            return this.expandWildcard(item.value, fromClause);
        }

        return [this.createExplicitOutput(columnName, item.value, fromClause)];
    }

    private expandWildcard(value: ColumnReference, fromClause: FromClause | null): RawSelectOutputColumn[] {
        if (!fromClause) {
            return [];
        }

        if (value.namespaces === null) {
            return this.collectFromClause(fromClause, true);
        }

        const sourceName = value.getNamespace();
        if (fromClause.getSourceAliasName() === sourceName) {
            return this.collectFromClause(fromClause, false);
        }

        const join = fromClause.joins?.find(item => this.getJoinSourceName(item) === sourceName);
        return join ? this.collectJoinClause(join) : [];
    }

    private collectFromClause(clause: FromClause, joinCascade: boolean): RawSelectOutputColumn[] {
        const outputs = this.collectSourceExpression(clause.getSourceAliasName(), clause.source);

        if (clause.joins && joinCascade) {
            if (this.options.requireComplete && outputs.length === 0) return [];
            for (const join of clause.joins) {
                // NATURAL joins can merge additional columns without a USING list.
                if (this.options.requireComplete && join.joinType.value.toLowerCase().includes("natural")) return [];
                const columns = this.collectJoinClause(join);
                if (this.options.requireComplete && columns.length === 0) return [];
                if (join.condition instanceof JoinUsingClause) {
                    if (!this.appendUsingColumns(outputs, columns, join.condition, join.joinType.value)) return [];
                } else {
                    outputs.push(...columns);
                }
            }
        }

        return outputs;
    }

    // Only an unqualified star expands the joined row. Qualified stars still
    // expose all columns of the individual source, including its USING keys.
    private appendUsingColumns(
        left: RawSelectOutputColumn[],
        right: RawSelectOutputColumn[],
        using: JoinUsingClause,
        joinType: string
    ): boolean {
        const keys = using.condition instanceof ValueList ? using.condition.values : [using.condition];
        const merged = new Set<string>();
        const type = joinType.toLowerCase();
        let orderDiffers = false;
        for (const key of keys) {
            if (!(key instanceof ColumnReference) || key.isWildcard || key.namespaces !== null) return false;
            const name = key.column.name;
            const matches = left.filter(column => column.name === name);
            const incoming = right.filter(column => column.name === name);
            if (matches.length !== 1 || incoming.length !== 1) {
                if (this.options.requireComplete) return false;
                continue;
            }

            // Keep the key in its original slot. In an outer join its value
            // may come from the right or be coalesced across both sources.
            const index = left.indexOf(matches[0]);
            if (index !== merged.size) orderDiffers = true;
            if (type.includes("full")) {
                left[index] = this.createExplicitOutput(name, ColumnReference.fromName(null, name));
            } else if (type.includes("right")) {
                left[index] = incoming[0];
            }
            merged.add(name);
        }
        if (orderDiffers) this.options.onUsingOrderDifference?.();
        left.push(...right.filter(column => !merged.has(column.name)));
        return true;
    }

    private collectJoinClause(clause: JoinClause): RawSelectOutputColumn[] {
        return this.collectSourceExpression(this.getJoinSourceName(clause), clause.source);
    }

    private getJoinSourceName(clause: JoinClause): string | null {
        return clause.source.getAliasName();
    }

    private collectSourceExpression(sourceName: string | null, source: SourceExpression): RawSelectOutputColumn[] {
        if (source.aliasExpression?.columns) {
            return source.aliasExpression.columns.map(column => ({
                name: column.name,
                value: ColumnReference.fromName(sourceName ? [sourceName] : null, column.name),
                sourceAlias: sourceName,
                sourceName: null,
                sourceColumnName: column.name
            }));
        }

        const cte = this.findCommonTable(source);
        if (cte) {
            // A CTE column list names outputs by position, including unnamed scalars.
            const names = cte.aliasExpression.columns;
            if (names && cte.query instanceof SimpleSelectQuery) {
                const items = cte.query.selectClause.items;
                if (items.length === names.length && !items.some(item => item.value instanceof ColumnReference && item.value.isWildcard)) {
                    const outputs = names.map((column, index) => this.createExplicitOutput(column.name, items[index].value));
                    return this.qualifyOutputs(outputs, sourceName, cte.getSourceAliasName());
                }
            }
            const innerCommonTables = this.commonTables.filter(item => item.getSourceAliasName() !== cte.getSourceAliasName());
            const innerOutputs = this.collectCteQuery(cte.query, innerCommonTables);
            if (names) {
                if (this.options.requireComplete && names.length > innerOutputs.length) return [];
                for (const [index, column] of names.entries()) {
                    if (innerOutputs[index]) innerOutputs[index].name = column.name;
                }
            }
            return this.qualifyOutputs(innerOutputs, sourceName, cte.getSourceAliasName());
        }

        if (source.datasource instanceof TableSource) {
            return this.collectTableSource(sourceName, source.datasource);
        }

        if (source.datasource instanceof SubQuerySource) {
            const innerOutputs = this.collectNestedSelectQuery(source.datasource.query);
            return this.qualifyOutputs(innerOutputs, sourceName, null);
        }

        if (source.datasource instanceof ParenSource) {
            return [];
        }

        return [];
    }

    private findCommonTable(source: SourceExpression): CommonTable | null {
        if (!(source.datasource instanceof TableSource)) {
            return null;
        }

        const tableName = source.datasource.getSourceName();
        return this.commonTables.find(item => item.getSourceAliasName() === tableName) ?? null;
    }

    private collectTableSource(sourceName: string | null, source: TableSource): RawSelectOutputColumn[] {
        if (!this.tableColumnResolver) {
            return [];
        }

        const tableName = source.getSourceName();
        const qualifier = sourceName ?? tableName;
        return this.tableColumnResolver(tableName).map(column => ({
            name: column,
            value: ColumnReference.fromName([qualifier], column),
            sourceAlias: sourceName,
            sourceName: tableName,
            sourceColumnName: column
        }));
    }

    private collectNestedSelectQuery(query: SelectQuery): RawSelectOutputColumn[] {
        const collector = new SelectOutputCollector(this.tableColumnResolver, this.commonTables, this.options);
        return collector.collect(query).map(({ name, value, sourceAlias, sourceName, sourceColumnName }) => ({
            name,
            value,
            sourceAlias,
            sourceName,
            sourceColumnName
        }));
    }

    private collectCteQuery(query: CTEQuery, commonTables: CommonTable[]): RawSelectOutputColumn[] {
        if (this.isSelectQuery(query)) {
            const collector = new SelectOutputCollector(this.tableColumnResolver, commonTables, this.options);
            return collector.collect(query).map(({ name, value, sourceAlias, sourceName, sourceColumnName }) => ({
                name,
                value,
                sourceAlias,
                sourceName,
                sourceColumnName
            }));
        }

        return this.collectReturningOutputs(query);
    }

    private collectReturningOutputs(query: CTEQuery): RawSelectOutputColumn[] {
        if (!(query instanceof InsertQuery || query instanceof UpdateQuery || query instanceof DeleteQuery || query instanceof MergeQuery)) {
            return [];
        }

        if (!query.returningClause) {
            return [];
        }

        return this.extractReturningOutputs(query.returningClause);
    }

    private extractReturningOutputs(clause: ReturningClause): RawSelectOutputColumn[] {
        const outputs: RawSelectOutputColumn[] = [];
        for (const item of clause.items) {
            const name = item.identifier?.name ?? this.extractSelectItemName(item);
            if (this.options.requireComplete && (!name || (item.value instanceof ColumnReference && item.value.isWildcard))) {
                return [];
            }
            if (name) {
                outputs.push(this.createExplicitOutput(name, item.value));
            }
        }
        return outputs;
    }

    private extractSelectItemName(item: SelectItem): string | null {
        if (item.identifier) {
            return item.identifier.name;
        }
        if (item.value instanceof ColumnReference) {
            return item.value.column.name;
        }
        return null;
    }

    private qualifyOutputs(outputs: RawSelectOutputColumn[], sourceAlias: string | null, sourceName: string | null): RawSelectOutputColumn[] {
        return outputs.map(item => ({
            name: item.name,
            value: item.value instanceof ColumnReference && item.value.isWildcard
                ? new ColumnReference(sourceAlias, "*")
                : ColumnReference.fromName(sourceAlias, item.name),
            sourceAlias,
            sourceName,
            sourceColumnName: item.name
        }));
    }

    private createExplicitOutput(name: string, value: ValueComponent, fromClause: FromClause | null = null): RawSelectOutputColumn {
        if (value instanceof ColumnReference && !value.isWildcard) {
            const sourceMetadata = this.resolveColumnSourceMetadata(value, fromClause);
            if (sourceMetadata) {
                return {
                    name,
                    value,
                    ...sourceMetadata
                };
            }
        }

        return {
            name,
            value,
            sourceAlias: null,
            sourceName: null,
            sourceColumnName: null
        };
    }

    private resolveColumnSourceMetadata(value: ColumnReference, fromClause: FromClause | null): Pick<RawSelectOutputColumn, "sourceAlias" | "sourceName" | "sourceColumnName"> | null {
        if (!fromClause || value.namespaces === null) {
            return null;
        }

        const namespace = value.getNamespace();
        const matches = fromClause.getSources().filter(source => this.getSourceMatchNames(source).includes(namespace));
        if (matches.length !== 1) {
            return null;
        }

        const source = matches[0];
        const sourceAlias = this.getColumnReferenceSourceAlias(source, namespace);
        return {
            sourceAlias,
            sourceName: this.getColumnReferenceSourceName(source),
            sourceColumnName: value.column.name
        };
    }

    private getSourceMatchNames(source: SourceExpression): string[] {
        const names = new Set<string>();
        if (source.aliasExpression) {
            names.add(source.aliasExpression.table.name);
            return [...names];
        }

        const aliasName = source.getAliasName();
        if (aliasName) {
            names.add(aliasName);
        }

        if (source.datasource instanceof TableSource) {
            names.add(source.datasource.table.name);
            names.add(source.datasource.getSourceName());
        }

        return [...names];
    }

    private getColumnReferenceSourceAlias(source: SourceExpression, namespace: string): string | null {
        if (source.aliasExpression) {
            return source.aliasExpression.table.name;
        }

        return namespace;
    }

    private getColumnReferenceSourceName(source: SourceExpression): string | null {
        const cte = this.findCommonTable(source);
        if (cte) {
            return cte.getSourceAliasName();
        }

        if (source.aliasExpression?.columns) {
            return null;
        }

        if (source.datasource instanceof TableSource) {
            return source.datasource.getSourceName();
        }

        return null;
    }

    private isSelectQuery(query: CTEQuery): query is SelectQuery {
        return "__selectQueryType" in query && (query as SelectQuery).__selectQueryType === "SelectQuery";
    }
}

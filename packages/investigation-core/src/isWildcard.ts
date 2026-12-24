import type { ColumnReference } from 'rawsql-ts';

// Older supported rawsql-ts versions do not expose the AST distinction.
export function isWildcard(reference: ColumnReference): boolean {
  return reference.isWildcard ?? reference.column.name === '*';
}

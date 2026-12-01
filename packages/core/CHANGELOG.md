# rawsql-ts

## 0.32.1

### Patch Changes

- [#996](https://github.com/mk3008/rawsql-ts/pull/996) [`828194e`](https://github.com/mk3008/rawsql-ts/commit/828194e2041e49b74d60b8ef73e91019da880abe) Thanks [@mk3008](https://github.com/mk3008)! - Speed up SQL parsing and multi-statement script splitting while preserving source positions and comments.

## 0.32.0

### Minor Changes

- [#994](https://github.com/mk3008/rawsql-ts/pull/994) [`a340e56`](https://github.com/mk3008/rawsql-ts/commit/a340e56b9106227be0706ef7d6050ae11e417521) Thanks [@mk3008](https://github.com/mk3008)! - Parse and format table and column renames in `ALTER TABLE` statements. The public AST exposes `AlterTableRenameTable` and `AlterTableRenameColumn` actions, and the target table retains its schema qualification.

### Patch Changes

- [#992](https://github.com/mk3008/rawsql-ts/pull/992) [`5a356d5`](https://github.com/mk3008/rawsql-ts/commit/5a356d5340276a245f561fb86d22d7d5046bbe5d) Thanks [@mk3008](https://github.com/mk3008)! - Parse `ALTER TABLE ... ADD [COLUMN]` as an `AlterTableAddColumn` action with its column definition and constraints. Keep commas in expressions and type arguments inside the definition while preserving comma-separated ALTER actions.

## 0.31.0

### Minor Changes

- [#967](https://github.com/mk3008/rawsql-ts/pull/967) [`186e038`](https://github.com/mk3008/rawsql-ts/commit/186e0383c9277594160fb694ef1fdbe649f54d6d) Thanks [@mk3008](https://github.com/mk3008)! - Expose parameter collection and add `inspectQueryContract` for static parameter, output-column, physical-table, DDL-proven type, and query-output nullability inspection.

- [#988](https://github.com/mk3008/rawsql-ts/pull/988) [`1cd1afd`](https://github.com/mk3008/rawsql-ts/commit/1cd1afd8218a871909126b4212a2e025f9f09b70) Thanks [@mk3008](https://github.com/mk3008)! - Preserve the spelling of parsed single-quoted strings when formatting SQL. When constructing a quoted `LiteralValue`, pass an explicit `{ isEscaped: boolean }` option. To edit a quoted value, call `setStringValue(value, { isEscaped })` in place of direct assignment. Pass `false` for plain text and `true` for text already escaped for the target SQL.

- [#967](https://github.com/mk3008/rawsql-ts/pull/967) [`186e038`](https://github.com/mk3008/rawsql-ts/commit/186e0383c9277594160fb694ef1fdbe649f54d6d) Thanks [@mk3008](https://github.com/mk3008)! - Add structured static schema diagnostics in core that distinguish proven ambiguous columns from unresolved ownership and return unsupported query roots as domain limitations.

- [#968](https://github.com/mk3008/rawsql-ts/pull/968) [`376fdf1`](https://github.com/mk3008/rawsql-ts/commit/376fdf1869c53edb9b3cb1ee5c5dc166333aa2b7) Thanks [@mk3008](https://github.com/mk3008)! - Add versioned structural selectors for parser-backed query scopes, explicit AST resolution outcomes, and full query-structure metadata for parent scopes, direct CTE references, and fail-closed outer-reference classification. Existing lineage scope IDs and legacy-compatible `kind` values remain unchanged; consumers should use the new `scopeKind` field when switching over the exact structural kinds `root`, `exists`, and `in_subquery`.

  `QueryStructureSummaryV1.scopeCount` now counts the complete parser-backed structural scope inventory, including the root, predicate subqueries, and set-operation scopes. `maximumNestingDepth` now follows structural parent selectors and counts the root as depth 1, so both summary values can change for the same SQL compared with the previous lineage-only inventory.

- [#965](https://github.com/mk3008/rawsql-ts/pull/965) [`b5a0c2b`](https://github.com/mk3008/rawsql-ts/commit/b5a0c2b933f40050707d711d0f881bf8a83d968b) Thanks [@mk3008](https://github.com/mk3008)! - Add `parseSqlFormatterOptions` as a strict validation boundary for external formatter configuration while preserving the existing typed `SqlFormatter` constructor behavior.

### Patch Changes

- [#964](https://github.com/mk3008/rawsql-ts/pull/964) [`c2f3458`](https://github.com/mk3008/rawsql-ts/commit/c2f3458ea4b4d3ce580942b508cd9f6265a8bc23) Thanks [@mk3008](https://github.com/mk3008)! - Add reusable query-structure analysis, column lineage, and bounded fixture extraction in the investigation engine within the rawsql-ts monorepo; SQL usage scans can be confined to a workspace-relative directory without QuerySpec metadata, and browser bundling correctly omits type-only runtime exports.

- [#960](https://github.com/mk3008/rawsql-ts/pull/960) [`99d0050`](https://github.com/mk3008/rawsql-ts/commit/99d0050bae48e22ec4522d306dd5c5e1f89b4de9) Thanks [@mk3008](https://github.com/mk3008)! - Reduce redundant formatter work when collecting SQL parameters while preserving formatted SQL and parameter result compatibility, including ordering, indexes, names, conflicts, and original placeholder spelling.

- [#960](https://github.com/mk3008/rawsql-ts/pull/960) [`99d0050`](https://github.com/mk3008/rawsql-ts/commit/99d0050bae48e22ec4522d306dd5c5e1f89b4de9) Thanks [@mk3008](https://github.com/mk3008)! - Reduce avoidable SQL rendering traversal work while preserving existing formatted SQL and comment layout.

- [#970](https://github.com/mk3008/rawsql-ts/pull/970) [`d7e02be`](https://github.com/mk3008/rawsql-ts/commit/d7e02be4fbe81b2df6bb0d55064ad30ef6d91e65) Thanks [@mk3008](https://github.com/mk3008)! - Keep EXISTS, NOT EXISTS, IN, and NOT IN query-scope selectors stable when their predicates have boolean siblings.

## 0.30.1

### Patch Changes

- [#956](https://github.com/mk3008/rawsql-ts/pull/956) [`c38ae3d`](https://github.com/mk3008/rawsql-ts/commit/c38ae3d4c4e02da862c930a543d34892e5d50942) Thanks [@mk3008](https://github.com/mk3008)! - Add debug-probe SQL output for JOIN-equivalence predicate investigation and allow LEFT JOIN preserved-side predicates to probe nullable-side inputs.

## 0.30.0

### Minor Changes

- [#953](https://github.com/mk3008/rawsql-ts/pull/953) [`89c07fe`](https://github.com/mk3008/rawsql-ts/commit/89c07fea40074c0dff1fd3dd3c32d6f5aeb8d3a5) Thanks [@mk3008](https://github.com/mk3008)! - Add probe target metadata to predicate reachability analysis results for count and sample investigation workflows.

- [#952](https://github.com/mk3008/rawsql-ts/pull/952) [`6c1b968`](https://github.com/mk3008/rawsql-ts/commit/6c1b968047fe50b504f382c3337d2f6591323ca5) Thanks [@mk3008](https://github.com/mk3008)! - Add a predicate reachability analysis API for debug-only JOIN equivalence diagnostics without rewriting SQL.

### Patch Changes

- [#951](https://github.com/mk3008/rawsql-ts/pull/951) [`21868da`](https://github.com/mk3008/rawsql-ts/commit/21868da2852d06999334eda58eb0327ad98d4426) Thanks [@mk3008](https://github.com/mk3008)! - Move safe static predicates recursively through direct upstream query outputs while preserving OUTER JOIN nullable-side boundaries.

## 0.29.0

### Minor Changes

- [#946](https://github.com/mk3008/rawsql-ts/pull/946) [`83598b3`](https://github.com/mk3008/rawsql-ts/commit/83598b3937703d7a0b7bbc40e0d70f0ee74422c1) Thanks [@mk3008](https://github.com/mk3008)! - Add condition optimization diagnostics for joined source filter probe candidates without adding a source-input SQL rewrite.

### Patch Changes

- [#945](https://github.com/mk3008/rawsql-ts/pull/945) [`0dcfe59`](https://github.com/mk3008/rawsql-ts/commit/0dcfe59a5426de84b5bc80e3f5beb930e83355e2) Thanks [@mk3008](https://github.com/mk3008)! - Improve safe condition placement for base-table INNER JOIN predicates and keep joined-source predicates behind later RIGHT/FULL JOIN nullable boundaries.

- [#948](https://github.com/mk3008/rawsql-ts/pull/948) [`439c406`](https://github.com/mk3008/rawsql-ts/commit/439c4060e40391c00fee453521b0c80d03ea11e5) Thanks [@mk3008](https://github.com/mk3008)! - Deduplicate identical top-level AND conditions when condition optimization moves a predicate into a WHERE or JOIN ON clause that already contains the same predicate.

- [#949](https://github.com/mk3008/rawsql-ts/pull/949) [`f485ef5`](https://github.com/mk3008/rawsql-ts/commit/f485ef5ef1c3de27f3e8c4f0b9fa7b0f37637207) Thanks [@mk3008](https://github.com/mk3008)! - Run condition deduplication as a standalone condition optimization phase so identical top-level AND predicates can be removed even when no condition placement move occurs.

- [#947](https://github.com/mk3008/rawsql-ts/pull/947) [`992fa01`](https://github.com/mk3008/rawsql-ts/commit/992fa01b4d6c4e75e63f5a2091fa265867cd3c58) Thanks [@mk3008](https://github.com/mk3008)! - Improve safe condition placement through wildcard CTE and derived-table outputs when the referenced column maps to a single upstream source column, while keeping schema-unknown wildcard UNION ordinals on the safe skip path.

## 0.28.0

### Minor Changes

- [#943](https://github.com/mk3008/rawsql-ts/pull/943) [`dce9bfc`](https://github.com/mk3008/rawsql-ts/commit/dce9bfc4ca88a605aab886ba9697b93f1d9431f0) Thanks [@mk3008](https://github.com/mk3008)! - Add `skipDisposition` metadata to condition optimization skipped items so callers can distinguish blocked, unchanged, and ignored skips without parsing reason strings.

  SSSQL optional branch refresh now avoids treating duplicate parameters across UNION branches as a global refresh failure, keeping duplicate local branches unchanged while allowing unrelated branches to be classified independently.

  API output shape review: kept `result.sql` and the existing `applied`/`skipped`/`warnings`/`errors` result shape for compatibility, and added structured skipped-item metadata for downstream processing.

## 0.27.0

### Minor Changes

- [#937](https://github.com/mk3008/rawsql-ts/pull/937) [`61c207a`](https://github.com/mk3008/rawsql-ts/commit/61c207ae364529ab7874107693e935f40b3a9fb7) Thanks [@mk3008](https://github.com/mk3008)! - API output shape review: add optimized `query` model output and caller-controlled SQL formatting options to condition optimization transformers while preserving existing `result.sql` compatibility.

### Patch Changes

- [#941](https://github.com/mk3008/rawsql-ts/pull/941) [`543baf8`](https://github.com/mk3008/rawsql-ts/commit/543baf86ca0b729b4e6edd83aa55e7efc842bae5) Thanks [@mk3008](https://github.com/mk3008)! - Move safe whole `BETWEEN` and `OR` predicates during condition placement when all referenced columns resolve to the same upstream query block.

- [#940](https://github.com/mk3008/rawsql-ts/pull/940) [`02a6a32`](https://github.com/mk3008/rawsql-ts/commit/02a6a3252e30f5febf315e4fd7dccd97272f206d) Thanks [@mk3008](https://github.com/mk3008)! - Allow condition placement to move safe predicates through ordinary DISTINCT outputs while keeping DISTINCT ON blocked.

- [#938](https://github.com/mk3008/rawsql-ts/pull/938) [`4ea3663`](https://github.com/mk3008/rawsql-ts/commit/4ea366342e18e4b05e2836049fc1908a11ac81f3) Thanks [@mk3008](https://github.com/mk3008)! - Allow condition optimization to move safe GROUP BY key predicates into grouped CTEs and derived tables while keeping aggregate-result predicates outside the pre-aggregation WHERE clause. Predicate placement now also reuses select-output wildcard inference so single-source wildcard wrapper queries can receive predicates without crossing aggregate boundaries, and safe UNION/UNION ALL predicates are distributed to every branch by output column position, including safe branch-local upstream CTEs.

## 0.26.1

### Patch Changes

- [#933](https://github.com/mk3008/rawsql-ts/pull/933) [`687a45f`](https://github.com/mk3008/rawsql-ts/commit/687a45f24d77f6d56811368680158ac23c757be0) Thanks [@mk3008](https://github.com/mk3008)! - Fix SSSQL scalar optional condition refresh so primary-source filters can move safely through roots that contain left joins, sources made nullable by later RIGHT/FULL joins stay in place, and SQL comments are preserved in optimized output.

- [#934](https://github.com/mk3008/rawsql-ts/pull/934) [`4294171`](https://github.com/mk3008/rawsql-ts/commit/4294171b01352524c6ea2289f17e5b072874157d) Thanks [@mk3008](https://github.com/mk3008)! - Add safe-only static predicate placement APIs and integrate static predicate movement as the third condition optimization phase after SSSQL optional branches and parameter condition placement.

## 0.26.0

### Minor Changes

- [#931](https://github.com/mk3008/rawsql-ts/pull/931) [`1ec9228`](https://github.com/mk3008/rawsql-ts/commit/1ec92287bc7f92f97f07c7fa26a427407ee0eeb5) Thanks [@mk3008](https://github.com/mk3008)! - Add `planConditionOptimization` and `optimizeConditions` as safe-only wrapper APIs that run SSSQL optional condition handling before ordinary parameter condition placement and return unified phase metadata.

- [#930](https://github.com/mk3008/rawsql-ts/pull/930) [`15b1a65`](https://github.com/mk3008/rawsql-ts/commit/15b1a656f9cde6f88c55683b83280eff0ac31b3e) Thanks [@mk3008](https://github.com/mk3008)! - Add safe-only parameter condition placement planning for ordinary parameterized predicates, returning optimized SQL plus applied and skipped move metadata without filesystem or database access.

## 0.25.0

### Minor Changes

- [#923](https://github.com/mk3008/rawsql-ts/pull/923) [`255d949`](https://github.com/mk3008/rawsql-ts/commit/255d949c9c998a565e36f1f4147e105179736a74) Thanks [@mk3008](https://github.com/mk3008)! - Add a generic AST comment attachment extraction API for comment text, source order, conservative placement, and optional target nodes.

- [#919](https://github.com/mk3008/rawsql-ts/pull/919) [`60af5e2`](https://github.com/mk3008/rawsql-ts/commit/60af5e22d022a365c85b829a1a8e5ad95d1aa58a) Thanks [@mk3008](https://github.com/mk3008)! - Add `ClauseScopedColumnReferenceCollector` for collecting column references grouped by root `SimpleSelectQuery` clause, including SELECT, WHERE, JOIN conditions, GROUP BY, HAVING, ORDER BY, WINDOW, and row-limiting clauses.

- [#921](https://github.com/mk3008/rawsql-ts/pull/921) [`befec3f`](https://github.com/mk3008/rawsql-ts/commit/befec3f40ef2d11b2cb4b25ad908431b59475410) Thanks [@mk3008](https://github.com/mk3008)! - Add `NamedQueryDefinitionExtractor` for stable DTO-style extraction of CTE definitions from `WITH` clauses.

- [#922](https://github.com/mk3008/rawsql-ts/pull/922) [`7773bf5`](https://github.com/mk3008/rawsql-ts/commit/7773bf5bee8a956be4d137f77e0b8b040b496cd3) Thanks [@mk3008](https://github.com/mk3008)! - Add `WildcardColumnInferenceCollector` for metadata-only inference of required wildcard output columns from downstream CTE and derived-table references, including clause-scoped requirement details and conservative unresolved states for ambiguous ownership.

### Patch Changes

- [#903](https://github.com/mk3008/rawsql-ts/pull/903) [`138b849`](https://github.com/mk3008/rawsql-ts/commit/138b849abd0fb7de4818dc35dd4b9eb29be8336f) Thanks [@mk3008](https://github.com/mk3008)! - Parse PostgreSQL quantified comparisons such as `= ANY (SELECT ...)`, `= SOME (SELECT ...)`, and `<> ALL (SELECT ...)` while preserving existing array-style forms like `= ANY (:ids)`.

- [#904](https://github.com/mk3008/rawsql-ts/pull/904) [`11dc24f`](https://github.com/mk3008/rawsql-ts/commit/11dc24f3c43c1d79463aa22b56f163942e2c329e) Thanks [@mk3008](https://github.com/mk3008)! - Preserve duplicate output column names when `SelectValueCollector` expands wildcard select items across sources.

- [#912](https://github.com/mk3008/rawsql-ts/pull/912) [`25ef1ef`](https://github.com/mk3008/rawsql-ts/commit/25ef1ef9f55992357654ca4ac489198dcbd5e67f) Thanks [@mk3008](https://github.com/mk3008)! - Add `SelectBodyExtractor` for wrapper statements that contain an embedded SELECT body. It supports CREATE TABLE AS SELECT, CREATE VIEW AS SELECT, CREATE MATERIALIZED VIEW AS SELECT, and INSERT SELECT, and returns explicit unsupported results when no SELECT body is available.

- [#910](https://github.com/mk3008/rawsql-ts/pull/910) [`df99afb`](https://github.com/mk3008/rawsql-ts/commit/df99afb2ef8c3200a84cbc2d469b5d8d36444ee0) Thanks [@mk3008](https://github.com/mk3008)! - Add `SelectOutputCollector` for SELECT output analysis that preserves duplicate output names and exposes a stable `outputIndex` for each returned output position after supported wildcard expansion.

- [#911](https://github.com/mk3008/rawsql-ts/pull/911) [`44bb110`](https://github.com/mk3008/rawsql-ts/commit/44bb110d2021ecad340fc3e39b584b69587f7edc) Thanks [@mk3008](https://github.com/mk3008)! - Include source metadata on `SelectOutputCollector` entries when SQL structure can safely identify the selected source. Wildcard expansion and uniquely matched qualified column references now report `sourceAlias`, `sourceName`, and `sourceColumnName`, while unavailable or unsafe-to-infer metadata is represented as `null`.

- [#909](https://github.com/mk3008/rawsql-ts/pull/909) [`f0f10bb`](https://github.com/mk3008/rawsql-ts/commit/f0f10bbe9acda937a4aca7bdc8cc29720e07bdb0) Thanks [@mk3008](https://github.com/mk3008)! - Expand CTE and derived-table wildcard SELECT outputs from SQL syntax when the selected source exposes explicit columns. This preserves wildcard output order, keeps duplicate output names as separate SELECT positions, and avoids requiring a table resolver for syntax-derived CTE or subquery columns.

## 0.24.4

### Patch Changes

- [#890](https://github.com/mk3008/rawsql-ts/pull/890) [`acc425a`](https://github.com/mk3008/rawsql-ts/commit/acc425a314fb35b5d82d3fa89aa249ff2ff514cf) Thanks [@mk3008](https://github.com/mk3008)! - Add `columnAliasStyle` to control whether select-list aliases print with an explicit `AS` keyword. The new option accepts `"explicit"` and `"omit"` while preserving compatibility with the legacy `"as"` and `"implicit"` values, and the formatter keeps `AS` when comments are attached to that keyword so comment output remains safe.

- [#890](https://github.com/mk3008/rawsql-ts/pull/890) [`acc425a`](https://github.com/mk3008/rawsql-ts/commit/acc425a314fb35b5d82d3fa89aa249ff2ff514cf) Thanks [@mk3008](https://github.com/mk3008)! - Add `inOneLine` to keep `IN` value lists compact until `oneLineMaxLength` forces expansion. When the width guard is exceeded, the formatter now falls back to a vertical list layout with comma-prefixed continuation rows.

- [#890](https://github.com/mk3008/rawsql-ts/pull/890) [`acc425a`](https://github.com/mk3008/rawsql-ts/commit/acc425a314fb35b5d82d3fa89aa249ff2ff514cf) Thanks [@mk3008](https://github.com/mk3008)! - Add `newline: "space"` as a named formatter option and restore the demo `OneLiner` style preset to produce fully single-line SQL by disabling structural breaks and comment export.

- [#897](https://github.com/mk3008/rawsql-ts/pull/897) [`a15fc10`](https://github.com/mk3008/rawsql-ts/commit/a15fc10b141c3f1b1f5809a75b34200c815e3bb6) Thanks [@mk3008](https://github.com/mk3008)! - Add `parameterStyle: "original"` so formatting parsed SQL can preserve the input parameter placeholder spelling, including `:name`, `@name`, `$1`, `?`, and `${name}` forms.

- [#890](https://github.com/mk3008/rawsql-ts/pull/890) [`6a378fc`](https://github.com/mk3008/rawsql-ts/commit/6a378fcd0b3d4a1a22e7b4223f421beb43101fb9) Thanks [@mk3008](https://github.com/mk3008)! - Improve SQL formatter safety for comments, explicit ordering, and optional keyword controls. Smart comments now fall back to block comments when one-line formatting cannot preserve a safe line break, commented CTEs no longer lose comments in `cte-oneline` mode, top-level header comments remain on separate lines before `WITH`, and `orderByDefaultDirectionStyle: "explicit"` now adds `ASC` to `ORDER BY` items that omit a direction. `sourceAliasStyle` now accepts the aligned values `"omit"` and `"explicit"` while preserving compatibility with the legacy `"implicit"` and `"as"` values. Demo style JSON now normalizes legacy `exportComment: true` / `false` to `"full"` / `"none"`, `keywordCase: "preserve"` to `"none"`, and `joinOnBreak: "after"` to `"none"` so existing saved styles continue to load while the GUI presents canonical choices.

## 0.24.3

### Patch Changes

- [#884](https://github.com/mk3008/rawsql-ts/pull/884) [`767e9be`](https://github.com/mk3008/rawsql-ts/commit/767e9beb2c0debcdd432b9fbb38db7259b8e54d3) Thanks [@mk3008](https://github.com/mk3008)! - Fix SQL formatter comment handling for comma-prefixed expressions, LIMIT/OFFSET values, function arguments, and parenthesized predicates. Comments are no longer duplicated around function arguments, ORDER BY/GROUP BY items, and parenthesized WHERE predicates, comments after HAVING/JOIN ON/LIMIT/OFFSET keywords are preserved, commented function arguments expand to a readable multiline layout, comments after AND/OR operators indent the following predicate, and comments after list commas now use readable before-comma and after-comma layouts for SELECT, ORDER BY, and GROUP BY items.

- [#887](https://github.com/mk3008/rawsql-ts/pull/887) [`53387e3`](https://github.com/mk3008/rawsql-ts/commit/53387e3603ae98ef8396c322ad8fe69913bd5775) Thanks [@mk3008](https://github.com/mk3008)! - Preserve comments attached to ORDER BY direction and NULLS modifiers next to the rendered order expression.
  Keep comments between CASE and the first WHEN inside the CASE expression instead of moving them outside the CASE item.

## 0.24.2

### Patch Changes

- [#875](https://github.com/mk3008/rawsql-ts/pull/875) [`a11cd0b`](https://github.com/mk3008/rawsql-ts/commit/a11cd0bc15e80c46ee789354e720da39c0c7dc2e) Thanks [@mk3008](https://github.com/mk3008)! - Add the `oneLineMaxLength` formatter option. When enabled, opt-in one-line constructs such as parentheses, CASE expressions, JOIN conditions, subqueries, and `cte-oneline` CTE entries stay compact only while their rendered candidate fits within the configured width; longer candidates fall back to the normal multiline formatter.

  Also add JOIN condition layout controls: `joinOnBreak: "before"` can place `ON` on its own indented line, and `joinConditionContinuationIndent` can indent wrapped `AND` / `OR` predicates inside `JOIN ... ON` conditions.

## 0.24.1

### Patch Changes

- [#868](https://github.com/mk3008/rawsql-ts/pull/868) [`7e5b487`](https://github.com/mk3008/rawsql-ts/commit/7e5b487716c64575df19706d04994085133ed944) Thanks [@mk3008](https://github.com/mk3008)! - Fix PostgreSQL empty array constructor parsing inside function arguments so `array[]::text[]` formats as an array cast instead of a quoted identifier cast.

  Add `sourceAliasStyle: "implicit"` formatting support so callers can avoid inserting optional `AS` keywords for `FROM`/`JOIN` source aliases when they need token-stable formatting.

  Add `orderByDefaultDirectionStyle: "explicit"` formatting support so callers can preserve explicit `ASC` directions during token-stable formatting.

## 0.24.0

### Minor Changes

- [#865](https://github.com/mk3008/rawsql-ts/pull/865) [`9015a07`](https://github.com/mk3008/rawsql-ts/commit/9015a07e1b0439b33acabf88ee70d7aabe232877) Thanks [@mk3008](https://github.com/mk3008)! - Add parser and formatter support for PostgreSQL 16 SQL/JSON predicates and constructor argument syntax.

- [#865](https://github.com/mk3008/rawsql-ts/pull/865) [`2e96245`](https://github.com/mk3008/rawsql-ts/commit/2e96245225bb14e5bcec65ae142de877c2494814) Thanks [@mk3008](https://github.com/mk3008)! - Add parser and formatter support for PostgreSQL 18 `RETURNING WITH (OLD AS ..., NEW AS ...)` aliases.

- [#865](https://github.com/mk3008/rawsql-ts/pull/865) [`acc43be`](https://github.com/mk3008/rawsql-ts/commit/acc43bef9c028094859daa1e7c330b128f071a5b) Thanks [@mk3008](https://github.com/mk3008)! - Add parser and formatter support for PostgreSQL 19 query syntax, including `INSERT ... ON CONFLICT DO SELECT`, `INSERT ... ON CONFLICT DO UPDATE`, `GROUP BY ALL`, and window function `IGNORE NULLS` / `RESPECT NULLS` clauses.

### Patch Changes

- [#865](https://github.com/mk3008/rawsql-ts/pull/865) [`bc7b439`](https://github.com/mk3008/rawsql-ts/commit/bc7b4398b1dc59cca12e6e5789dc3daa42ab4476) Thanks [@mk3008](https://github.com/mk3008)! - Add regression coverage for PostgreSQL 17 `MERGE` extensions, including `WHEN NOT MATCHED BY SOURCE` with `MERGE RETURNING merge_action()`.

## 0.23.1

### Patch Changes

- [#861](https://github.com/mk3008/rawsql-ts/pull/861) [`426d96b`](https://github.com/mk3008/rawsql-ts/commit/426d96ba06177ad948e4ac3ad373faed3357341c) Thanks [@mk3008](https://github.com/mk3008)! - Fix SSSQL optional-condition planning for queries with CTE-local WHERE clauses and casted null guards.

  The SSSQL planner now inserts new root-query optional filters into the root WHERE clause instead of the first WHERE found inside a CTE. Optional-condition recognition also supports null guards written as `:param::type IS NULL` and `CAST(:param AS type) IS NULL`, including multi-predicate branches that use the same parameter.

- [#862](https://github.com/mk3008/rawsql-ts/pull/862) [`72aebc0`](https://github.com/mk3008/rawsql-ts/commit/72aebc0fc8739a7d9233efa08178c63161e7a215) Thanks [@mk3008](https://github.com/mk3008)! - Keep SSSQL refresh and scaffold planning idempotent when optional branches already use casted null guards.

  The SSSQL planner no longer adds a duplicate scalar branch when an equivalent branch already exists with a casted null guard. Refresh planning also keeps existing parameter-named branches in place when the caller does not provide a resolvable physical target name.

## 0.23.0

### Minor Changes

- [#856](https://github.com/mk3008/rawsql-ts/pull/856) [`4698a87`](https://github.com/mk3008/rawsql-ts/commit/4698a87e9a73f8d6b87b0545cb0a740246f7d457) Thanks [@mk3008](https://github.com/mk3008)! - Add `identifierEscapeTarget: "minimal"` to `SqlFormatter` so identifier quotes are removed only when the bare identifier is syntactically valid and semantically safe. The escape symbol remains controlled separately by `identifierEscape` (`quote`, `backtick`, `bracket`, or explicit delimiters). Reserved words, SQL special value expressions such as `current_user` and `current_timestamp`, mixed-case names, and identifiers containing spaces or punctuation remain escaped. Bare SQL special value expressions stay unquoted, while qualified references such as `table.current_user` can still be parsed as column references.

## 0.22.0

### Minor Changes

- [#853](https://github.com/mk3008/rawsql-ts/pull/853) [`95cf764`](https://github.com/mk3008/rawsql-ts/commit/95cf764a6ed70ec158f594f023354bfc9bc81110) Thanks [@mk3008](https://github.com/mk3008)! - Add SSSQL rewrite plan APIs on `SSSQLFilterBuilder` so callers can inspect scaffold, refresh, and remove rewrites before applying them. Plans include rewritten SQL, edit spans, safety metadata, warnings, and errors. Scalar add and remove plans can now return minimal span-based edits when the change can be proven target-local, while unsupported cases fall back to conservative full-reformat warnings.

## 0.21.1

### Patch Changes

- [#850](https://github.com/mk3008/rawsql-ts/pull/850) [`93d3359`](https://github.com/mk3008/rawsql-ts/commit/93d3359f40300c086c4883c33636c39a7c98a7d0) Thanks [@mk3008](https://github.com/mk3008)! - Expose source range metadata for supported optional condition branches so downstream tools can generate runtime pruning metadata without reparsing SQL.

## 0.21.0

### Minor Changes

- [#808](https://github.com/mk3008/rawsql-ts/pull/808) [`167a557`](https://github.com/mk3008/rawsql-ts/commit/167a55772977da9b4b0a7f75afca37d972aed779) Thanks [@mk3008](https://github.com/mk3008)! - Export rawsql-ts tokenizer metadata and add an opt-in `ztd query lint --rules leading-comma` SQL style rule that reports multiline trailing commas without rewriting SQL comments.

- [#836](https://github.com/mk3008/rawsql-ts/pull/836) [`8d82bdf`](https://github.com/mk3008/rawsql-ts/commit/8d82bdfb00d3c18c2b188ee17130879f6aabc63b) Thanks [@mk3008](https://github.com/mk3008)! - Remove SQL-result JSON shaping APIs from core.

  `PostgresJsonQueryBuilder`, JSON mapping converters, JSON schema validation helpers, and `DynamicQueryBuilder` JSON serialization options have been removed. Keep executed SQL as ordinary row/column SQL and build response shape with generated AOT mappers so reviewed SQL and executed SQL remain debuggable.

### Patch Changes

- [#824](https://github.com/mk3008/rawsql-ts/pull/824) [`21bce06`](https://github.com/mk3008/rawsql-ts/commit/21bce0606888748b9c584c2a597f520f4d25602a) Thanks [@mk3008](https://github.com/mk3008)! - Avoid eager SQL formatter initialization when loading the package root so Node 20 CLI help paths can import rawsql-ts without triggering a circular initialization error.

## 0.20.0

### Minor Changes

- [#773](https://github.com/mk3008/rawsql-ts/pull/773) [`e9e425f`](https://github.com/mk3008/rawsql-ts/commit/e9e425f77b51402fcca03393305ac36bc99d7576) Thanks [@mk3008](https://github.com/mk3008)! - Improve SSSQL `refresh` so correlated `EXISTS` / `NOT EXISTS` branches can be safely re-anchored after query structure changes.

  `rawsql-ts` now relocates correlated optional branches by inferring a single anchor from outer references, rebases aliases when moving branches across query scopes, and fails fast when anchor inference is missing or ambiguous.

  `@rawsql-ts/ztd-cli` adds regression coverage for correlated `refresh` round-trips and `remove --all` interoperability so SQL-first optional branch maintenance stays deterministic after scaffolding.

- [#765](https://github.com/mk3008/rawsql-ts/pull/765) [`6a1cb41`](https://github.com/mk3008/rawsql-ts/commit/6a1cb415366f3b8c0650f1caac67d9235ed1a130) Thanks [@mk3008](https://github.com/mk3008)! - Expand SSSQL authoring and inspection across the core library and `ztd-cli`.

  `ztd query sssql` now supports `list`, `remove`, `remove --all`, richer scalar operators, and structured `EXISTS` / `NOT EXISTS` scaffold input with preview-friendly rewrite flows. The CLI also fails fast when a rewrite would drop existing SQL comments.

  `rawsql-ts` now exposes the branch metadata and removal helpers needed to inspect, remove, and bulk-remove recognized SSSQL branches while keeping runtime pruning explicit through `optionalConditionParameters`.

## 0.19.0

### Minor Changes

- [#752](https://github.com/mk3008/rawsql-ts/pull/752) [`6bf1fcc`](https://github.com/mk3008/rawsql-ts/commit/6bf1fccfcf3cdce4b74cc42ef3d086c54defb54b) Thanks [@mk3008](https://github.com/mk3008)! - Add `ztd feature query scaffold` for creating child query boundaries under an existing boundary without rewriting the parent boundary.

  Promote `--scope-dir` as the primary `ztd query uses` narrowing flag while keeping `--specs-dir` as a deprecated compatibility alias.

  Support `MERGE ... RETURNING` as a writable CTE output shape in `rawsql-ts` so downstream SELECT and CTE analysis can resolve returned columns consistently across supported DML forms.

## 0.18.0

### Minor Changes

- [#679](https://github.com/mk3008/rawsql-ts/pull/679) [`be9b689`](https://github.com/mk3008/rawsql-ts/commit/be9b6893ff42f783f9cb52f1b8cd9cdc6c120e23) Thanks [@mk3008](https://github.com/mk3008)! - Add SSSQL scaffold and refresh commands, and change `DynamicQueryBuilder` so legacy runtime filter predicates fail fast instead of being injected at runtime. Runtime optional-condition pruning, sort, and paging remain supported.

## 0.17.0

### Minor Changes

- [#550](https://github.com/mk3008/rawsql-ts/pull/550) [`b56a3fa`](https://github.com/mk3008/rawsql-ts/commit/b56a3fa82763c4120f73b2cec9f295c55c951609) Thanks [@mk3008](https://github.com/mk3008)! - Add an MVP optional-condition pruning pass for truthful SSSQL-style `WHERE` branches, with explicit opt-in parameter targeting and `null`/`undefined` treated as absent-equivalent for those targets.

## 0.16.1

### Patch Changes

- [#449](https://github.com/mk3008/rawsql-ts/pull/449) [`e960404`](https://github.com/mk3008/rawsql-ts/commit/e96040413ce357c0c86fe87f886b9d8cce6cb44e) Thanks [@mk3008](https://github.com/mk3008)! - Add parser and formatter support for Postgres `COMMENT ON TABLE/COLUMN` statements.
  - add `CommentOnStatement` and `CommentOnParser`
  - route `COMMENT ON TABLE/COLUMN` in `SqlParser`
  - render `CommentOnStatement` via `SqlFormatter` with identifier escaping
  - add parser and formatter tests for `COMMENT ON` statements

## 0.16.0

### Minor Changes

- [#400](https://github.com/mk3008/rawsql-ts/pull/400) [`1ad78c5`](https://github.com/mk3008/rawsql-ts/commit/1ad78c5430b2ac24e0fb8fe6fb6ecf913e9b9e54) Thanks [@mk3008](https://github.com/mk3008)! - Add includeColumns/excludeColumns to DynamicQueryBuilder, expand tests, and document how to control the final projection.

### Patch Changes

- [`857a3c3`](https://github.com/mk3008/rawsql-ts/commit/857a3c3f21e32610024aa51f636841f9ff9e4ce4) Thanks [@mk3008](https://github.com/mk3008)! - Allow the CreateTable parser to accept `CREATE TEMP TABLE` as a synonym for `CREATE TEMPORARY TABLE` and to retain `ON COMMIT {PRESERVE ROWS | DELETE ROWS | DROP}` options when handling PostgreSQL-style statements.

- [#411](https://github.com/mk3008/rawsql-ts/pull/411) [`84ec3a0`](https://github.com/mk3008/rawsql-ts/commit/84ec3a0c5f3e16463c1eee532fc9570bf1bcff93) Thanks [@mk3008](https://github.com/mk3008)! - Document that the CLI templates treat ztd/ddl as the only authoritative source, keep optional references purely informational, and ship the mapper/writer sample with its supporting tests.

- [#416](https://github.com/mk3008/rawsql-ts/pull/416) [`2361f3c`](https://github.com/mk3008/rawsql-ts/commit/2361f3cbdf7589984bbbe7779ffb5d8129ff3804) Thanks [@mk3008](https://github.com/mk3008)! - Pin lodash consumers to 4.17.23 to resolve GHSA-xxjr-mmjv-4gpg.

- [#402](https://github.com/mk3008/rawsql-ts/pull/402) [`fc7a80e`](https://github.com/mk3008/rawsql-ts/commit/fc7a80e237850dc3c5f06dd7c8ad5472af1e3dc8) Thanks [@mk3008](https://github.com/mk3008)! - Ensure serial/serial8 pseudo-types are normalized before casts and that columns without explicit defaults get a deterministic `row_number() over ()` expression so RETURNING clauses work when the column is omitted.

- [#417](https://github.com/mk3008/rawsql-ts/pull/417) [`f957e21`](https://github.com/mk3008/rawsql-ts/commit/f957e219ab5f1f27df2bc771fc25032ccf35f226) Thanks [@mk3008](https://github.com/mk3008)! - Handle Postgres table functions (e.g. unnest) that declare WITH ORDINALITY when appearing in FROM sources so the parser, AST, formatter, and docs all expose the flag.

## 0.15.1

### Patch Changes

- Pin lodash consumers to 4.17.23 to resolve GHSA-xxjr-mmjv-4gpg.

## 0.15.0

### Patch Changes

- [#393](https://github.com/mk3008/rawsql-ts/pull/393) [`ee41f6d`](https://github.com/mk3008/rawsql-ts/commit/ee41f6d270c8174f0c6128ece3f3abd55a726f3d) Thanks [@mk3008](https://github.com/mk3008)! - Document the DynamicQueryBuilder pruning options and stabilize the accompanying optimizer tests with formatter-agnostic assertions.

- [#390](https://github.com/mk3008/rawsql-ts/pull/390) [`45c55bd`](https://github.com/mk3008/rawsql-ts/commit/45c55bd58f0e1b969ce7bcc6cc35d53d2248ebdd) Thanks [@mk3008](https://github.com/mk3008)! - - Hardened the DynamicQueryBuilder test suite by matching specific named parameters, ORDER BY direction, and EXISTS/NOT EXISTS clause structures so the assertions remain stable regardless of formatter or error-message changes.

- [#385](https://github.com/mk3008/rawsql-ts/pull/385) [`efc6e3f`](https://github.com/mk3008/rawsql-ts/commit/efc6e3fd2c1a9dec3bc54ed446101ed53191fea3) Thanks [@mk3008](https://github.com/mk3008)! - ### Normalize ZTD fixture casts
  - Fixture casts now translate Postgres serial pseudo-types (serial, bigserial, smallserial, etc.) into their real integer targets, so generated SQL never attempts to cast into invalid pseudo-types.

## 0.14.4

## 0.14.3

### Patch Changes

- [#377](https://github.com/mk3008/rawsql-ts/pull/377) [`1cfcc2a`](https://github.com/mk3008/rawsql-ts/commit/1cfcc2ab7502b9f01f4ba53d8e8540b8ca40e3d7) Thanks [@mk3008](https://github.com/mk3008)! - Fix fixture rewriting for self-joins by handling repeated table sources.

## 0.14.2

## 0.14.1

## 0.14.0

### Minor Changes

- [#348](https://github.com/mk3008/rawsql-ts/pull/348) [`963a1d1`](https://github.com/mk3008/rawsql-ts/commit/963a1d141612b981a344858fe9b1a2888a28f049) Thanks [@mk3008](https://github.com/mk3008)! - Expose VACUUM/REINDEX/CLUSTER/CHECKPOINT AST nodes so the testkit can parse dangerous maintenance commands before executing them.

- [#333](https://github.com/mk3008/rawsql-ts/pull/333) [`07735e5`](https://github.com/mk3008/rawsql-ts/commit/07735e5937fe7d78cffab9d47c213d78fcf24a0c) Thanks [@mk3008](https://github.com/mk3008)! - `SqlParser` (and the formatter) now understand `CREATE SCHEMA` and `DROP SCHEMA` statements, so schema DDL can be parsed/formatted just like other DDL types.

- [#316](https://github.com/mk3008/rawsql-ts/pull/316) [`e8c7eed`](https://github.com/mk3008/rawsql-ts/commit/e8c7eedc454ee11205c5a117d7bf70a2dfdcc4f5) Thanks [@mk3008](https://github.com/mk3008)! - Fix DDL fixture generation to honor column defaults defined via ALTER TABLE.

  Column defaults set with `ALTER TABLE ... ALTER COLUMN ... SET DEFAULT ...` are now applied when deriving fixtures from DDL.
  Defaults added outside `CREATE TABLE`, including sequence-backed values like `nextval(...)` and non-sequence defaults such as `now()`, are correctly reflected in column metadata and used for omitted INSERT values.

- [#314](https://github.com/mk3008/rawsql-ts/pull/314) [`e8f025a`](https://github.com/mk3008/rawsql-ts/commit/e8f025afc95004966d0a5f89f5d167bc77ffbeec) Thanks [@mk3008](https://github.com/mk3008)! - Fixed incorrect tokenization of Postgres-style positional parameters (`$1, $2`).

  The SQL Server MONEY literal detector mistakenly treated the comma after `$1` as part of a numeric literal.
  MONEY detection is now limited to cases where `,` or `.` is followed by a digit, allowing `$1, $2` to be tokenized correctly as parameter + comma + parameter.

  Added regression tests for positional parameters in the parser and token readers.

### Patch Changes

- [#348](https://github.com/mk3008/rawsql-ts/pull/348) [`e3c97e4`](https://github.com/mk3008/rawsql-ts/commit/e3c97e44ce38e12a21a2a777ea504fd142738037) Thanks [@mk3008](https://github.com/mk3008)! - This change introduces better typing for keyword comments (legacy vs positioned) across the command, explain, order-by, select, and using parsers so the scheduler can retain comment metadata during DDL/SQL rewrites.

- [#348](https://github.com/mk3008/rawsql-ts/pull/348) [`f73ed38`](https://github.com/mk3008/rawsql-ts/commit/f73ed380e888477789efbf27417d8d3451093218) Thanks [@mk3008](https://github.com/mk3008)! - - Add parser regression tests for `CREATE INDEX CONCURRENTLY` and `DROP INDEX CONCURRENTLY` so the core grammar keeps producing AST nodes that downstream guards can inspect for dangerous DDL.

- [#361](https://github.com/mk3008/rawsql-ts/pull/361) [`7dde2ab`](https://github.com/mk3008/rawsql-ts/commit/7dde2ab139c9029eb4b87e521bc91cb881695791) Thanks [@mk3008](https://github.com/mk3008)! - RETURNING list indentation
  - RETURNING clause items now format on their own indented lines in multiline output, matching SELECT list layout.

- [#331](https://github.com/mk3008/rawsql-ts/pull/331) [`88a48d6`](https://github.com/mk3008/rawsql-ts/commit/88a48d63598f941aead4143c0ffeb05792e0af4e) Thanks [@mk3008](https://github.com/mk3008)! - Positional placeholders inside multi-row VALUES clauses are preserved instead of being reclassified as SQL Server MONEY literals so INSERT parsing works with repeated `$n` tokens.

- [#357](https://github.com/mk3008/rawsql-ts/pull/357) [`440133a`](https://github.com/mk3008/rawsql-ts/commit/440133ac48043af3da66cdfa73842a24c5142d84) Thanks [@mk3008](https://github.com/mk3008)! - Support writable CTE parsing
  - CTE bodies can now use INSERT, UPDATE, or DELETE statements with RETURNING.
  - Column and table collectors now reflect RETURNING outputs for writable CTEs.

- [#348](https://github.com/mk3008/rawsql-ts/pull/348) [`7ac3280`](https://github.com/mk3008/rawsql-ts/commit/7ac328069c5458abd68a5ae78e8b791984a23b57) Thanks [@mk3008](https://github.com/mk3008)! - Rename the benchmark workspace to `benchmarks/ztd-bench-vs-raw` and add the `pnpm ztd:bench:pg-testkit-mode` helper so the pg-testkit comparison runners keep using the right path.

## 0.13.3

## 0.13.2

### Patch Changes

- [#294](https://github.com/mk3008/rawsql-ts/pull/294) [`4e09e65`](https://github.com/mk3008/rawsql-ts/commit/4e09e65c6826c0116807f094f0793d4e96f1825f) Thanks [@mk3008](https://github.com/mk3008)! - Ensure published packages always include built `dist/` artifacts by building during the `prepack` lifecycle (and in the publish workflow). This fixes cases where `npx ztd init` fails with `MODULE_NOT_FOUND` due to missing compiled entrypoints.

## 0.13.1

### Patch Changes

- [`b01df7d`](https://github.com/mk3008/rawsql-ts/commit/b01df7dca83023e768c119162c8c5f39e39b74be) Thanks [@mk3008](https://github.com/mk3008)! - Patch release to address dependency security advisories by updating Prisma tooling and ESLint, and pinning patched transitive versions via pnpm overrides.

## 0.13.0

### Minor Changes

- Update ztd-cli and perform internal refactors and fixes across the workspace.

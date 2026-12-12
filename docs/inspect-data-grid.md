# Inspect Data Grid

`web/src/components/ui/data-grid.tsx` is the shared interactive table for business data. Use it for sortable, pageable datasets that need column visibility, selection, bulk actions, row actions, or expandable details. Keep `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, and `TableCell` for small purpose-built layouts that do not need grid behavior. Keep TanStack Virtual for high-cardinality views such as the shard and index explorers; do not replace virtualization with client-side pagination.

## Capabilities

- Stable row identity through `getRowId`.
- Per-column sorting with typed `sortValue` functions.
- Client-side pagination and configurable page sizes.
- Optional search through a feature-owned `searchable` predicate.
- Column visibility menu; columns default to visible unless `defaultVisible` is false.
- Optional row selection, page-level select-all, selected-row counts, and feature-owned bulk actions.
- Optional row action menus and expandable detail rows.
- Empty state, keyboard-operable buttons, checkbox semantics, and `aria-sort` state.

## Usage guidance

- Supply explicit `labels` from the active locale; do not hardcode visible strings in feature components.
- Use `sortValue` for the actual underlying value, not formatted display text.
- Provide stable, unique row IDs; never use the current page index as identity.
- Only enable selection when at least one meaningful bulk action exists.
- Put destructive actions behind `ConfirmDialog`; DataGrid does not silently confirm or execute destructive work.
- Keep feature-specific business logic, export formats, clipboard behavior, and permissions in the feature that supplies the actions.
- Do not use DataGrid for tens of thousands of rows without virtualization. Use the existing virtual table primitives for those screens.

## Current migrations

- Performance GC correlation: sorting, search, page sizing, column visibility, row selection, export selected, and copy-event row action.
- Offline Analysis GC pause events: sorting, search, page sizing, column visibility, selection, CSV export selected, and copy-event row action.
- Inspection history: sorting, search, page sizing, column visibility, selection, JSON export selected, expandable findings, and per-row expand/collapse action.

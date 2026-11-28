// Back office building blocks (DESIGN.md §9 Admin): the same tokens as the shop, flatter — panels
// use shadow-sm with no lift and no md/lg shadows, tables sit on `cloud` with `line` row rules and
// 48px rows, numbers are tabular.
export { AdminPageHeader, AdminPanel, DetailRow, LoadError } from './layout';
export { DataTable, Th, Td, TableSkeleton, Pagination } from './table';
export { SearchBox, FilterSelect, Swatch, Switch, usePersonName, BahtInput } from './controls';

import * as React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/shared/lib/utils';

export interface DataGridColumn<T> {
  id: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number | null | undefined;
  defaultVisible?: boolean;
  className?: string;
}
export interface DataGridAction<T> { label: string; onSelect: (row: T) => void; destructive?: boolean; disabled?: (row: T) => boolean; }
export interface DataGridProps<T> {
  rows: T[];
  columns: DataGridColumn<T>[];
  getRowId: (row: T) => string | number;
  empty: React.ReactNode;
  labels: { columns: string; search?: string; selected: string; rowsPerPage: string; previous: string; next: string; page: string; of: string; selectAll: string; actions: string; noColumns?: string };
  pageSize?: number;
  pageSizeOptions?: number[];
  searchable?: (row: T, query: string) => boolean;
  rowActions?: (row: T) => DataGridAction<T>[];
  bulkActions?: { label: string; onSelect: (rows: T[]) => void; destructive?: boolean }[];
  expandedRowId?: string | number | null;
  renderExpanded?: (row: T) => React.ReactNode;
  onExpandedRowChange?: (id: string | number | null) => void;
  selection?: boolean;
  className?: string;
}
export function DataGrid<T>({ rows, columns, getRowId, empty, labels, pageSize: initialPageSize=10, pageSizeOptions=[10,20,50], searchable, rowActions, bulkActions=[], expandedRowId, renderExpanded, onExpandedRowChange, selection=false, className }: DataGridProps<T>) {
  const [sort,setSort]=React.useState<{id:string;direction:'asc'|'desc'}|null>(null);
  const [page,setPage]=React.useState(0);
  const [pageSize,setPageSize]=React.useState(initialPageSize);
  const [query,setQuery]=React.useState('');
  const [visible,setVisible]=React.useState<Set<string>>(()=>new Set(columns.filter(column=>column.defaultVisible!==false).map(column=>column.id)));
  const [selected,setSelected]=React.useState<Set<string|number>>(()=>new Set());
  const [openMenu,setOpenMenu]=React.useState<string|number|null>(null);
  const visibleColumns=columns.filter(column=>visible.has(column.id));
  const filtered=React.useMemo(()=>rows.filter(row=>!query.trim()||(searchable ? searchable(row,query.trim().toLocaleLowerCase()) : true)),[rows,query,searchable]);
  const sorted=React.useMemo(()=>{if(!sort)return filtered;const column=columns.find(item=>item.id===sort.id);if(!column?.sortValue)return filtered;return [...filtered].sort((a,b)=>{const av=column.sortValue!(a);const bv=column.sortValue!(b);const result=av==null?(bv==null?0:1):bv==null?-1:typeof av==='number'&&typeof bv==='number'?av-bv:String(av).localeCompare(String(bv),undefined,{numeric:true,sensitivity:'base'});return sort.direction==='asc'?result:-result;});},[filtered,sort,columns]);
  const pageCount=Math.max(1,Math.ceil(sorted.length/pageSize));
  React.useEffect(()=>setPage(current=>Math.min(current,pageCount-1)),[pageCount]);
  React.useEffect(()=>{setSelected(current=>{const valid=new Set(rows.map(getRowId));const next=new Set([...current].filter(id=>valid.has(id)));return next.size===current.size?current:next;});},[rows,getRowId]);
  const pageRows=sorted.slice(page*pageSize,(page+1)*pageSize);
  const selectedRows=rows.filter(row=>selected.has(getRowId(row)));
  const pageIds=pageRows.map(getRowId);
  const allPageSelected=pageIds.length>0&&pageIds.every(id=>selected.has(id));
  const togglePage=()=>setSelected(current=>{const next=new Set(current);if(allPageSelected)pageIds.forEach(id=>next.delete(id));else pageIds.forEach(id=>next.add(id));return next;});
  const toggleRow=(id:string|number)=>setSelected(current=>{const next=new Set(current);next.has(id)?next.delete(id):next.add(id);return next;});
  const colspan=visibleColumns.length+(selection?1:0)+(rowActions?1:0);
  return <div className={cn('ui-data-grid',className)}>
    <div className="ui-data-grid-toolbar">
      {searchable&&<input className="ui-data-grid-search" aria-label={labels.search||'Search'} placeholder={labels.search||'Search'} value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/>}
      <div className="ui-data-grid-toolbar-actions">
        {selectedRows.length>0&&<><span className="ui-data-grid-selected">{selectedRows.length} {labels.selected}</span>{bulkActions.map(action=><Button key={action.label} size="sm" variant={action.destructive?'destructive':'outline'} onClick={()=>{action.onSelect(selectedRows);setSelected(new Set());}}>{action.label}</Button>)}</>}
        <Popover.Root><Popover.Trigger render={<Button size="sm" variant="outline" aria-label={labels.columns}/>}><Columns3 size={14}/>{labels.columns}</Popover.Trigger><PopoverContent align="end" className="ui-data-grid-column-menu" aria-label={labels.columns}><div className="ui-data-grid-menu-title">{labels.columns}</div>{columns.map(column=><label key={column.id} className="ui-data-grid-column-option"><Checkbox checked={visible.has(column.id)} onCheckedChange={checked=>setVisible(current=>{const next=new Set(current);checked?next.add(column.id):next.delete(column.id);return next;})}/><span>{column.header}</span></label>)}{!columns.length&&<span className="text-muted-foreground">{labels.noColumns}</span>}</PopoverContent></Popover.Root>
      </div>
    </div>
    <Table><TableHeader><TableRow>{selection&&<TableHead className="ui-data-grid-select-cell"><Checkbox aria-label={labels.selectAll} checked={allPageSelected} indeterminate={pageIds.some(id=>selected.has(id))&&!allPageSelected} onCheckedChange={togglePage}/></TableHead>}{visibleColumns.map(column=><TableHead key={column.id} className={column.className} aria-sort={sort?.id===column.id?(sort.direction==='asc'?'ascending':'descending'):column.sortValue?'none':undefined}>{column.sortValue?<button type="button" className="ui-data-grid-sort" onClick={()=>{setSort(current=>current?.id===column.id?{id:column.id,direction:current.direction==='asc'?'desc':'asc'}:{id:column.id,direction:'asc'});setPage(0);}}>{column.header}{sort?.id===column.id?(sort.direction==='asc'?<ArrowUp size={12}/>:<ArrowDown size={12}/>):<ArrowUpDown size={12} className="ui-data-grid-sort-idle"/>}</button>:column.header}</TableHead>)}{rowActions&&<TableHead className="ui-data-grid-actions-head">{labels.actions}</TableHead>}</TableRow></TableHeader>
      <TableBody>{pageRows.length===0?<TableRow><TableCell colSpan={Math.max(1,colspan)}><div className="ui-table-empty">{empty}</div></TableCell></TableRow>:pageRows.map(row=>{const id=getRowId(row);const actions=rowActions?.(row)??[];return <React.Fragment key={id}><TableRow aria-selected={selected.has(id)||undefined}>{selection&&<TableCell className="ui-data-grid-select-cell"><Checkbox aria-label={`${labels.selectAll} ${id}`} checked={selected.has(id)} onCheckedChange={()=>toggleRow(id)}/></TableCell>}{visibleColumns.map(column=><TableCell key={column.id} className={column.className}>{column.cell(row)}</TableCell>)}{rowActions&&<TableCell className="ui-data-grid-actions-cell">{actions.length>0&&<Popover.Root open={openMenu===id} onOpenChange={open=>setOpenMenu(open?id:null)}><Popover.Trigger render={<Button size="icon" variant="ghost" aria-label={`${labels.actions} ${id}`}/>}><MoreHorizontal size={16}/></Popover.Trigger><PopoverContent align="end" className="ui-data-grid-row-menu">{actions.map(action=><button type="button" key={action.label} disabled={action.disabled?.(row)} className={cn('ui-data-grid-row-action',action.destructive&&'is-destructive')} onClick={()=>{action.onSelect(row);setOpenMenu(null);}}>{action.label}</button>)}</PopoverContent></Popover.Root>}</TableCell>}</TableRow>{expandedRowId===id&&renderExpanded&&<TableRow><TableCell colSpan={Math.max(1,colspan)} className="ui-data-grid-expanded">{renderExpanded(row)}</TableCell></TableRow>}</React.Fragment>;})}</TableBody></Table>
    <footer className="ui-data-grid-footer"><span>{sorted.length===0?'0':`${page*pageSize+1}–${Math.min((page+1)*pageSize,sorted.length)}`} / {sorted.length}</span><div className="ui-data-grid-pagination"><label>{labels.rowsPerPage}<select value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(0);}}>{pageSizeOptions.map(size=><option key={size} value={size}>{size}</option>)}</select></label><span>{labels.page} {page+1} {labels.of} {pageCount}</span><Button size="icon" variant="outline" aria-label={labels.previous} disabled={page===0} onClick={()=>setPage(value=>Math.max(0,value-1))}><ChevronLeft size={15}/></Button><Button size="icon" variant="outline" aria-label={labels.next} disabled={page+1>=pageCount} onClick={()=>setPage(value=>Math.min(pageCount-1,value+1))}><ChevronRight size={15}/></Button></div></footer>
  </div>;
}

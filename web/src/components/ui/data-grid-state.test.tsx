import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { dataGridQueryKey, dataGridQueryParams, parseDataGridState } from './data-grid-state';
import { useDataGridState } from './use-data-grid-state';

describe('shared DataGrid state and server query contract',()=>{
  beforeEach(()=>localStorage.clear());
  it('serializes page, sort, search and filters into the server paging protocol',()=>{
    const params=dataGridQueryParams({pageIndex:2,pageSize:50,sorting:{id:'store_bytes',direction:'desc'},globalFilter:' logs ',filters:{state:'UNASSIGNED',node:''}});
    expect(params.toString()).toBe('page=3&page_size=50&sort=store_bytes&order=desc&q=logs&state=UNASSIGNED');
  });
  it('creates deterministic query keys regardless of filter insertion order',()=>{
    const base={pageIndex:0,pageSize:20,sorting:null,globalFilter:''};
    expect(dataGridQueryKey({...base,filters:{state:'STARTED',node:'n1'}})).toEqual(dataGridQueryKey({...base,filters:{node:'n1',state:'STARTED'}}));
  });
  it('sanitizes invalid persisted state without discarding valid preferences',()=>{
    const parsed=parseDataGridState({pageIndex:-1,pageSize:0,globalFilter:'logs',sorting:{id:'node',direction:'desc'},filters:{state:'STARTED',bad:4},columnVisibility:{node:false,other:'no'}});
    expect(parsed).toMatchObject({pageIndex:0,pageSize:20,globalFilter:'logs',sorting:{id:'node',direction:'desc'},filters:{state:'STARTED'},columnVisibility:{node:false}});
  });
  it('persists and restores grid preferences per storage key',()=>{
    const first=renderHook(()=>useDataGridState({storageKey:'shards',initialState:{pageSize:50}}));
    act(()=>first.result.current.setState({pageIndex:3,globalFilter:'logs',sorting:{id:'store',direction:'desc'},columnVisibility:{node:false}}));
    first.unmount();
    const second=renderHook(()=>useDataGridState({storageKey:'shards',initialState:{pageSize:10}}));
    expect(second.result.current.state).toMatchObject({pageIndex:3,pageSize:50,globalFilter:'logs',sorting:{id:'store',direction:'desc'},columnVisibility:{node:false}});
  });
  it('keeps separate feature preferences isolated',()=>{
    const first=renderHook(()=>useDataGridState({storageKey:'indices'}));
    act(()=>first.result.current.setState({globalFilter:'orders'}));
    first.unmount();
    const second=renderHook(()=>useDataGridState({storageKey:'shards'}));
    expect(second.result.current.state.globalFilter).toBe('');
  });
});

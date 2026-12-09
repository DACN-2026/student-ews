import { afterEach, expect, it, vi } from "vitest";
import { conductCatalogOptions } from "./api";
afterEach(()=>vi.unstubAllGlobals());
it("loads catalog choices beyond the first hundred records and scopes terms to their year",async()=>{
 const mock=vi.fn(async(input:RequestInfo|URL)=>{
  const query=new URL(String(input),"http://localhost").searchParams;
  const page=Number(query.get("page"));
  const items=page===1?Array.from({length:100},(_,i)=>({id:i+1,code:`L${i+1}`})):[{id:101,code:"L101"}];
  return new Response(JSON.stringify({items,pagination:{page,page_size:100,total_count:101}}),{status:200,headers:{"Content-Type":"application/json"}});
 });vi.stubGlobal("fetch",mock);
 const items=await conductCatalogOptions("academic-terms",10);
 expect(items).toHaveLength(101);expect(items[100].code).toBe("L101");
 expect(mock.mock.calls[1][0]).toBe("/api/v1/catalog/academic-terms?page=2&page_size=100&parent_id=10");
});

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminPage } from "../../app/navigation";
import { SessionContext } from "../auth/session";
import { nonAdminSession } from "../auth/testSession";
import ConductScoreDetailPage from "./ConductScoreDetailPage";
import ConductScoresPage from "./ConductScoresPage";
import StudentConductScores from "./StudentConductScores";
import type { ConductScore } from "./api";

const score = (studentId = "001"): ConductScore => ({
 id:1,academic_year_id:10,academic_term_id:20,student_class_id:30,student_id:studentId,name:"Nguyễn An",year_study:"2024-2025",term_id:"HK02",class_code:"CTK48A",
 source_data:{YearStudy:"2024-2025",TermId:"HK02",Id:"CTK48A",Orders:1,StudentID:studentId,LastName:"Nguyễn ",FirstName:"An",BirthDay:"22/05/2006",ClassStudentID:"CTK48A",StudentScore:74,ClassScore:0,DepartmentScore:74,LastScore:null,StatusID:1,UpdateDay:"2025-08-18T08:31:00",UpdateStaff:"lnquynh"},
 created_at:"2026-11-01T00:00:00Z",updated_at:"2026-11-01T00:00:00Z",imported_by:1,
});
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers:{"Content-Type":"application/json"} });
const page = (items: ConductScore[],total=items.length) => ({items,pagination:{page:1,page_size:20,total_count:total}});
const result = {total:1,create:0,update:1,unchanged:0,errors:[],confirmed:false,preview_token:"first",needs_confirmation:false,changes:[{row:1,student_id:"001",before_data:score().source_data,after_data:score().source_data,warnings:["Ngày sinh nguồn khác hồ sơ hiện tại"]}]};
function catalogFetch(handler: (input:RequestInfo|URL,init?:RequestInit)=>Promise<Response>, currentTerm: unknown = null) {
 return async (input:RequestInfo|URL,init?:RequestInit) => {
  const url=new URL(String(input),"http://localhost");
  if(url.pathname.endsWith("/academic-terms/current"))return response({item:currentTerm});
  const items = url.pathname.endsWith("/academic-years") ? [{id:10,code:"2024-2025"},{id:11,code:"2025-2026"}] : url.pathname.endsWith("/academic-terms") ? (url.searchParams.get("parent_id")==="10" ? [{id:20,academic_year_id:10,code:"HK02"}] : [{id:21,academic_year_id:11,code:"HK01"}]) : [{id:30,code:"CTK48A"},{id:31,code:"OLD"},{id:32,code:"A"}];
  if(url.pathname.startsWith("/api/v1/catalog/"))return response({items,pagination:{page:1,page_size:100,total_count:items.length}});
  return handler(input,init);
 };
}
async function choose(label:string,value:string) {
 fireEvent.mouseDown(screen.getByRole("combobox",{name:label}));
 fireEvent.click(await screen.findByText(value,{selector:".ant-select-item-option-content"}));
}
function mount(path = "/ren-luyen", session: typeof nonAdminSession | null = null) {
 const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
 return render(<SessionContext.Provider value={session}><QueryClientProvider client={client}><ConfigProvider theme={{token:{motion:false}}}><MemoryRouter initialEntries={[path]}><Routes>
  <Route path="/ren-luyen" element={<ConductScoresPage/>}/>
  <Route path="/ren-luyen/:studentId/:termId?" element={<ConductScoreDetailPage/>}/>
 </Routes></MemoryRouter></ConfigProvider></QueryClientProvider></SessionContext.Provider>);
}
beforeEach(()=>vi.stubGlobal("ResizeObserver",class{observe(){} unobserve(){} disconnect(){}}));
afterEach(()=>vi.unstubAllGlobals());

it("says a term has no conduct scores and jumps to the latest one that has them",async()=>{
 const mock=vi.fn<(input:RequestInfo|URL)=>Promise<Response>>(async(input)=>response(String(input).includes("academic_term_id=21")
  ? {...page([]),latest_term:{academic_year_id:10,academic_term_id:20,year_study:"2024-2025",term_code:"HK02"}}
  : {...page([score()]),latest_term:null}));
 vi.stubGlobal("fetch",catalogFetch(mock));mount("/ren-luyen?year=11&term=21");
 expect(await screen.findByText("Học kỳ này chưa có điểm rèn luyện.")).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Xem HK02 (2024-2025), kỳ gần nhất có điểm rèn luyện"}));
 expect(await screen.findByText("2024-2025 / HK02")).toBeInTheDocument();
 expect(mock.mock.calls.some(([url])=>String(url).includes("academic_year_id=10")&&String(url).includes("academic_term_id=20"))).toBe(true);
 expect(screen.queryByText("Học kỳ này chưa có điểm rèn luyện.")).not.toBeInTheDocument();
});

it("opens the current term, distinguishes null from zero and keeps filters in the URL",async()=>{
 const mock=vi.fn<(input:RequestInfo|URL)=>Promise<Response>>(async()=>response(page([score()],21)));
 vi.stubGlobal("fetch",catalogFetch(mock,{id:20,academic_year_id:10,code:"HK02"}));mount();
 expect(await screen.findByText("Chưa có điểm")).toBeInTheDocument();expect(screen.getByText("0")).toBeInTheDocument();expect(screen.queryByText(/Mỗi dòng là kết quả/)).not.toBeInTheDocument();
 expect(screen.getByText("2024-2025 / HK02")).toBeInTheDocument();
 const lists=()=>mock.mock.calls.map(([url])=>String(url)).filter((url)=>url.startsWith("/api/v1/conduct-scores?"));
 expect(lists().every((url)=>url.includes("academic_year_id=10")&&url.includes("academic_term_id=20"))).toBe(true);
 fireEvent.click(screen.getByTitle("2"));await waitFor(()=>expect(lists().some((url)=>url.includes("page=2"))).toBe(true));
 await choose("Lớp","OLD");
 await waitFor(()=>expect(lists().some((url)=>url.includes("page=1&")&&url.includes("class_code=OLD")&&url.includes("academic_term_id=20"))).toBe(true));
 expect(screen.queryByRole("button",{name:"Chi tiết"})).not.toBeInTheDocument();
 expect(getAdminPage("/ren-luyen/001/20")?.section).toBe("Điểm rèn luyện");
});
it("opens a student's term detail from the row without the school's internal columns",async()=>{
 const other={...score(),id:2,academic_term_id:21,term_id:"HK01",year_study:"2025-2026",source_data:{...score().source_data,LastScore:80}};
 vi.stubGlobal("fetch",catalogFetch(vi.fn(async(input:RequestInfo|URL)=>{
  const url=String(input);
  if(url.includes("/history"))return response({items:[{id:1,action:"import_create",admin_id:1,occurred_at:score().created_at,before_data:null,after_data:score()}],pagination:{page:1,page_size:20,total_count:1}});
  if(url.startsWith("/api/v1/students/001/conduct-scores"))return response(page([other,score()]));
  return response(page([score()]));
 })));mount("/ren-luyen?year=all");
 fireEvent.click(await screen.findByText("Nguyễn An"));
 expect(await screen.findByText(/^2024-2025 \/ HK02 · Lớp /)).toBeInTheDocument();
 expect(screen.getByRole("link",{name:/2024-2025 \/ HK02/})).toHaveAttribute("aria-current","page");
 expect(screen.getByText("Chính thức 80")).toBeInTheDocument();
 expect(screen.getAllByText("Chưa có điểm").length).toBeGreaterThan(0);
 expect(screen.queryByText("2025-08-18T08:31:00")).not.toBeInTheDocument();
 // Only the administrator's import log is listed under the scores.
 expect(Array.from(document.querySelectorAll(".ant-descriptions-item-label"),(label)=>label.textContent)).toEqual(["Nhập lần đầu","Lần nhập thay đổi gần nhất","Admin nhập gần nhất"]);
 expect(screen.queryByText("Đã duyệt")).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Lịch sử"}));
 expect(await screen.findByText("import_create")).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Đóng"}));
 fireEvent.click(screen.getByRole("link",{name:/^Danh sách/}));
 expect(await screen.findByRole("button",{name:"Nhập dữ liệu"})).toBeInTheDocument();
});
it("offers the change history to the administrator only",async()=>{
 vi.stubGlobal("fetch",catalogFetch(vi.fn(async()=>response(page([{...score(),imported_by:undefined}])))));mount("/ren-luyen/001",nonAdminSession);
 expect(await screen.findByText(/^2024-2025 \/ HK02 · Lớp /)).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:"Lịch sử"})).not.toBeInTheDocument();
 expect(screen.queryByText("Admin nhập gần nhất")).not.toBeInTheDocument();
});
it("lists a student's terms in the profile tab without mixing students",async()=>{
 const mock=vi.fn(async(input:RequestInfo|URL)=>response(page([score(String(input).includes("/002/")?"002":"001")])));vi.stubGlobal("fetch",catalogFetch(mock));
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const tab=(id:string)=><QueryClientProvider client={client}><MemoryRouter><StudentConductScores key={id} studentId={id}/></MemoryRouter></QueryClientProvider>;
 const {rerender}=render(tab("001"));
 expect(await screen.findByRole("link",{name:"2024-2025 / HK02"})).toHaveAttribute("href","/ren-luyen/001/20");
 expect(screen.queryByRole("button",{name:"Nhập dữ liệu"})).not.toBeInTheDocument();
 rerender(tab("002"));expect(await screen.findByRole("link",{name:"2024-2025 / HK02"})).toHaveAttribute("href","/ren-luyen/002/20");
 expect(mock.mock.calls.some(([url])=>String(url)==="/api/v1/students/002/conduct-scores?page=1&page_size=100")).toBe(true);
});
it("leaves the summer term out of a student's conduct scores, since it is never assessed",async()=>{
 const summer={...score(),id:2,academic_term_id:22,term_id:"HK03"};
 vi.stubGlobal("fetch",catalogFetch(async()=>response(page([summer,score()]))));
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const tab=render(<QueryClientProvider client={client}><MemoryRouter><StudentConductScores studentId="001"/></MemoryRouter></QueryClientProvider>);
 expect(await screen.findByRole("link",{name:"2024-2025 / HK02"})).toBeInTheDocument();
 expect(screen.queryByRole("link",{name:"2024-2025 / HK03"})).not.toBeInTheDocument();
 tab.unmount();
 mount("/ren-luyen/001");
 expect(await screen.findByRole("navigation",{name:"Các học kỳ"})).toHaveTextContent("2024-2025 / HK02");
 expect(screen.queryByText("2024-2025 / HK03")).not.toBeInTheDocument();
});

it("selects catalog metadata with S9, shows summary only, rejects stale confirmation and resets on metadata/file changes",async()=>{
 let stale=true;
 const bodies: string[]=[];
 const mock=vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  if(init?.body)bodies.push(String(init.body));
  const url=String(input);
  if(url.includes("/preview"))return response({...result,preview_token:stale?"first":"fresh"});
  if(url.includes("/confirm")){if(stale){stale=false;return response({...result,needs_confirmation:true})}return response({...result,confirmed:true})}
  return response(page([]));
 });vi.stubGlobal("fetch",catalogFetch(mock));mount();fireEvent.click(screen.getByRole("button",{name:"Nhập dữ liệu"}));
 for(const [label,value] of [["Năm học nhập","2024-2025"],["Học kỳ nhập","HK02"],["Lớp nhập","CTK48A"]])await choose(label,value);
 const sourceRow:Record<string,unknown>={...score().source_data};
 for(const key of ["YearStudy","TermId","Id"])delete sourceRow[key];
 const file=new File(["[]"],"s9.json");Object.defineProperty(file,"text",{value:async()=>JSON.stringify([sourceRow])});
 fireEvent.change(screen.getByLabelText("File JSON điểm rèn luyện"),{target:{files:[file]}});
 await waitFor(()=>expect(screen.getByRole("button",{name:"Xem trước"})).toBeEnabled());
 fireEvent.click(screen.getByRole("button",{name:"Xem trước"}));await waitFor(()=>expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeEnabled());
 expect(screen.getByText("1 hồ sơ: 0 mới, 1 cập nhật, 0 không đổi.")).toBeInTheDocument();
 expect(screen.getByText(/1 hồ sơ có cảnh báo/)).toBeInTheDocument();
 expect(screen.queryByText("Dòng 1 · 001")).not.toBeInTheDocument();
 expect(screen.queryByText("Ngày sinh nguồn khác hồ sơ hiện tại")).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Xác nhận nhập"}));expect(await screen.findByText("Dữ liệu đã thay đổi. Hãy xem trước lại trước khi xác nhận.")).toBeInTheDocument();expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeDisabled();
 fireEvent.click(screen.getByRole("button",{name:"Xem trước"}));await waitFor(()=>expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeEnabled());
 await choose("Lớp nhập","OLD");expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeDisabled();
 fireEvent.click(screen.getByRole("button",{name:"Xem trước"}));await waitFor(()=>expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeEnabled());
 fireEvent.click(screen.getByRole("button",{name:"Xác nhận nhập"}));expect(await screen.findByText("Đã nhập điểm rèn luyện thành công.")).toBeInTheDocument();
 expect(mock.mock.calls.some(([url])=>String(url).includes("confirm?preview_token=fresh"))).toBe(true);
 expect(JSON.parse(bodies[0])).toEqual({metadata:{YearStudy:"2024-2025",TermId:"HK02",Id:"CTK48A"},rows:[sourceRow]});
 fireEvent.change(screen.getByLabelText("File JSON điểm rèn luyện"),{target:{files:[file]}});expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeDisabled();
});
it("reports row errors without enabling confirmation and retries list failures",async()=>{
 let failed=true;
 vi.stubGlobal("fetch",catalogFetch(vi.fn(async(input:RequestInfo|URL)=>{
  if(String(input).includes("/imports/"))return response({...result,preview_token:"",changes:[],errors:[{row:1,message:"MSSV chưa có hồ sơ"}]});
  if(failed){failed=false;return response({error:{code:"service_unavailable",message:"Thử lại sau",request_id:"test"}},503)}return response(page([]));
 })));mount();expect(await screen.findByText("Thử lại sau")).toBeInTheDocument();fireEvent.click(screen.getByRole("button",{name:"Thử lại"}));expect(await screen.findByText("Chưa có điểm rèn luyện phù hợp.")).toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Nhập dữ liệu"}));
 for(const [label,value] of [["Năm học nhập","2024-2025"],["Học kỳ nhập","HK02"],["Lớp nhập","A"]])await choose(label,value);
 const file=new File(["[]"],"s9.json");Object.defineProperty(file,"text",{value:async()=>"[]"});fireEvent.change(screen.getByLabelText("File JSON điểm rèn luyện"),{target:{files:[file]}});
 await waitFor(()=>expect(screen.getByRole("button",{name:"Xem trước"})).toBeEnabled());fireEvent.click(screen.getByRole("button",{name:"Xem trước"}));expect(await screen.findByText(/1 dòng lỗi/)).toBeInTheDocument();expect(screen.getByText("Dòng 1: MSSV chưa có hồ sơ")).toBeInTheDocument();expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeDisabled();
});
it("resets the selected term and preview when changing academic year",async()=>{
 vi.stubGlobal("fetch",catalogFetch(async(input)=>String(input).includes("/imports/")?response(result):response(page([]))));
 mount();fireEvent.click(screen.getByRole("button",{name:"Nhập dữ liệu"}));
 expect(screen.getByRole("combobox",{name:"Học kỳ nhập"})).toBeDisabled();
 await choose("Năm học nhập","2024-2025");await choose("Học kỳ nhập","HK02");await choose("Lớp nhập","CTK48A");
 const file=new File(["[]"],"empty.json");Object.defineProperty(file,"text",{value:async()=>"[]"});fireEvent.change(screen.getByLabelText("File JSON điểm rèn luyện"),{target:{files:[file]}});
 await waitFor(()=>expect(screen.getByRole("button",{name:"Xem trước"})).toBeEnabled());fireEvent.click(screen.getByRole("button",{name:"Xem trước"}));await waitFor(()=>expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeEnabled());
 await choose("Năm học nhập","2025-2026");expect(screen.getByRole("button",{name:"Xác nhận nhập"})).toBeDisabled();expect(screen.getByRole("button",{name:"Xem trước"})).toBeDisabled();
 fireEvent.mouseDown(screen.getByRole("combobox",{name:"Học kỳ nhập"}));
 expect(await screen.findByText("HK01",{selector:".ant-select-item-option-content"})).toBeInTheDocument();
 expect(screen.queryByText("HK02",{selector:".ant-select-item-option-content"})).not.toBeInTheDocument();
});
it("blocks preview when catalog loading fails and allows retry",async()=>{
 let fail=true;
 const handler=catalogFetch(async()=>response(page([])));
 vi.stubGlobal("fetch",vi.fn(async(input:RequestInfo|URL,init?:RequestInit)=>{
  if(fail && String(input).includes("/catalog/academic-years"))return response({error:{code:"service_unavailable",message:"Lỗi danh mục",request_id:"test"}},503);
  return handler(input,init);
 }));mount();fireEvent.click(screen.getByRole("button",{name:"Nhập dữ liệu"}));
 expect(await within(screen.getByRole("dialog")).findByText("Không tải được danh mục năm học, học kỳ hoặc lớp.")).toBeInTheDocument();expect(screen.getByRole("button",{name:"Xem trước"})).toBeDisabled();
 fail=false;fireEvent.click(screen.getByRole("button",{name:"Thử tải lại"}));await waitFor(()=>expect(screen.getByRole("combobox",{name:"Năm học nhập"})).toBeEnabled());
 await choose("Năm học nhập","2024-2025");
});

// A page opened without a term would be empty while the current term has no scores yet.
it("opens on the latest term with scores when the current one has none, with a way to the current term",async()=>{
 const mock=vi.fn<(input:RequestInfo|URL)=>Promise<Response>>(async(input)=>response(String(input).includes("academic_term_id=21")
  ? {...page([]),latest_term:{academic_year_id:10,academic_term_id:20,year_study:"2024-2025",term_code:"HK02"}}
  : {...page([score()]),latest_term:null}));
 vi.stubGlobal("fetch",catalogFetch(mock,{id:21,academic_year_id:11,code:"HK01"}));mount();
 expect(await screen.findByText("2024-2025 / HK02")).toBeInTheDocument();
 expect(screen.queryByText("Học kỳ này chưa có điểm rèn luyện.")).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:/Kỳ gần nhất có dữ liệu/}));
 expect(await screen.findByText("Học kỳ này chưa có điểm rèn luyện.")).toBeInTheDocument();
 expect(screen.queryByRole("button",{name:/Kỳ gần nhất có dữ liệu/})).not.toBeInTheDocument();
});

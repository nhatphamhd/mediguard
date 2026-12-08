"use client";
import { useEffect, useState } from "react";
import * as XLSX from "xlsx-js-style";
type Log={id:number;time:string;user:string;action:string;target:string;detail:string;page?:string;role?:string};const seed:Log[]=[]
export default function Audit(){const [logs,setLogs]=useState<Log[]>([]),[query,setQuery]=useState(""),[searchField,setSearchField]=useState("all"),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(15),[detail,setDetail]=useState<Log|null>(null),[canEdit,setCanEdit]=useState(true),[toast,setToast]=useState("");const exportXlsx=()=>{const data=rows.map((x,i)=>({STT:i+1,"Thời gian":x.time,"Người thực hiện":x.user,"Vai trò":x.role||"—","Hành động":x.action,"Page thay đổi":x.page||x.target,"Chi tiết":x.detail}));const ws=XLSX.utils.json_to_sheet(data);ws["!cols"]=[{wch:6},{wch:22},{wch:20},{wch:14},{wch:16},{wch:28},{wch:50}];const range=XLSX.utils.decode_range(ws["!ref"]||"A1:G1");for(let c=range.s.c;c<=range.e.c;c++){const cell=ws[XLSX.utils.encode_cell({r:0,c})];if(cell)cell.s={font:{bold:true,color:{rgb:"FFFFFF"}},fill:{fgColor:{rgb:"087486"}},alignment:{horizontal:"center",vertical:"center"}}}ws["!autofilter"]={ref:XLSX.utils.encode_range(range)};ws["!freeze"]={xSplit:0,ySplit:1};const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Nhật ký hoạt động");XLSX.writeFile(wb,`nhat-ky-hoat-dong-${new Date().toISOString().slice(0,10)}.xlsx`)};useEffect(()=>{(async()=>{try{const r=await fetch("/api/audit",{cache:"no-store"});setLogs(await r.json());const u=JSON.parse(localStorage.getItem("mediguard_user")||"null");setCanEdit(u?.role==="Super Admin"||u?.role==="Admin"||!u)}catch{setLogs(seed)}})()},[]);useEffect(()=>{if(toast){const t=setTimeout(()=>setToast(""),2200);return()=>clearTimeout(t)}},[toast]);useEffect(()=>{if(!detail)return;const close=(event:MouseEvent)=>{const target=event.target as HTMLElement;if(!target.closest(".audit-detail")&&!target.closest(".admin-table-wrap"))setDetail(null)};document.addEventListener("mousedown",close);return()=>document.removeEventListener("mousedown",close)},[detail]);const rows=logs.filter(x=>(searchField==="all"?Object.values(x).join(" "):({time:x.time,user:x.user,role:x.role||"",action:x.action,page:x.page||x.target,detail:x.detail}[searchField]||"")).toLowerCase().includes(query.toLowerCase()));const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));const visibleRows=rows.slice((page-1)*pageSize,page*pageSize);useEffect(()=>{setPage(1)},[query,searchField,pageSize]);return <div className={`admin-page ${detail?"audit-page-open":""}`}><div className="admin-page-header"><div><h1>Nhật ký hoạt động</h1><p>Theo dõi lịch sử thao tác, người thực hiện...</p></div></div><section className="admin-card audit-card"><div className="admin-toolbar"><select value={searchField} onChange={e=>setSearchField(e.target.value)}><option value="all">Tất cả cột</option><option value="time">Thời gian</option><option value="user">Người thực hiện</option><option value="role">Vai trò</option><option value="action">Hành động</option><option value="page">Page thay đổi</option><option value="detail">Chi tiết</option></select><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nhập nội dung cần tìm..."/>{canEdit&&<div className="audit-toolbar-actions"><button className="admin-secondary audit-export" onClick={exportXlsx}>Export dữ liệu</button><button className="admin-secondary audit-clear" onClick={()=>{setLogs([]);fetch("/api/audit",{method:"PUT",headers:{"Content-Type":"application/json"},body:"[]"});setToast("Đã xóa nhật ký hiển thị")}}>Xóa nhật ký</button></div>}</div><div className="admin-table-wrap"><table className="admin-table audit-table"><colgroup><col style={{width:"4%"}}/><col style={{width:"11%"}}/><col style={{width:"11%"}}/><col style={{width:"9%"}}/><col style={{width:"13%"}}/><col style={{width:"11%"}}/><col style={{width:"41%"}}/></colgroup><thead><tr><th>STT</th><th>Thời gian</th><th>Người thực hiện</th><th>Vai trò</th><th>Hành động</th><th>Page thay đổi</th><th>Chi tiết</th></tr></thead><tbody>{visibleRows.map((x,index)=><tr key={x.id} onClick={()=>setDetail(x)}><td>{(page-1)*pageSize+index+1}</td><td>{x.time}</td><td><b>{x.user}</b></td><td>{x.role||"—"}</td><td><span className="audit-action">{x.action}</span></td><td>{x.page||x.target}</td><td>{x.detail}</td></tr>)}</tbody></table></div><div className="admin-pagination"><span>Hiển thị {rows.length?((page-1)*pageSize+1):0}–{Math.min(page*pageSize,rows.length)} trong {rows.length} dòng</span><label className="audit-page-size">Số dòng <select value={pageSize} onChange={e=>setPageSize(Number(e.target.value))}><option value={15}>15</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label><div><button disabled={page===1} onClick={()=>setPage(1)}>«</button><button disabled={page===1} onClick={()=>setPage(p=>Math.max(1,p-1))}>‹</button>{Array.from({length:totalPages},(_,i)=>i+1).filter(n=>n===1||n===totalPages||Math.abs(n-page)<=1).map((n,i,arr)=><span key={n}>{i>0&&n-arr[i-1]>1?<em>…</em>:null}<button className={n===page?"active":""} onClick={()=>setPage(n)}>{n}</button></span>)}<button disabled={page===totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))}>›</button><button disabled={page===totalPages} onClick={()=>setPage(totalPages)}>»</button></div></div></section>{detail&&<aside className="audit-detail"><button onClick={()=>setDetail(null)}>×</button><span className="admin-eyebrow">CHI TIẾT HOẠT ĐỘNG</span><h2>{detail.action}</h2><dl><dt>Hành động</dt><dd>{detail.action}</dd><dt>Thời gian</dt><dd>{detail.time}</dd><dt>Người thực hiện</dt><dd>{detail.user}</dd><dt>Page thay đổi</dt><dd>{detail.page||detail.target}</dd><dt>Vai trò</dt><dd>{detail.role||"—"}</dd><dt>Chi tiết</dt><dd>{detail.detail}</dd></dl></aside>}{toast&&<div className="admin-toast">{toast}</div>}</div>}









































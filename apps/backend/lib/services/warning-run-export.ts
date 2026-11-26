import type {AcademicWarningRun, AcademicWarningStudentResult} from '@prisma/client';
import {reportPdfBuffer,workbookBuffer,type ExportTable,type ExportFormat} from './export';

const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};

/** Only saved values: never recalculate historical results from current source/config. */
export function warningRunExportTable(run:AcademicWarningRun,results:AcademicWarningStudentResult[]):ExportTable{
 const snapshot=object(run.sourceSnapshot),policy=object(snapshot.policy);
 return{title:'KẾT QUẢ ĐỢT ĐÁNH GIÁ NGUY CƠ HỌC VỤ',sheetName:'Kết quả đã lưu',
  subtitle:`Đợt ${run.id} · Kỳ ${run.assessmentAcademicTermId} · ${String(policy.name||'Chính sách đã lưu')} v${run.policyVersion??'—'} · ${String(snapshot.engineVersion||'—')} · Chỉ là đánh giá nguy cơ, không phải quyết định học vụ chính thức`,
  columns:[{key:'studentCode',header:'MSSV',width:18},{key:'studentName',header:'Họ tên',width:30},{key:'className',header:'Lớp đã lưu',width:24},{key:'programCode',header:'CTĐT',width:20},{key:'termGpa4',header:'GPA kỳ nguồn',width:16},{key:'cumulativeGpa4',header:'GPA tích lũy nguồn',width:20},{key:'businessStatus',header:'Trạng thái nguy cơ',width:24},{key:'criteria',header:'Tiêu chí / căn cứ đã lưu',width:100}],
  rows:results.map(r=>({studentCode:r.sStudentId,studentName:r.sStudentName,className:r.sClassName,programCode:r.sProgramCode,termGpa4:r.termGpa4==null?null:Number(r.termGpa4),cumulativeGpa4:r.cumulativeGpa4==null?null:Number(r.cumulativeGpa4),businessStatus:r.businessStatus,criteria:(Array.isArray(r.ruleResults)?r.ruleResults:[]).map(value=>{const rule=object(value);return `${String(rule.ruleCode)}: ${String(rule.evaluationStatus)}; quan sát=${JSON.stringify(rule.observedValue??null)}; ngưỡng=${JSON.stringify(rule.thresholdValue??null)}; vi phạm=${String(rule.isThresholdBreached)}; lý do=${String(rule.reasonCode||rule.reason||'—')}`}).join('\n')})),
  summary:[['Số kết quả trong phạm vi xuất',results.length],['Hash nguồn đợt đã lưu',run.sourceSnapshotHash||'—']]};
}

export async function warningRunExport(run:AcademicWarningRun,results:AcademicWarningStudentResult[],format:ExportFormat){
 const table=warningRunExportTable(run,results);
 return{body:format==='xlsx'?await workbookBuffer(table):await reportPdfBuffer(table),rowCount:results.length,
  contentType:format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'application/pdf',fileName:`ket_qua_nguy_co_${run.id}.${format}`};
}

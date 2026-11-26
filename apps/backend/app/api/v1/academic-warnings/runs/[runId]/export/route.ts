import {NextRequest} from 'next/server';
import {prisma} from '@/lib/prisma';
import {requireWarningRunPermission,warningRunClassScope,studentScopeWhere} from '@/lib/auth/data-scope';
import {requirePermission} from '@/lib/auth/authorize';
import {warningRunExport} from '@/lib/services/warning-run-export';
import {apiErrorResponse,ApiError} from '@/lib/utils/api-error';
import {isUUID} from '@/lib/utils/is-uuid';

export const runtime='nodejs';

export async function GET(req:NextRequest,{params}:{params:Promise<{runId:string}>}){
 try{
  const {runId}=await params;
  if(!isUUID(runId))throw new ApiError('Mã đợt không hợp lệ.','INVALID_REQUEST',400);
  const exportAuth=await requirePermission('report.export',req);if(!exportAuth.authorized)return exportAuth.response;
  const auth=await requireWarningRunPermission(req,runId,'academic_warning.read');if(!auth.authorized)return auth.response;
  const format=req.nextUrl.searchParams.get('format');if(format!=='xlsx'&&format!=='pdf')throw new ApiError('Định dạng phải là xlsx hoặc pdf.','INVALID_EXPORT_PARAMETER',400);
  const run=await prisma.academicWarningRun.findUnique({where:{id:runId}});if(!run||run.status!=='completed')throw new ApiError('Không tìm thấy đợt đã hoàn tất.','NOT_FOUND',404);
  const classIds=await warningRunClassScope(auth.actor,runId);
  const students=await prisma.student.findMany({where:await studentScopeWhere(auth.actor),select:{id:true}});
  const results=await prisma.academicWarningStudentResult.findMany({where:{runId,studentId:{in:students.map(s=>s.id)},...(classIds===null?{}:{classId:{in:classIds}})},orderBy:[{sStudentId:'asc'}]});
  const artifact=await warningRunExport(run,results,format);
  await prisma.auditLog.create({data:{actorId:auth.actor.userId,action:'report.export',resourceType:'AcademicWarningRun',resourceId:run.id,details:{format,rowCount:artifact.rowCount,sourceSnapshotHash:run.sourceSnapshotHash}}});
  return new Response(new Uint8Array(artifact.body),{headers:{'content-type':artifact.contentType,'content-disposition':`attachment; filename="${artifact.fileName}"`,'cache-control':'private, no-store'}});
 }catch(error){return apiErrorResponse(error,'Không thể xuất kết quả đợt đã lưu.');}
}

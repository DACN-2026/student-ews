import assert from 'node:assert/strict';
import test from 'node:test';
import {reportPdfBuffer} from '../lib/services/export';
import {requiredPermission} from '../lib/auth/api-permissions';

test('historical warning export is protected as a report export at the API boundary',()=>{
  assert.equal(requiredPermission('/api/v1/academic-warnings/runs/TEST-R1/export','GET'),'report.export');
});

test('PDF footer does not create an additional page for a one-row report',async()=>{
  const pdf=await reportPdfBuffer({title:'Báo cáo thử nghiệm',sheetName:'TEST',columns:[{key:'studentCode',header:'MSSV'},{key:'studentName',header:'Họ tên'}],rows:[{studentCode:'TEST-P6',studentName:'Nguyễn Thị Ánh'}]});
  assert.equal((pdf.toString('latin1').match(/\/Type \/Page\b/g)||[]).length,1);
});

test('PDF font assets cover Latin, digits and Vietnamese in the same font',async()=>{
  const {createRequire}=await import('node:module');
  const require=createRequire(import.meta.url);
  const fontkit=require('fontkit');
  for(const weight of [400,700]){
    const font=fontkit.openSync(`assets/fonts/NotoSans-${weight}.ttf`);
    for(const c of 'TEST-P6 Nguyễn Thị Ánh · Đủ 150 TC')assert.ok(font.hasGlyphForCodePoint(c.codePointAt(0)),`Missing glyph ${c} (${weight})`);
  }
});

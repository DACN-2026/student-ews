import pymupdf as fitz
import json, pathlib, sys, re, unicodedata
from PIL import Image, ImageDraw
base=pathlib.Path('docs/reports/evidence/part6')
label=sys.argv[1]
items=[]
for name in [f'{label}-warnings-r1.pdf',f'{label}-long-content.pdf',f'{label}-graduation-r1.pdf']+([f'history-{label}-r1.pdf'] if (base/f'history-{label}-r1.pdf').exists() else []):
    doc=fitz.open(base/name)
    pages=[unicodedata.normalize('NFC',''.join(c for c in p.get_text() if c in '\n\t' or ord(c)>=32)) for p in doc]
    text='\n'.join(pages)
    item={'file':name,'pages':len(doc),'pageTextLengths':[len(p) for p in pages],
          'footerOnlyPages':[i+1 for i,p in enumerate(pages) if p.strip() and not re.sub(r'SEWS\s*[·.]?\s*Trang\s*\d+/\d+','',p).strip()],
          'vietnameseNamePresent':'Nguyễn Thị Ánh' in text,
          'studentIds':sorted(set(re.findall(r'TEST-P6-\d{3}',text))),
          'longReasonTailPresent':'TEST-P6-REASON-END' in text,
          'lastFieldPresent':'TEST-P6-LAST-FIELD' in text}
    (base/(name+'.txt')).write_text(text,encoding='utf8')
    for index in sorted({0,len(doc)-1}):
        doc[index].get_pixmap(matrix=fitz.Matrix(1.2,1.2)).save(base/f'{name}-page-{index+1}.png')
    thumbs=[]
    for index,page in enumerate(doc):
        pix=page.get_pixmap(matrix=fitz.Matrix(.4,.4))
        thumbnail=Image.new('RGB',(250,355),'#dddddd')
        thumbnail.paste(Image.frombytes('RGB',[pix.width,pix.height],pix.samples),(5,15))
        ImageDraw.Draw(thumbnail).text((5,0),f'Page {index+1}',fill='black')
        thumbs.append(thumbnail)
    sheet=Image.new('RGB',(1000,((len(thumbs)+3)//4)*355),'white')
    for index,thumbnail in enumerate(thumbs):sheet.paste(thumbnail,((index%4)*250,(index//4)*355))
    sheet.save(base/(name+'-overview.png'))
    if label in ('release','final','verified') or '--assert' in sys.argv:
        assert not item['footerOnlyPages'], item
        if 'warnings' in name:
            assert item['vietnameseNamePresent'],item
            assert len(item['studentIds'])==125,item
            assert len(re.findall(r'TEST-P6-\d{3}',text))==125,item
        if 'long-content' in name:
            assert item['vietnameseNamePresent'] and item['longReasonTailPresent'] and item['lastFieldPresent'],item
            assert len(doc)==1,item
        if name.startswith('history'):
            assert item['vietnameseNamePresent'] and len(item['studentIds'])==125,item
    items.append(item)
(base/f'{label}-pdf-inspection.json').write_text(json.dumps(items,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps([{**i,'studentIds':len(i['studentIds'])} for i in items],ensure_ascii=True))

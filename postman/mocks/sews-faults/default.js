const http = require('node:http');
http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const status=Number(url.searchParams.get('status')||200);
  const delay=Number(url.searchParams.get('delay')||0);
  if(url.pathname==='/disconnect'){req.socket.destroy();return;}
  setTimeout(()=>{
    res.statusCode=status;
    if(url.pathname==='/invalid'){res.setHeader('content-type','text/html');res.end('<html>TEST technical failure</html>');return;}
    res.setHeader('content-type','application/json');
    res.end(JSON.stringify(status>=400?{error:{code:'TEST_'+status,message:'TEST simulated HTTP '+status}}:{items:[{id:url.searchParams.get('id')||'TEST-P6'}],total:1,page:1,pageSize:20}));
  },delay);
}).listen(process.env.PORT);

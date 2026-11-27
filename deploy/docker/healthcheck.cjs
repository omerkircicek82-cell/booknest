'use strict';
const http=require('node:http');
const prefix=String(process.env.BASE_PATH||'').replace(/\/+$/,'');
const request=http.get({
  hostname:'127.0.0.1',
  port:Number(process.env.PORT||3000),
  path:prefix+'/healthz',
  agent:false,
  timeout:3000
},response=>{
  if(response.statusCode!==200){response.resume();process.exitCode=1;return;}
  let body='';
  response.setEncoding('utf8');
  response.on('data',chunk=>{body+=chunk;if(body.length>1024)request.destroy(new Error('Unexpected readiness response'));});
  response.on('end',()=>{try{if(JSON.parse(body).ok!==true)process.exitCode=1;}catch{process.exitCode=1;}});
  response.on('error',()=>{process.exitCode=1;});
});
request.on('timeout',()=>request.destroy(new Error('Readiness timeout')));
request.on('error',()=>{process.exitCode=1;});

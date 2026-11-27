'use strict';
// Creates and removes ONLY a randomly named test Compose project and its own data volume.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process'),net=require('node:net');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'booknest-compose-')),project='booknest-smoke-'+crypto.randomBytes(5).toString('hex'),password=crypto.randomBytes(24).toString('hex'),envFile=path.join(dir,'compose.env'),cwd=path.join(__dirname,'..');let attempted=false,proxyStarted=false;const proxyName=project+'-nginx';
 const args=['compose','-p',project,'--env-file',envFile,'-f',path.join(cwd,'compose.yaml')];
 function docker(extra){const result=spawnSync('docker',extra,{cwd,encoding:'utf8',env:process.env,maxBuffer:2*1024*1024});if(result.status!==0)throw Error('Docker operation failed: '+extra.slice(0,2).join(' ')+'\n'+(result.stderr||result.error?.message||''));return result.stdout.trim();}
 const compose=extra=>docker([...args,...extra]);
 const port=await new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',reject);server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(()=>resolve(p))})});
 await fs.writeFile(envFile,`ADMIN_PASSWORD='${password}'\nBOOKNEST_PORT=${port}\nSECURE_COOKIE=false\nPRICE_FETCH_ENABLED=false\n`,{mode:0o600,flag:'wx'});
 let cookie='';const base='http://127.0.0.1:'+port,request=(route,options={})=>fetch(base+route,{...options,headers:{...(cookie?{cookie}:{}),...options.headers}});
 async function ready(){const deadline=Date.now()+60000;while(Date.now()<deadline){try{const r=await request('/site/healthz');if(r.ok&&(await r.json()).ok)return;}catch{}await new Promise(resolve=>setTimeout(resolve,250));}throw Error('Compose service did not become ready.');}
 async function login(){const r=await request('/site/save.ashx?action=login',{method:'POST',headers:{'X-Admin-Pass':password}});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Path=\/site\//);cookie=r.headers.get('set-cookie').split(';')[0];}
 try{
  compose(['config','--quiet']);attempted=true;compose(['up','-d','--no-build']);await ready();
  let id=compose(['ps','-q','booknest-site']);assert.equal(docker(['inspect','--format','{{.Config.User}}',id]),'node');assert.equal(docker(['inspect','--format','{{.HostConfig.ReadonlyRootfs}}',id]),'true');
  assert.equal((await request('/')).status,404);let r=await request('/site',{redirect:'manual'});assert.equal(r.status,308);assert.equal(r.headers.get('location'),'/site/');
  for(const route of ['/site/','/site/style.css','/site/admin.js','/site/img/tugce1.jpg','/site/kitap.html?k=emare-sarmasik'])assert.equal((await request(route)).status,200,route);
  for(const route of ['/site/.env','/site/server.js','/site/.git/config','/site/catalog.sqlite'])assert.equal((await request(route)).status,404,route);
  await login();const d=await (await request('/site/save.ashx?action=content')).json();d.books[0].desc='Docker volume persistence proof';d.books[0].publisher='Compose Test';
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  r=await request('/site/save.ashx?action=upload',{method:'POST',headers:{'Content-Type':'image/png'},body:image});assert.equal(r.status,200);const upload=await r.json();d.books[0].cover=upload.path;
  r=await request('/site/save.ashx?action=save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});assert.equal(r.status,200);assert.equal((await r.json()).ok,true);
  const local=await (await request('/site/save.ashx?action=books&q='+encodeURIComponent(d.books[0].title))).json();assert.equal(local.fromCache,true);assert.equal(local.items[0].desc,d.books[0].desc);
  compose(['up','-d','--no-build','--force-recreate']);cookie='';await ready();const next=compose(['ps','-q','booknest-site']);assert.notEqual(next,id,'test must recreate the container, not just query the same process');await login();
  assert.equal((await (await request('/site/save.ashx?action=content')).json()).books[0].desc,d.books[0].desc);assert.equal((await request('/site/'+upload.path)).status,200);
  const stored=await (await request('/site/save.ashx?action=books&q='+encodeURIComponent(d.books[0].title))).json();assert.equal(stored.fromCache,true);assert.equal(stored.items[0].publisher,'Compose Test');
  cookie='';assert.equal((await request('/site/save.ashx?action=diagnostics')).status,401);
  const healthDeadline=Date.now()+30000;while(Date.now()<healthDeadline&&docker(['inspect','--format','{{.State.Health.Status}}',next])!=='healthy')await new Promise(resolve=>setTimeout(resolve,500));assert.equal(docker(['inspect','--format','{{.State.Health.Status}}',next]),'healthy');
  const proxyConfig=path.join(dir,'nginx.conf'),locations=(await fs.readFile(path.join(cwd,'deploy/docker/nginx-site-location.conf'),'utf8')).replace('127.0.0.1:8090','127.0.0.1:3000');
  await fs.writeFile(proxyConfig,'worker_processes 1;\npid /tmp/nginx.pid;\nerror_log /dev/stderr warn;\nevents {worker_connections 128;}\nhttp {access_log off; server {listen 3100; server_name thebooknest.online; location / {return 200 "existing-game-route";}\n'+locations+'\n}}\n',{mode:0o644});
  docker(['run','-d','--name',proxyName,'--network','container:'+next,'--mount','type=bind,src='+proxyConfig+',dst=/etc/nginx/nginx.conf,readonly','nginx:1.28-alpine']);proxyStarted=true;
  docker(['exec',proxyName,'nginx','-t']);
  docker(['exec',next,'node','-e',`const assert=require('node:assert/strict'),http=require('node:http');
    function request(route,method='GET',extra={}){return new Promise((resolve,reject)=>{const q=http.request({hostname:'127.0.0.1',port:3100,path:route,method,headers:{Host:'thebooknest.online',...extra}},r=>{let body='';r.on('data',b=>body+=b);r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body}));});q.on('error',reject);q.end();});}
    (async()=>{let r;for(let i=0;i<20;i++){try{r=await request('/site/healthz');if(r.status===200)break;}catch{}await new Promise(ok=>setTimeout(ok,100));}assert.equal(r.status,200);
    assert.equal((await request('/')).body,'existing-game-route');r=await request('/site?proxy=1');assert.equal(r.status,308);assert.equal(new URL(r.headers.location,'https://thebooknest.online').pathname,'/site/');assert.equal(new URL(r.headers.location,'https://thebooknest.online').search,'?proxy=1');
    r=await request('/site/');assert.equal(r.status,200);assert.match(r.body,/<title>/);r=await request('/site/save.ashx?action=login','POST',{'X-Admin-Pass':process.env.ADMIN_PASSWORD,Origin:'https://thebooknest.online'});assert.equal(r.status,200);assert.ok(r.headers['set-cookie'][0].includes('Path=/site/'));console.log('Nginx site routing and existing root route verified');})().catch(e=>{console.error(e.message);process.exitCode=1});`]);
  docker(['exec',next,'node','-e',"const fs=require('node:fs'); for(const p of ['/app/.env','/app/.git','/app/save.ashx','/app/bin','/app/downloads','/app/test']) if(fs.existsSync(p))process.exit(1); console.log('runtime-only image verified')"]);
  console.log('PASS: real Compose image, non-root/read-only runtime, /site routing/auth/upload, SQLite cache and image persistence after container recreation, protected files, healthy readiness and real Nginx /site routing with existing root route preserved.');
 }finally{if(proxyStarted){try{docker(['rm','-f',proxyName])}catch(error){console.error(error.message);process.exitCode=1}}if(attempted){try{compose(['down','--volumes','--remove-orphans'])}catch(error){console.error(error.message);process.exitCode=1}}await fs.rm(dir,{recursive:true,force:true});}
})().catch(error=>{console.error(error.message);process.exitCode=1});

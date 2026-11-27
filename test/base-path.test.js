const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {mkdtemp,readFile,writeFile,access,rm}=require('node:fs/promises');
const path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const ROOT=path.join(__dirname,'..');
function start(env){
 const child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,ADMIN_PASSWORD:'',ADMIN_PASSWORD_FILE:'',HOST:'127.0.0.1',PORT:'0',PRICE_FETCH_ENABLED:'false',...env}});let output='',errors='';
 const ready=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Server startup timed out: '+errors)),10000);
  child.stdout.on('data',b=>{output+=b;const m=output.match(/port (\d+)/);if(m){clearTimeout(timeout);resolve('http://127.0.0.1:'+m[1]);}});
  child.stderr.on('data',b=>{errors+=b;});child.once('error',e=>{clearTimeout(timeout);reject(e);});child.once('exit',code=>{clearTimeout(timeout);reject(Error('Server exited '+code+': '+errors));});
 });
 return {child,ready};
}
async function stop(child){if(!child||child.exitCode!==null)return child?.exitCode;return new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');});}
test('/site deployment: redirect, scoped sessions, private data, save/upload and restart persistence',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'booknest-prefix-')),password=crypto.randomBytes(24).toString('hex'),secret=path.join(dir,'admin-password');await writeFile(secret,password+'\n',{mode:0o600});
 let processState,base,cookie='';
 const env={BASE_PATH:'/site/',DATA_DIR:path.join(dir,'data'),ADMIN_PASSWORD_FILE:secret,SECURE_COOKIE:'true'};
 const request=(url,options={})=>fetch(base+url,{...options,headers:{...(cookie?{Cookie:cookie}:{}),...options.headers}});
 async function boot(){processState=start(env);base=await processState.ready;}
 async function login(){const response=await request('/site/save.ashx?action=login',{method:'POST',headers:{'X-Admin-Pass':password}});assert.equal(response.status,200);const setCookie=response.headers.get('set-cookie');assert.match(setCookie,/Path=\/site\//);assert.match(setCookie,/HttpOnly/);assert.match(setCookie,/SameSite=Strict/);assert.match(setCookie,/; Secure/);assert.doesNotMatch(setCookie,/Path=\/;/);cookie=setCookie.split(';')[0];}
 try{
  await boot();
  let r=await request('/site?from=book',{redirect:'manual'});assert.equal(r.status,308);assert.equal(r.headers.get('location'),'/site/?from=book');
  r=await request('/site',{method:'HEAD',redirect:'manual'});assert.equal(r.status,308);assert.equal(await r.text(),'');
  for(const route of ['/','/index.html','/healthz','/api/diagnostics','/siteevil/','/sites/','/site/.env','/site/server.js','/site/.data/catalog.sqlite'])assert.equal((await request(route)).status,404,route);
  r=await request('/site/healthz');assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
  r=await request('/site/healthz',{method:'HEAD'});assert.equal(r.status,200);assert.equal(await r.text(),'');
  const html=await (await request('/site/')).text();assert.match(html,/href="style.css"/);assert.match(html,/src="script.js"/);
  const asset=new URL('style.css',base+'/site/');r=await fetch(asset);assert.equal(r.status,200);assert.match(r.headers.get('content-type'),/text\/css/);
  const bookPage=await (await request('/site/kitap.html?k=emare-sarmasik')).text();assert.match(bookPage,/href="index.html"/);assert.match(bookPage,/src="book.js"/);
  assert.equal((await request('/site/save.ashx?action=diagnostics')).status,401);
  await login();
  const d=await (await request('/site/save.ashx?action=content')).json();d.books[0].publisher='Kalıcı alt yol yayınevi';d.books[0].desc='Yeniden başlatmada kalan Türkçe açıklama';
  const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  r=await request('/site/save.ashx?action=upload',{method:'POST',headers:{'Content-Type':'image/png'},body:image});assert.equal(r.status,200);const upload=await r.json();d.books[0].cover=upload.path;
  assert.equal((await request('/site/'+upload.path)).status,200);assert.equal((await request('/'+upload.path)).status,404);
  const encoded=JSON.stringify(d),proxyResponse=await new Promise((resolve,reject)=>{const proxied=require('node:http').request(base+'/site/save.ashx?action=save',{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(encoded),Host:'thebooknest.online',Origin:'https://thebooknest.online',Cookie:cookie}},response=>{let data='';response.on('data',b=>{data+=b;});response.on('end',()=>resolve({status:response.statusCode,data:JSON.parse(data)}));});proxied.once('error',reject);proxied.end(encoded);});assert.equal(proxyResponse.status,200);assert.equal(proxyResponse.data.ok,true);
  assert.equal((await request('/site/save.ashx?action=save',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify(d)})).status,403);
  let stored=await (await request('/site/save.ashx?action=books&q='+encodeURIComponent(d.books[0].title))).json();assert.equal(stored.fromCache,true);assert.equal(stored.items[0].publisher,d.books[0].publisher);
  r=await request('/site/save.ashx?action=prices&book=emare-sarmasik');assert.equal(r.status,200);assert.deepEqual(Object.keys(await r.json()).sort(),['checkedAt','offers','scope','searches']);
  assert.equal(await stop(processState.child),0,'SIGTERM should close HTTP and SQLite cleanly');await access(path.join(env.DATA_DIR,'catalog.sqlite'));
  cookie='';await boot();assert.equal((await request('/site/save.ashx?action=diagnostics')).status,401);await login();
  const reloaded=await (await request('/site/content.json')).json();assert.equal(reloaded.books[0].desc,d.books[0].desc);assert.equal((await request('/site/'+upload.path)).status,200);
  stored=await (await request('/site/save.ashx?action=books&q='+encodeURIComponent(d.books[0].title))).json();assert.equal(stored.fromCache,true);assert.equal(stored.items[0].publisher,d.books[0].publisher);
  r=await request('/site/save.ashx?action=logout',{method:'POST'});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/Path=\/site\/; Max-Age=0/);assert.equal((await request('/site/save.ashx?action=diagnostics')).status,401);
 }finally{await stop(processState?.child);await rm(dir,{recursive:true,force:true});}
});
async function failedStartup(env){return new Promise((resolve,reject)=>{const child=spawn(process.execPath,['server.js'],{cwd:ROOT,env:{...process.env,ADMIN_PASSWORD:'',ADMIN_PASSWORD_FILE:'',BASE_PATH:'',...env}});let stderr='';child.stderr.on('data',b=>{stderr+=b;});child.once('error',reject);child.once('close',code=>resolve({code,stderr}));});}
test('unsafe base paths and ambiguous/missing Docker secrets fail before startup without exposing credentials',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'booknest-config-')),password=crypto.randomBytes(24).toString('hex'),secret=path.join(dir,'secret');await writeFile(secret,password);
 try{
  for(const base of ['site','/site//','/site/../other','/site?x=1','https://example.com/site','/site%2fother','/site\\other']){const result=await failedStartup({BASE_PATH:base,ADMIN_PASSWORD:password});assert.equal(result.code,1);assert.match(result.stderr,/BASE_PATH/);assert.doesNotMatch(result.stderr,new RegExp(password));}
  let result=await failedStartup({ADMIN_PASSWORD:password,ADMIN_PASSWORD_FILE:secret});assert.equal(result.code,1);assert.match(result.stderr,/birlikte/);assert.doesNotMatch(result.stderr,new RegExp(password));
  result=await failedStartup({ADMIN_PASSWORD_FILE:path.join(dir,'missing')});assert.equal(result.code,1);assert.match(result.stderr,/okunamadı/);
  await writeFile(secret,'');result=await failedStartup({ADMIN_PASSWORD_FILE:secret});assert.equal(result.code,1);assert.match(result.stderr,/12 karakter/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

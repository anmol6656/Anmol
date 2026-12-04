const API='https://api.vercel.com';
const NAMES=new Set([
'vercel_save_token','vercel_connection_status','vercel_list_projects','vercel_list_deployments',
'vercel_list_sandboxes','vercel_create_sandbox','vercel_list_snapshots','vercel_run_sandbox_command',
'vercel_create_snapshot','vercel_delete_sandbox','vercel_delete_snapshot',
'vercel_extend_sandbox_timeout','vercel_stop_sandbox','vercel_get_session','vercel_list_sessions',
'vercel_get_sandbox','vercel_resume_sandbox','vercel_fork_sandbox','vercel_create_desktop_sandbox',
'vercel_screenshot','vercel_desktop_setup','vercel_desktop_mouse','vercel_desktop_keyboard',
'vercel_write_file','vercel_read_file','vercel_upload_file','vercel_download_file','vercel_set_defaults',
'vercel_share_file','vercel_fetch_url','vercel_delete_deployment'
]);
// Keep the dispatcher in sync with the manifest automatically.
try{for(const t of (chrome.runtime.getManifest()?.mcp_tools||[]))NAMES.add(t.name);}catch(e){}
const out=x=>({content:[{type:'text',text:JSON.stringify(x,null,2)}]});
const img=(data,mime)=>({content:[
  {type:'text',text:JSON.stringify({ok:true,mimeType:mime||'image/png',approxBytes:b64Bytes(data)})},
  {type:'image',data:data,mimeType:mime||'image/png'}
]});
const fail=e=>({isError:true,content:[{type:'text',text:(e.status?'Vercel API '+e.status+': ':'')+(e.message||String(e))}]});
const qs=o=>{const p=new URLSearchParams();for(const [k,v] of Object.entries(o||{}))if(v!==undefined&&v!==null&&v!=='')p.set(k,String(v));return p.toString();};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const shq=s=>"'"+String(s).replace(/'/g,"'\\''")+"'";
const num=v=>Number.isFinite(Number(v))?Number(v):0;
function b64enc(str){const bytes=new TextEncoder().encode(str);let s='';for(let i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return btoa(s);}
function mimeFor(p){if(/\.jpe?g$/i.test(p))return'image/jpeg';if(/\.gif$/i.test(p))return'image/gif';if(/\.webp$/i.test(p))return'image/webp';if(/\.svg$/i.test(p))return'image/svg+xml';return'image/png';}
function b64Bytes(s){const t=String(s).replace(/\s+/g,'');const pad=t.endsWith('==')?2:t.endsWith('=')?1:0;return Math.max(0,Math.floor(t.length*3/4)-pad);}
function b64ToBytes(s){
  let bin;
  try{bin=atob(String(s).replace(/\s+/g,''));}
  catch(e){throw Error('Invalid base64 content: '+e.message);}
  const out=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
  return out;
}
function bytesToB64(bytes){
  let bin='';const step=0x8000;
  for(let i=0;i<bytes.length;i+=step)bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+step));
  return btoa(bin);
}
async function sha256Hex(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
function safeShareFile(p){
  const f=String(p||'file.bin').replace(/^\.\//,'');
  if(!/^[A-Za-z0-9._\/-]{1,200}$/.test(f)||f.startsWith('/')||/(^|\/)\.\.(\/|$)/.test(f)||f.includes('//'))
    throw Error('file must be a safe relative path (letters, numbers, dot, underscore, dash, slash), max 200 chars.');
  return f;
}
async function waitDeployment(id,a={}){
  const q=qs({teamId:await team(a),slug:a.slug});
  let state='QUEUED',last={};
  for(let i=0;i<15;i++){
    last=await api('/v13/deployments/'+encodeURIComponent(id)+(q?'?'+q:''));
    state=last.readyState||state;
    if(['READY','ERROR','CANCELED'].includes(state))break;
    await sleep(1000);
  }
  return {state,last};
}
// Keep each shell argument well under Vercel's ~128 KB argv limit.
const WRITE_CHUNK=32*1024;
function validName(n,label='name'){
  if(typeof n!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(n))throw Error(label+' must be 1-128 characters using letters, numbers, _ or -.');
  return n;
}

// Vercel REST API with retry on transient network failures and rate limits.
async function api(path,opt={}){
  const {vercelToken}=await chrome.storage.local.get('vercelToken');
  if(!vercelToken)throw Error('No token configured. Use vercel_save_token.');
  const headers={Authorization:'Bearer '+vercelToken};
  if(opt.body!==undefined)headers['Content-Type']='application/json';
  let last;
  for(let attempt=0;attempt<4;attempt++){
    try{
      const r=await fetch(API+path,{method:opt.method||'GET',headers,body:opt.body===undefined?undefined:JSON.stringify(opt.body)});
      const raw=await r.text();
      let d={};
      try{d=raw?JSON.parse(raw):{};}catch{d={message:raw.slice(0,1500)};}
      if(!r.ok){
        const e=Object.assign(Error(d?.error?.message||d?.message||r.statusText),{status:r.status});
        if((r.status===429||r.status>=500)&&attempt<3){
          const seconds=Number(r.headers.get('retry-after'));
          await sleep(Number.isFinite(seconds)&&seconds>0?Math.min(seconds,30)*1000:400*(attempt+1));
          continue;
        }
        throw e;
      }
      return d;
    }catch(e){
      last=e;
      if(e&&e.status)throw e;
      if(attempt<3)await sleep(300*(attempt+1));
    }
  }
  throw last;
}

const MAX_NATIVE_TRANSFER_BYTES=25*1024*1024;
function safeRemoteDir(p){
  const s=String(p||'/vercel').replace(/\\/+$/,'')||'/';
  if(!s.startsWith('/')||s.includes('\\\\')||/[\\0\\r\\n]/.test(s)||s.split('/').some((x,i)=>i>0&&(!x||x==='.'||x==='..')))
    throw Error('remoteDir must be an absolute normalized directory path without . or .. segments.');
  return s;
}
function safeArchivePath(p,remoteDir){
  let s=String(p||'').replace(/^\\.\\/+/, '');
  if(s.startsWith('/')){
    const prefix=remoteDir==='/'?'/':remoteDir+'/';
    if(!s.startsWith(prefix))throw Error('Absolute remotePath must be inside remoteDir ('+remoteDir+'). Use a relative filename or a full path under that directory.');
    s=s.slice(prefix.length);
  }
  if(!s||s.includes('\\\\')||s.split('/').some(x=>!x||x==='.'||x==='..')||/[\\0\\r\\n]/.test(s))
    throw Error('remotePath must be a safe relative path (or an absolute path inside remoteDir); path segments . and .. are not allowed.');
  const enc=new TextEncoder().encode(s);
  if(enc.length>255)throw Error('remotePath is too long for a portable tar archive (255 UTF-8 bytes max).');
  return s;
}
function tarField(view,offset,length,value){
  const b=new TextEncoder().encode(String(value));
  if(b.length>length)throw Error('Tar header field is too long.');
  view.set(b.subarray(0,length),offset);
}
function tarOctal(view,offset,length,value){
  const s=Math.max(0,Number(value)||0).toString(8).padStart(length-1,'0')+'\0';
  tarField(view,offset,length,s);
}
function makeTar(entries){
  const chunks=[];
  for(const entry of entries){
    const name=entry.path;
    const encoded=new TextEncoder().encode(name);
    let shortName=name,prefix='';
    if(encoded.length>100){
      const split=name.lastIndexOf('/');
      if(split<1)throw Error('A remote filename is longer than the tar name limit.');
      prefix=name.slice(0,split);shortName=name.slice(split+1);
      if(new TextEncoder().encode(shortName).length>100||new TextEncoder().encode(prefix).length>155)
        throw Error('A remote file path is too long for a portable tar archive.');
    }
    const h=new Uint8Array(512),v=new DataView(h.buffer);
    tarField(h,0,100,shortName);
    tarOctal(h,100,8,0o644);tarOctal(h,108,8,0);tarOctal(h,116,8,0);
    tarOctal(h,124,12,entry.bytes.length);tarOctal(h,136,12,Math.floor(Date.now()/1000));
    h.fill(32,148,156);h[156]=48;
    tarField(h,257,6,'ustar\0');tarField(h,263,2,'00');
    if(prefix)tarField(h,345,155,prefix);
    let sum=0;for(const x of h)sum+=x;
    tarField(h,148,8,sum.toString(8).padStart(6,'0')+'\0 ');
    chunks.push(h,entry.bytes);
    const pad=(512-(entry.bytes.length%512))%512;
    if(pad)chunks.push(new Uint8Array(pad));
  }
  chunks.push(new Uint8Array(1024));
  const total=chunks.reduce((n,x)=>n+x.length,0),out=new Uint8Array(total);
  let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length;}
  return out;
}
// Portable gzip encoder using DEFLATE stored blocks. It avoids CompressionStream,
// Blob streams and other newer Web APIs so older Android WebViews remain supported.
function crc32(bytes){
  let crc=0xffffffff;
  for(let i=0;i<bytes.length;i++){
    crc^=bytes[i];
    for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  return (crc^0xffffffff)>>>0;
}
function gzipStored(bytes){
  const blockCount=Math.max(1,Math.ceil(bytes.length/65535));
  const out=new Uint8Array(10+bytes.length+blockCount*5+8);
  let p=0;
  out.set([0x1f,0x8b,0x08,0x00,0,0,0,0,0,0xff],p);p+=10;
  if(bytes.length===0){out[p++]=1;out[p++]=0;out[p++]=0;out[p++]=255;out[p++]=255;}
  for(let off=0;off<bytes.length;){
    const len=Math.min(65535,bytes.length-off),final=off+len===bytes.length;
    out[p++]=final?1:0;
    out[p++]=len&255;out[p++]=(len>>>8)&255;
    const inv=(~len)&0xffff;
    out[p++]=inv&255;out[p++]=(inv>>>8)&255;
    out.set(bytes.subarray(off,off+len),p);p+=len;off+=len;
  }
  const crc=crc32(bytes),size=bytes.length>>>0;
  for(let i=0;i<4;i++)out[p++]=(crc>>>(8*i))&255;
  for(let i=0;i<4;i++)out[p++]=(size>>>(8*i))&255;
  return out;
}
async function gzipBytes(bytes){return gzipStored(bytes);}
async function apiBinary(path,opt={}){
  const {vercelToken}=await chrome.storage.local.get('vercelToken');
  if(!vercelToken)throw Error('No token configured. Use vercel_save_token.');
  const headers={Authorization:'Bearer '+vercelToken,...(opt.headers||{})};
  let last;
  for(let attempt=0;attempt<4;attempt++){
    try{
      const r=await fetch(API+path,{method:opt.method||'GET',headers,body:opt.body});
      if(!r.ok){
        const raw=await r.text();let d={};
        try{d=raw?JSON.parse(raw):{};}catch{d={message:raw.slice(0,1000)};}
        const e=Object.assign(Error(d?.error?.message||d?.message||r.statusText),{status:r.status});
        if((r.status===429||r.status>=500)&&attempt<3){
          const seconds=Number(r.headers.get('retry-after'));
          await sleep(Number.isFinite(seconds)&&seconds>0?Math.min(seconds,30)*1000:400*(attempt+1));
          continue;
        }
        throw e;
      }
      return new Uint8Array(await r.arrayBuffer());
    }catch(e){
      last=e;if(e&&e.status)throw e;
      if(attempt<3)await sleep(300*(attempt+1));
    }
  }
  throw last;
}

async function team(args){
  const saved=await chrome.storage.local.get('vercelTeamId');
  return args.teamId||saved.vercelTeamId;
}
async function project(args){
  const saved=await chrome.storage.local.get('vercelProjectId');
  return args.projectId||args.project||saved.vercelProjectId;
}
function requireProject(id){
  if(!id)throw Error('projectId is required: pass projectId (or project) or set a default with vercel_save_token / vercel_set_defaults.');
  return id;
}

// Run a command in a session and return the raw API object.
async function cmd(a,command,args,cwd,timeout,opts={}){
  if(!a.sessionId)throw Error('sessionId is required.');
  const q=qs({teamId:await team(a),slug:a.slug});
  return api('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+'/cmd'+(q?'?'+q:''),{
    method:'POST',
    body:{command:command,args:Array.isArray(args)?args:[],cwd:cwd||'/vercel',wait:opts.wait!==false,logs:true,timeout:timeout||30000}
  });
}

// Vercel returns command output as a JSON-lines string in `message`.
function collect(d){
  const raw=typeof d?.message==='string'?d.message:JSON.stringify(d||{});
  let s='';
  for(const line of raw.split(/\r?\n/)){
    const t=line.trim();
    if(!t)continue;
    try{
      const o=JSON.parse(t);
      if(typeof o.data==='string')s+=o.data;
      else if(typeof o.text==='string')s+=o.text;
    }catch(e){if(!/^\s*[{[]/.test(line))s+=line+'\n';}
  }
  return s;
}
function b64(outText){return collect(outText).replace(/\s+/g,'');}

// Vercel caps each command's output at ~1500 chars. Read base64 in chunks, with a hard size limit.
const MAX_READ_BYTES=5*1024*1024;
async function readFileB64(a,path,cwd){
  const c=cwd||'/vercel';
  const stat=collect(await cmd(a,'sh',['-c',`if [ -f ${shq(path)} ]; then wc -c < ${shq(path)}; else echo MISSING; fi`],c,30000)).trim();
  if(/MISSING/.test(stat))throw Error('File not found: '+path);
  const bytes=Number(stat);
  if(!Number.isFinite(bytes))throw Error('Could not determine the size of '+path+': '+stat.slice(0,200));
  if(bytes>MAX_READ_BYTES)throw Error('File is too large ('+bytes+' bytes). Maximum is '+MAX_READ_BYTES+' bytes; use vercel_run_sandbox_command or vercel_read_file instead.');
  if(bytes===0)return '';
  const size=900,parallel=6,limit=Math.ceil(bytes*4/3)+size;
  const chunk=start=>cmd(a,'sh',['-c',`base64 -w0 ${shq(path)} | cut -c${start}-${start+size-1}`],c,60000).then(b64);
  const first=await chunk(1);
  if(!first)return '';
  if(first.length<size)return first;
  const parts=[first];
  for(let batchStart=1+size;batchStart<limit;batchStart+=size*parallel){
    const starts=[];
    for(let i=0;i<parallel;i++)starts.push(batchStart+i*size);
    const results=await Promise.all(starts.map(chunk));
    let done=false;
    for(const part of results){
      if(part)parts.push(part);
      if(part.length<size)done=true;
    }
    if(done)break;
  }
  return parts.join('');
}

const DESKTOP_SETUP=`if ! command -v xdotool >/dev/null 2>&1 || ! command -v import >/dev/null 2>&1 || ! command -v Xvfb >/dev/null 2>&1; then sudo -n apt-get update -qq >/dev/null 2>&1 || true; sudo -n DEBIAN_FRONTEND=noninteractive apt-get install -y -qq xdotool imagemagick xvfb x11-utils >/tmp/vercel-desktop-setup.log 2>&1 || true; fi; export DISPLAY=__DISPLAY__; if ! xdpyinfo >/dev/null 2>&1; then (Xvfb __DISPLAY__ -screen 0 1280x800x24 >/tmp/vercel-xvfb.log 2>&1 &); sleep 1; fi; echo DISPLAY=__DISPLAY__; command -v xdotool || echo NO_XDOTOOL; command -v import || echo NO_IMPORT; xdpyinfo >/dev/null 2>&1 && echo DISPLAY_OK || echo DISPLAY_MISSING`;
async function ensureDesktop(a,display){
  const d=await cmd(a,'sh',['-c',DESKTOP_SETUP.split(/__DISPLAY__/).join(String(display||':99'))],'/vercel',120000);
  return collect(d);
}

async function findChrome(a){
  const script=`for c in /vercel/chrome-linux64/chrome /usr/bin/chromium /usr/bin/google-chrome /usr/bin/chromium-browser; do if [ -x "$c" ]; then echo "$c"; exit 0; fi; done; command -v chromium || command -v google-chrome || echo NONE`;
  const lines=collect(await cmd(a,'sh',['-c',script],'/vercel',30000)).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  return lines.length?lines[lines.length-1]:'NONE';
}

async function run(name,a){
  if(name==='vercel_save_token'){
    if(typeof a.token!=='string'||a.token.length<10)throw Error('Valid token required.');
    await chrome.storage.local.set({vercelToken:a.token,...(a.teamId?{vercelTeamId:a.teamId}:{}),...(a.projectId?{vercelProjectId:a.projectId}:{})});
    try{const d=await api('/v2/user');return {saved:true,authenticated:true,user:d.user?.username||d.user?.email||'authenticated',token:'redacted'};}
    catch(e){await chrome.storage.local.remove('vercelToken');throw Error('Authentication failed; token was not retained: '+e.message);}
  }
  if(name==='vercel_set_defaults'){
    const patch={};
    if(a.teamId!==undefined)patch.vercelTeamId=a.teamId;
    if(a.projectId!==undefined)patch.vercelProjectId=a.projectId;
    if(!Object.keys(patch).length)throw Error('Provide teamId and/or projectId.');
    await chrome.storage.local.set(patch);
    const s=await chrome.storage.local.get(['vercelTeamId','vercelProjectId']);
    return {saved:true,defaultTeamId:s.vercelTeamId||null,defaultProjectId:s.vercelProjectId||null};
  }
  if(name==='vercel_connection_status'){
    const s=await chrome.storage.local.get(['vercelToken','vercelTeamId','vercelProjectId']);
    if(!s.vercelToken)return {connected:false,nextStep:'Call vercel_save_token.'};
    const d=await api('/v2/user');
    return {connected:true,user:d.user?.username||d.user?.email||'authenticated',defaultTeamId:s.vercelTeamId||null,defaultProjectId:s.vercelProjectId||null};
  }
  if(name==='vercel_list_projects'){
    const q=qs({teamId:await team(a),limit:a.limit||20,from:a.from,search:a.search});
    return api('/v9/projects'+(q?'?'+q:''));
  }
  if(name==='vercel_list_deployments'){
    const q=qs({projectId:a.projectId,project:a.project,teamId:await team(a),limit:a.limit||20,target:a.target});
    return api('/v6/deployments'+(q?'?'+q:''));
  }
  if(name==='vercel_list_sandboxes'){
    const tid=await team(a);
    if(!tid&&!a.slug)throw Error('teamId or team slug is required to list sandboxes.');
    const q=qs({project:requireProject(await project(a)),teamId:tid,slug:a.slug,limit:a.limit||20,status:a.status,
      sortBy:a.namePrefix?'name':undefined,namePrefix:a.namePrefix,cursor:a.cursor});
    return api('/v2/sandboxes'+(q?'?'+q:''));
  }
  if(name==='vercel_list_snapshots'){
    const q=qs({project:await project(a),name:a.name,teamId:await team(a),slug:a.slug,limit:Math.min(a.limit||20,50),cursor:a.cursor,sortOrder:a.sortOrder});
    return api('/v2/sandboxes/snapshots'+(q?'?'+q:''));
  }
  if(name==='vercel_create_sandbox'){
    const v=Number(a.resources?.vcpus??2),m=Number(a.resources?.memory??v*2048);
    if(!(v===1||(Number.isInteger(v)&&v>0&&v%2===0)))throw Error('vCPU must be 1 or an even positive number.');
    if(m!==v*2048)throw Error('Memory must equal vCPU × 2048 MB.');
    validName(a.name);
    const pid=requireProject(await project(a));
    const t=a.timeout===undefined?300000:Number(a.timeout);
    if(!Number.isFinite(t)||t<1000||t>2700000)throw Error('timeout must be between 1000 and 2700000 ms (45 minutes).');
    let arch=a.architecture||'amd64';
    if(arch==='x86_64'||arch==='x86-64')arch='amd64';
    if(arch!=='amd64'&&arch!=='arm64')throw Error('architecture must be amd64 or arm64.');
    const body={name:a.name,projectId:pid,region:a.region||'bom1',architecture:arch,resources:{vcpus:v,memory:m},timeout:t,persistent:a.persistent!==false};
    for(const k of ['ports','source','image','tags','env'])if(a[k]!==undefined)body[k]=a[k];
    const q=qs({teamId:await team(a),slug:a.slug});
    return api('/v4/sandboxes'+(q?'?'+q:''),{method:'POST',body});
  }
  if(name==='vercel_create_desktop_sandbox'){
    const v=Number(a.resources?.vcpus??2),m=Number(a.resources?.memory??v*2048);
    if(!(v===1||(Number.isInteger(v)&&v>0&&v%2===0)))throw Error('vCPU must be 1 or an even positive number.');
    if(m!==v*2048)throw Error('Memory must equal vCPU × 2048 MB.');
    validName(a.name);
    const pid=requireProject(await project(a));
    const t=a.timeout===undefined?1800000:Number(a.timeout);
    if(!Number.isFinite(t)||t<1000||t>2700000)throw Error('timeout must be between 1000 and 2700000 ms (45 minutes).');
    const body={name:a.name,projectId:pid,region:a.region||'bom1',architecture:'amd64',resources:{vcpus:v,memory:m},
      timeout:t,persistent:a.persistent!==false,
      image:a.image||'vercel-labs/screen-relay/sandbox-desktop',
      ports:a.ports||[3000,5900,6080]};
    if(a.tags!==undefined)body.tags=a.tags;
    const q=qs({teamId:await team(a),slug:a.slug});
    return api('/v4/sandboxes'+(q?'?'+q:''),{method:'POST',body});
  }
  if(name==='vercel_run_sandbox_command'){
    let exe=a.command,argv=Array.isArray(a.args)?a.args:[];
    if(!exe)throw Error('command is required.');
    if(!argv.length&&/\s/.test(String(exe).trim())){const original=String(exe);exe='sh';argv=['-c',original];}
    const d=await cmd(a,exe,argv,a.cwd||'/vercel',a.timeout,{wait:a.wait!==false});
    return {...d,output:collect(d),async:a.wait===false};
  }
  if(name==='vercel_extend_sandbox_timeout'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const d=Number(a.duration||1800000);
    if(!Number.isFinite(d)||d<1000)throw Error('duration must be at least 1000 ms.');
    const q=qs({teamId:await team(a),slug:a.slug});
    return api('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+'/extend-timeout'+(q?'?'+q:''),{method:'POST',body:{duration:d}});
  }
  if(name==='vercel_stop_sandbox'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const q=qs({teamId:await team(a),slug:a.slug});
    return api('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+'/stop'+(q?'?'+q:''),{method:'POST'});
  }
  if(name==='vercel_get_session'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const q=qs({teamId:await team(a),slug:a.slug});
    return api('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+(q?'?'+q:''));
  }
  if(name==='vercel_list_sessions'){
    const q=qs({project:a.project,sandbox:a.sandbox,sandboxId:a.sandboxId,teamId:await team(a),slug:a.slug,limit:a.limit||20,cursor:a.cursor});
    return api('/v2/sandboxes/sessions'+(q?'?'+q:''));
  }
  if(name==='vercel_get_sandbox'||name==='vercel_resume_sandbox'){
    validName(a.name);
    const q=qs({projectId:requireProject(await project(a)),teamId:await team(a),slug:a.slug,resume:name==='vercel_resume_sandbox'?true:a.resume});
    return api('/v2/sandboxes/'+encodeURIComponent(a.name)+(q?'?'+q:''));
  }
  if(name==='vercel_fork_sandbox'){
    validName(a.name,'source name');
    if(a.newName!==undefined)validName(a.newName,'newName');
    if(a.timeout!==undefined){const t=Number(a.timeout);if(!Number.isFinite(t)||t<1000||t>2700000)throw Error('timeout must be between 1000 and 2700000 ms (45 minutes).');}
    const q=qs({projectId:requireProject(await project(a)),teamId:await team(a),slug:a.slug});
    const body={name:a.newName||a.name};
    for(const k of ['timeout','persistent','resources','region','ports','tags','image','env'])if(a[k]!==undefined)body[k]=a[k];
    return api('/v2/sandboxes/'+encodeURIComponent(a.name)+'/fork'+(q?'?'+q:''),{method:'POST',body});
  }
  if(name==='vercel_create_snapshot'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const q=qs({teamId:await team(a),slug:a.slug});
    return api('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+'/snapshot'+(q?'?'+q:''),{method:'POST',body:a.expiration===undefined?{}:{expiration:a.expiration}});
  }
  if(name==='vercel_delete_sandbox'){
    if(a.confirm!==true)throw Error('Set confirm=true after verifying the exact sandbox name.');
    validName(a.name);
    const q=qs({projectId:requireProject(await project(a)),teamId:await team(a),slug:a.slug,deleteOrphanSnapshots:a.deleteOrphanSnapshots===true});
    return api('/v2/sandboxes/'+encodeURIComponent(a.name)+(q?'?'+q:''),{method:'DELETE'});
  }
  if(name==='vercel_delete_snapshot'){
    if(a.confirm!==true)throw Error('Set confirm=true after verifying the exact snapshot ID.');
    if(!a.snapshotId)throw Error('snapshotId is required.');
    const q=qs({teamId:await team(a),slug:a.slug});
    try{return await api('/v2/sandboxes/snapshots/'+encodeURIComponent(a.snapshotId)+(q?'?'+q:''),{method:'DELETE'});}
    catch(e){if(/expired or deleted/i.test(e.message||''))return {skipped:true,reason:'Snapshot already expired or deleted.',snapshotId:a.snapshotId};throw e;}
  }
  if(name==='vercel_desktop_setup'){
    if(!a.sessionId)throw Error('sessionId is required.');
    return {display:a.display||':99',setup:await ensureDesktop(a,a.display||':99')};
  }
  if(name==='vercel_desktop_mouse'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const display=a.display||':99';
    await ensureDesktop(a,display);
    const act=a.action||'click',x=num(a.x),y=num(a.y),x2=num(a.x2),y2=num(a.y2),button=num(a.button||1),amount=num(a.amount||1);
    if(act==='drag'&&(a.x2===undefined||a.y2===undefined))throw Error('x2 and y2 are required for drag.');
    let c;
    if(act==='move')c=`xdotool mousemove ${x} ${y}`;
    else if(act==='click')c=`xdotool mousemove ${x} ${y} click ${button}`;
    else if(act==='doubleclick')c=`xdotool mousemove ${x} ${y} click --repeat 2 --delay 100 ${button}`;
    else if(act==='mousedown')c=`xdotool mousedown ${button}`;
    else if(act==='mouseup')c=`xdotool mouseup ${button}`;
    else if(act==='drag')c=`xdotool mousemove ${x} ${y} mousedown ${button} mousemove ${x2} ${y2} mouseup ${button}`;
    else if(act==='scroll'){
      const scrollButton=a.direction==='down'?5:4;
      c=`xdotool mousemove ${x} ${y} click --repeat ${amount} ${scrollButton}`;
    }
    else throw Error('Unknown mouse action: '+act);
    const d=await cmd(a,'sh',['-c',`export DISPLAY=${shq(display)}; ${c}`],'/vercel',a.timeout||30000);
    return {action:act,output:collect(d)};
  }
  if(name==='vercel_desktop_keyboard'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const display=a.display||':99';
    await ensureDesktop(a,display);
    const act=a.action||'type';
    let c;
    if(act==='type')c=`xdotool type --clearmodifiers --delay 12 ${shq(a.text||'')}`;
    else if(act==='key'||act==='press'||act==='hotkey')c=`xdotool key --clearmodifiers ${shq(a.key||a.text||'')}`;
    else throw Error('Unknown keyboard action: '+act);
    const d=await cmd(a,'sh',['-c',`export DISPLAY=${shq(display)}; ${c}`],'/vercel',a.timeout||30000);
    return {action:act,output:collect(d)};
  }
  if(name==='vercel_screenshot'){
    if(!a.sessionId)throw Error('sessionId is required.');
    const path=a.path||('/vercel/screenshot-'+Date.now()+(a.format==='jpeg'?'.jpg':'.png'));
    const width=num(a.width||1280),height=num(a.height||800);
    const captureHeight=a.fullPage?Math.max(height,10000):height;
    let shell,meta={path,width,height,format:a.format||'png',fullPage:a.fullPage===true};
    if(a.url){
      const chrome=await findChrome(a);
      if(!chrome||chrome==='NONE')throw Error('No Chrome/Chromium binary in the sandbox. Install Chrome for Testing or call vercel_run_sandbox_command to install chromium.');
      meta.url=a.url;meta.chrome=chrome;
      shell=`${shq(chrome)} --headless --no-sandbox --disable-gpu --disable-dev-shm-usage --hide-scrollbars --window-size=${width},${captureHeight} --virtual-time-budget=5000 --screenshot=${shq(path)} ${shq(a.url)} > /tmp/vercel-screenshot.log 2>&1; echo EXIT=$?; if [ -s ${shq(path)} ]; then echo SCREENSHOT_OK; else echo SCREENSHOT_FAIL; tail -n 20 /tmp/vercel-screenshot.log; fi`;
    }else{
      const display=a.display||':99';
      await ensureDesktop(a,display);
      meta.display=display;
      shell=`export DISPLAY=${shq(display)}; if command -v import >/dev/null 2>&1; then import -window root ${shq(path)}; elif command -v scrot >/dev/null 2>&1; then scrot ${shq(path)}; else echo NO_DESKTOP_SCREENSHOT_TOOL; fi; if [ -s ${shq(path)} ]; then echo SCREENSHOT_OK; else echo SCREENSHOT_FAIL; fi`;
    }
    const stat=collect(await cmd(a,'sh',['-c',shell],'/vercel',a.timeout||120000));
    if(!/SCREENSHOT_OK/.test(stat))throw Error('Screenshot failed: '+stat.slice(0,800));
    const data=await readFileB64(a,path,'/vercel');
    if(!data)throw Error('Screenshot produced an empty file.');
    const mime=a.format==='jpeg'?'image/jpeg':'image/png';
    return {content:[{type:'text',text:JSON.stringify({ok:true,...meta,approxBytes:b64Bytes(data)})},{type:'image',data:data,mimeType:mime}]};
  }
  if(name==='vercel_share_file'){
    if(a.confirmPublic!==true)throw Error('Public sharing requires confirmPublic=true after the user approves making this file accessible by URL.');
    if(!a||typeof a.content!=='string')throw Error('content is required (text, or base64 when encoding="base64").');
    const bytes=b64ToBytes(a.encoding==='base64'?a.content:b64enc(a.content));
    if(!bytes.length)throw Error('content must not be empty.');
    if(bytes.length>5*1024*1024)throw Error('File is too large for an inline share ('+bytes.length+' bytes; max 5 MB). Use vercel_upload_file for large files inside a single sandbox.');
    const file=safeShareFile(a.file||'file.bin');
    const shareName=a.name||'antigem-file-share';
    if(!/^[a-z0-9][a-z0-9-]{0,62}$/.test(shareName))throw Error('name must be a lowercase DNS-safe project name (1-63 chars).');
    const body={files:[{file:file,data:bytesToB64(bytes),encoding:'base64'}]};
    if(a.project||a.projectId)body.project=a.project||a.projectId;
    else{body.name=shareName;body.projectSettings={framework:null};}
    if(a.target==='production')body.target='production';
    const q=qs({teamId:await team(a),slug:a.slug,forceNew:1});
    const d=await api('/v13/deployments'+(q?'?'+q:''),{method:'POST',body});
    if(!d||!d.id)throw Error('Deployment created but no id was returned.');
    const {state,last}=await waitDeployment(d.id,a);
    if(state==='ERROR'||state==='CANCELED')throw Error('Share deployment failed ('+state+'): '+String(last?.errorMessage||d.errorMessage||'').slice(0,300));
    const host=d.url||d.alias?.[0];
    if(!host)throw Error('Deployment is '+state+' but no URL was returned (id '+d.id+').');
    const url='https://'+String(host).replace(/^https?:\/\//,'')+'/'+file.split('/').map(encodeURIComponent).join('/');
    return {ok:true,url,deploymentId:d.id,file:file,bytes:bytes.length,sha256:await sha256Hex(bytes),readyState:state,cleanup:'Call vercel_delete_deployment with deploymentId when done.'};
  }
  if(name==='vercel_fetch_url'){
    if(!a.sessionId)throw Error('sessionId is required.');
    if(!a.url||!a.path)throw Error('url and path are required.');
    if(!/^https?:\/\//i.test(a.url))throw Error('url must start with http:// or https://.');
    const check=a.sha256?`printf '%s  %s\\n' ${shq(String(a.sha256).toLowerCase())} ${shq(a.path)} | sha256sum -c - && `:'';
    if(a.sha256&&!/^[a-fA-F0-9]{64}$/.test(a.sha256))throw Error('sha256 must be exactly 64 hex characters.');
    const extract=a.extract===true?`tar -xzf ${shq(a.path)} -C "$(dirname ${shq(a.path)})" && `:'';
    const shell=`mkdir -p "$(dirname ${shq(a.path)})" && curl -fsSL --retry 3 --connect-timeout 15 -o ${shq(a.path)} ${shq(a.url)} && test -s ${shq(a.path)} && ${check}${extract}echo FETCH_OK && echo BYTES=$(wc -c < ${shq(a.path)})`;
    const d=await cmd(a,'sh',['-c',shell],a.cwd||'/vercel',a.timeout||120000);
    const o=collect(d);
    if(!/FETCH_OK/.test(o))throw Error('Fetch failed: '+String(o).slice(0,500));
    const m=o.match(/BYTES=(\d+)/);
    return {ok:true,path:a.path,bytes:m?Number(m[1]):null,extracted:a.extract===true,output:String(o).slice(0,500)};
  }
  if(name==='vercel_delete_deployment'){
    if(a.confirm!==true)throw Error('Set confirm=true after verifying the deployment id/URL.');
    if(!a.deploymentId&&!a.url)throw Error('deploymentId or url is required.');
    const id=a.deploymentId||'deployment';
    const q=qs({teamId:await team(a),slug:a.slug,url:a.url});
    return api('/v13/deployments/'+encodeURIComponent(id)+(q?'?'+q:''),{method:'DELETE'});
  }
  if(name==='vercel_upload_local_files'){
    if(!a.sessionId)throw Error('sessionId is required.');
    if(!Array.isArray(a.files)||a.files.length<1||a.files.length>20)throw Error('files must contain 1-20 local files.');
    const remoteDir=safeRemoteDir(a.remoteDir||'/vercel');\n    const entries=[];let total=0;
    for(const f of a.files){
      if(!f||typeof f.localPath!=='string'||!f.localPath)throw Error('Each file needs localPath.');
      const stat=await chrome.antigem.stat({path:f.localPath});
      if(!stat.isFile)throw Error('Not a regular file: '+f.localPath);
      if(!Number.isFinite(Number(stat.size))||stat.size<0)throw Error('Could not determine file size: '+f.localPath);
      total+=Number(stat.size);
      if(total>MAX_NATIVE_TRANSFER_BYTES)throw Error('Combined upload limit is 25 MiB. Split the files into smaller batches.');
      const encoded=await chrome.antigem.readFile({path:f.localPath,encoding:'base64'});
      const bytes=b64ToBytes(encoded);
      if(bytes.length!==Number(stat.size))throw Error('File changed while being read: '+f.localPath);
      const fallback=f.localPath.split('/').filter(Boolean).pop()||'upload.bin';
      entries.push({path:safeArchivePath(f.remotePath||fallback,remoteDir),bytes});
    }
    const tar=makeTar(entries),gz=await gzipBytes(tar);
    const remoteDir=String(a.remoteDir||'/vercel');
    if(!remoteDir.startsWith('/')||/[\r\n\0]/.test(remoteDir))throw Error('remoteDir must be an absolute safe directory path.');
    const q=qs({teamId:await team(a),slug:a.slug});
    await apiBinary('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+'/fs/write'+(q?'?'+q:''),{
      method:'POST',headers:{'Content-Type':'application/gzip','xCwd':remoteDir},body:gz
    });
    return {ok:true,files:entries.map(e=>e.path),fileCount:entries.length,bytes:total,compressedBytes:gz.length,remoteDir,transfer:'single gzip-compressed tar request',compression:'DEFLATE stored blocks (works without CompressionStream)'};
  }
  if(name==='vercel_download_local_file'){
    if(!a.sessionId||!a.remotePath||!a.localPath)throw Error('sessionId, remotePath and localPath are required.');
    const q=qs({teamId:await team(a),slug:a.slug});
    const body=JSON.stringify({cwd:a.cwd||'/vercel',path:a.remotePath});
    const bytes=await apiBinary('/v2/sandboxes/sessions/'+encodeURIComponent(a.sessionId)+'/fs/read'+(q?'?'+q:''),{
      method:'POST',headers:{'Content-Type':'application/json'},body
    });
    if(bytes.length>MAX_NATIVE_TRANSFER_BYTES)throw Error('Download exceeds the 25 MiB local transfer limit.');
    const saved=await chrome.antigem.writeFile({path:a.localPath,data:bytesToB64(bytes),encoding:'base64'});
    return {ok:true,remotePath:a.remotePath,localPath:saved.path||a.localPath,bytes:bytes.length,sha256:await sha256Hex(bytes)};
  }
  if(name==='vercel_write_file'||name==='vercel_upload_file'){
    if(!a.sessionId)throw Error('sessionId is required.');
    if(!a.path||typeof a.content!=='string')throw Error('path and content are required.');
    const bytes=b64ToBytes(a.encoding==='base64'?a.content:b64enc(a.content));
    if(bytes.length>5*1024*1024)throw Error('Legacy content upload is limited to 5 MiB. Use vercel_upload_local_files for faster native file transfer.');
    const cwd=a.cwd||'/vercel',timeout=a.timeout||30000;
    // Vercel caps argv at ~128 KB and command output at ~1500 chars: write bounded
    // chunks and verify the final size with a separate short command.
    await cmd(a,'sh',['-c',`mkdir -p $(dirname ${shq(a.path)}) && : > ${shq(a.path)}`],cwd,timeout);
    for(let off=0;off<bytes.length;off+=WRITE_CHUNK){
      const part=bytes.subarray(off,off+WRITE_CHUNK);
      let bin='';for(let i=0;i<part.length;i++)bin+=String.fromCharCode(part[i]);
      const d=await cmd(a,'sh',['-c',`printf '%s' ${shq(btoa(bin))} | base64 -d >> ${shq(a.path)}`],cwd,timeout);
      const err=collect(d);
      if(/base64:|error:/i.test(err))throw Error('Write failed while uploading '+a.path+': '+err.slice(0,300));
    }
    const stat=collect(await cmd(a,'sh',['-c',`wc -c < ${shq(a.path)}`],cwd,timeout)).trim();
    const written=Number(stat);
    if(written!==bytes.length)throw Error(`Write verification failed for ${a.path}: expected ${bytes.length} bytes, got ${stat.slice(0,80)}.`);
    return {path:a.path,bytes:written,chunks:Math.max(1,Math.ceil(bytes.length/WRITE_CHUNK))};
  }
  if(name==='vercel_read_file'){
    if(!a.sessionId)throw Error('sessionId is required.');
    if(!a.path)throw Error('path is required.');
    // `cat` is silently truncated by the API's ~1500-char output cap; read in chunks instead.
    const data=await readFileB64(a,a.path,a.cwd||'/vercel');
    const u8=b64ToBytes(data||'');
    return {path:a.path,content:new TextDecoder().decode(u8),bytes:u8.length};
  }
  if(name==='vercel_download_file'){
    if(!a.sessionId)throw Error('sessionId is required.');
    if(!a.path)throw Error('path is required.');
    const data=await readFileB64(a,a.path,a.cwd||'/vercel');
    if(a.asImage)return img(data,a.mimeType||mimeFor(a.path));
    return {path:a.path,encoding:'base64',data:data};
  }
  throw Error('Unknown tool '+name);
}
chrome.runtime.onMessage.addListener((msg,sender,sendResponse)=>{
  if(msg?.type!=='mcp_tool_call'||!NAMES.has(msg.tool))return;
  (async()=>{
    try{const r=await run(msg.tool,msg.args||{});sendResponse(r&&r.content?r:out(r));}
    catch(e){sendResponse(fail(e));}
  })();
  return true;
});

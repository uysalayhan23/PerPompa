#!/usr/bin/env node
'use strict';
/* Pinned historical SOFT34 fixture, in-memory C/JS instrumentation only.
 * Positive evidence requires PC visits and completed IN/CLI/OUT per path.
 * Unvisited and right-censored paths remain NOT_RUN/REVIEW. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const oldC=path.join(__dirname,'v107-avr-stack-probe.c');
const oldGate=path.join(__dirname,'v107-avr-soft34-multi-contact-gate.cjs');
const overlay=path.join(__dirname,'v107-avr-soft47-atomic-overlay.h');
const pinned={c:'70b7d9fc8e0e53b07fb3b4a0cf7c81ef37c774e8',gate:'42079cf4fcb5dbb93e327a799a1f010c98f957d7',overlay:'a216b2689d285915fd666c50c9724bf7092f5a50'};
const profiles=[
 {hz:16000000,size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const must=(v,m)=>{if(!v)throw Error(m);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const blob=b=>crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
function readPinned(p,b){const bytes=fs.readFileSync(p);must(blob(bytes)===b,'PIN_RED_'+path.basename(p));return bytes.toString();}
function run(cmd,args){const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:30000,maxBuffer:12*1024*1024});must(!r.error&&r.status===0,'TOOL_RED_'+cmd);return r.stdout;}
function replaceOnce(s,a,b,label){must(s.split(a).length===2,'ANCHOR_RED_'+label);return s.replace(a,b);}
function pcs(dis){return [336,800,817,841].map(line=>{
 const re=new RegExp(`Peristaltic_Pump_Software_v1\\.07\\.ino:${line}\\n\\s*([0-9a-f]+):[^\\n]*\\bin\\s+r\\d+, 0x3f`,'g');
 const m=[...dis.matchAll(re)];must(m.length===1,'ATOMIC_PC_RED_'+line);
 return '0x'+m[0][1];
});}
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]);const code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT47_ATOMIC_TRACE '));
 must(rows.length>=8,'MISSING_REAL_FIXTURE_TRACE_'+rows.length);
 let completed=[0,0,0,0],seen=[0,0,0,0],censored=[0,0,0,0],restored=[0,0,0,0],cli=[0,0,0,0];
 let entries=0,exits=0,any=0,same=0;
 for(const row of rows){
  const f=Object.fromEntries(row.slice(20).split(' ').map(x=>x.split('=')));
  must(Number(f.bad)===0,'CALLBACK_OR_MASK_RED '+row);
  const ints=k=>{const v=f[k].split(',').map(Number);must(v.length===4&&v.every(Number.isInteger),'BAD_VECTOR_'+k);return v;};
  const h=ints('hits'),c=ints('cli'),o=ints('out'),r=ints('restored'),z=ints('censored');
  for(let i=0;i<4;i++){
   must(r[i]<=o[i]&&o[i]<=h[i]&&c[i]<=h[i]&&z[i]<=h[i]&&r[i]>=0,'MASK_RESTORE_RED_'+i);
   seen[i]+=h[i];completed[i]+=o[i];censored[i]+=z[i];restored[i]+=r[i];cli[i]+=c[i];
  }
  const v=f.vector.split('/').map(Number);
  must(v.length===2&&v[0]===v[1]&&v[0]>0&&Number(f.any)===v[0]+v[1], 'IRQ_CALLBACK_RED');
  entries+=v[0];exits+=v[1];any+=Number(f.any);same+=Number(f.same_step);
 }
 return{runs:rows.length,seen,cli,completed,restored,censored,entries,exits,any,same,
  verdict:seen.map((n,i)=>n===0?'NOT_RUN':restored[i]===n&&cli[i]===n?'OBSERVED_RESTORE':'REVIEW_PARTIAL')};
}
let tmp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 must(blob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))==='1ca53e176c34234ddb422caa1ba367ef6bedebe6','SOURCE_SHA_RED');
 const c=readPinned(oldC,pinned.c),gate=readPinned(oldGate,pinned.gate);
 readPinned(overlay,pinned.overlay);
 const sim=process.env.PERPOMPA_SOFT47_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()==='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','SIMAVR_COMMIT_RED');
 const lib=path.join(sim,'simavr','obj-'+run('gcc',['-dumpmachine']).trim(),'libsimavr.a');
 must(sha(fs.readFileSync(lib))==='62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998','SIMAVR_ARCHIVE_SHA_RED');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft47-'));
 const pcsByProfile=[];
 for(let i=0;i<2;i++){
  const elf=path.resolve(process.argv[2+i]),bin=path.join(tmp,`${i}.bin`);
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',['-O','binary','-j','.text','-j','.data',elf,bin]);
  const b=fs.readFileSync(bin),p=profiles[i];
  must(b.length===p.size&&sha(b)===p.sha,'FLASH_SHA_RED_'+p.hz);
  pcsByProfile.push(pcs(run(process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump',['-d','-l',elf])));
 }
 /* C fixture receives per-clock PCs through an environment profile applied
  * to each child run; SOFT34 executes both frequency profiles in one process.
  * The emitted trace records only execution, never infers absent paths. */
 let instr=replaceOnce(c,'#include "sim_avr.h"','#include "sim_avr.h"\n#include '+JSON.stringify(overlay),'INCLUDE');
 instr=replaceOnce(instr,'avr_loadcode(avr, image, (uint32_t)length, 0);',
  'avr_loadcode(avr, image, (uint32_t)length, 0);\n    S47 s47={0};s47_init(&s47,avr);','INIT');
 instr=replaceOnce(instr,'        avr_run(avr);',
  '        s47_before(&s47,avr);avr_run(avr);s47_after(&s47,avr);','STEP');
 instr=instr.replaceAll('avr_terminate(avr);','s47_emit(&s47);avr_terminate(avr);');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);
 const gateCode=replaceOnce(gate,"path.join(__dirname,'v107-avr-stack-probe.c')",JSON.stringify(tempC),'PROBE_PATH');
 const audit=path.join(tmp,'audit.log');
 /* Original SOFT34 runs 16 then 8 MHz. In-memory C gets separate PC sets via
  * F_CPU, which is supplied from the runtime avr->frequency at init. */
 const env={...process.env,PERPOMPA_SIMAVR_DIR:sim,PERPOMPA_SOFT47_AUDIT_LOG:audit,
  PERPOMPA_SOFT47_PC_336_16:pcsByProfile[0][0],PERPOMPA_SOFT47_PC_800_16:pcsByProfile[0][1],
  PERPOMPA_SOFT47_PC_817_16:pcsByProfile[0][2],PERPOMPA_SOFT47_PC_841_16:pcsByProfile[0][3],
  PERPOMPA_SOFT47_PC_336_8:pcsByProfile[1][0],PERPOMPA_SOFT47_PC_800_8:pcsByProfile[1][1],
  PERPOMPA_SOFT47_PC_817_8:pcsByProfile[1][2],PERPOMPA_SOFT47_PC_841_8:pcsByProfile[1][3]};
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,oldGate,...process.argv.slice(2)],
  {input:gateCode,env,encoding:'utf8',timeout:900000,maxBuffer:20*1024*1024});
 must(!r.error&&r.status===0&&r.stdout.includes('SOFT34_'),
  'SOFT34_BASELINE_RED '+r.status+' '+String(r.stderr).slice(-850)+' '+String(r.stdout).slice(-500));
 const result=parse(fs.readFileSync(audit,'utf8'));
 const original=fs.readFileSync(audit,'utf8');
 const mutants=[
  ['callback',original.replace(/any=(\d+)/,(_,n)=>'any='+(Number(n)+1))],
  ['restore',original.replace(/restored=(\d+),/,(_,n)=>'restored='+(Number(n)+100000)+',')],
  ['bad',original.replace(/bad=0/,'bad=1')],
  ['missing',original.replace(/^SOFT47_ATOMIC_TRACE.*\n/m,'')]
 ];
 for(const [name,mutant] of mutants){let caught=false;try{parse(mutant);}catch{caught=true;}must(caught,'NEGATIVE_NOT_CAUGHT_'+name);}
 console.log('SOFT47_REAL_ATOMIC_TRACE '+JSON.stringify(result));
 console.log('SOFT47_NEGATIVE_CLASSIFIER_4_4_CAUGHT');
 console.log('SOFT47_PHYSICAL_NOT_RUN SAME_AVR_RUN_UNOBSERVED_GAPS_REVIEW RELEASE_BLOCKED');
}catch(e){console.error('SOFT47_ATOMIC_PATH_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

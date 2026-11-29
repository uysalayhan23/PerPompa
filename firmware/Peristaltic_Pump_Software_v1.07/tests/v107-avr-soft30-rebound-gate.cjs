#!/usr/bin/env node
'use strict';
// SOFT-30: preserve SOFT-29/older executable oracles byte-for-byte; rebind
// only the current source, official FLASH SHA and sizes inside RAM at runtime.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const oldSource='e240b0439c981518f59e734da830fd1399ba9b58';
const newSource='e2a41352093d7b8e15a2db1c83f8cbdd511be16a';
const old16='48ba080b20081d69ef0166cf28c7a6dc63d60411060a25df1821abdf840f5061';
const old8='a0c8054b0f99d3a2b998a30ca939e6f7f7e0d1fc2e1a10812eea9a2f5c92a2d3';
const new16='118287e91549bcf935f500b63cfb30daf78cd14112db08987a84e622b02986b3';
const new8='f307f00db307405023c3e1a23f55d36c9829e68ad30022f73e815740839ee83e';
const gates=[
 {name:'v107-avr-soft29-close-pulse-gate.cjs',sha:'ea12a14c1384844a435735a035eeb97c94fa26bc',marker:'SOFT29_CLOSE_PULSE_GATE=96/96'},
 {name:'v107-avr-soft29-rebound-gate.cjs',sha:'5f03bdfa25c55d569c39698f77a667deaf44ed05',marker:'SOFT29_HISTORIC_ORACLES_REBOUND=450/450'}
];
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]);
const code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);
mod.filename=name;
mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
function check(ok,msg){if(!ok)throw Error(msg);}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function digest(b){return crypto.createHash('sha256').update(b).digest('hex');}
function repin(code,from,to,count,label){
 const n=code.split(from).length-1;
 check(n===count,`REPIN_COUNT_INVALID ${label} actual=${n}`);
 return code.split(from).join(to);
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node rebound current16.elf current8.elf');
 check(blob(fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino')))===newSource,
  'CURRENT_SOURCE_CHANGED');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft30-repin-'));
 const bins=[{file:path.resolve(process.argv[2]),size:27700,sha:new16},
  {file:path.resolve(process.argv[3]),size:27696,sha:new8}];
 for(let i=0;i<bins.length;i++){
  const bin=path.join(temp,`${i}.bin`);
  const r=cp.spawnSync(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',bins[i].file,bin],{timeout:15000});
  check(!r.error&&r.status===0,`OBJCOPY_FAIL ${i}`);
  const data=fs.readFileSync(bin);
  check(data.length===bins[i].size&&digest(data)===bins[i].sha,`OFFICIAL_FLASH_MISMATCH ${i}`);
 }
 for(const gate of gates){
  const file=path.join(__dirname,gate.name),original=fs.readFileSync(file);
  check(blob(original)===gate.sha,`HISTORIC_GATE_MODIFIED ${gate.name}`);
  let code=original.toString('utf8');
  code=repin(code,oldSource,newSource,1,`${gate.name}/SOURCE`);
  code=repin(code,old16,new16,1,`${gate.name}/FLASH16`);
  code=repin(code,old8,new8,1,`${gate.name}/FLASH8`);
  const nested=gate.name==='v107-avr-soft29-rebound-gate.cjs';
  code=repin(code,'27590','27700',nested?2:1,`${gate.name}/SIZE16`);
  code=repin(code,'27586','27696',nested?2:1,`${gate.name}/SIZE8`);
  const r=cp.spawnSync(process.execPath,['-e',bootstrap,file,...bins.map(x=>x.file)],{
   input:code,encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024,
   env:{...process.env,PERPOMPA_SOFT29_ONLY_GATE:''}
  });
  check(!r.error&&r.status===0&&r.stdout.includes(gate.marker),
   `GATE_FAILED ${gate.name} status=${r.status} `+
   `${String(r.stderr).slice(-1600)} ${String(r.stdout).slice(-800)}`);
  console.log(`SOFT30_REBOUND_${gate.name}=PASS ${gate.marker}`);
 }
 console.log('SOFT30_HISTORIC_ORACLES_REBOUND=546/546 AVR_SIM_PASS; ALL_ISR_PATHS_REVIEW; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT30_REBOUND_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

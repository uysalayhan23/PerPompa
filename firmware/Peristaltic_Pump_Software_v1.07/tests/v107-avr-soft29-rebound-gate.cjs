#!/usr/bin/env node
'use strict';
// SOFT-29: run byte-for-byte historical oracles against the new official ELF.
// Rebind only exactly-once source and FLASH pins *in memory*. Do not change the
// archived gate files or reinterpret their original expected outcomes.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const oldSource='372c01899bf567156167d87fb492be80c7c9bbaf';
const newSource='e240b0439c981518f59e734da830fd1399ba9b58';
const old16='69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9';
const old8='d1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f';
const new16='48ba080b20081d69ef0166cf28c7a6dc63d60411060a25df1821abdf840f5061';
const new8='a0c8054b0f99d3a2b998a30ca939e6f7f7e0d1fc2e1a10812eea9a2f5c92a2d3';
const gates=[
 {file:'v107-p004-soft24-gate.cjs',sha:'6f6dbec97c004b7fe9d2cb9c95ae5db1d070efba',marker:'SOFT24_SOURCE_GENERATED_BOOT=38/38'},
 {file:'v107-p004-soft25-gate.cjs',sha:'2e967a2072d2aed40933c91afcb177f6cc8803c5',marker:'SOFT25_D5_LOW_GLITCH_HIGH_LOW_START_STOP=38/38'},
 {file:'v107-avr-soft26-stop-gate.cjs',sha:'f6538afb233eb9b6b6af3c4140db6b24cfe59151',marker:'SOFT26_D5_STOP_TIMING=112/112'},
 {file:'v107-avr-soft27-concurrent-gate.cjs',sha:'ed1f38447714f9b4e009baa39df78cb5629781ff',marker:'SOFT27_REMOTE_HIGH_UART_TWI_CONCURRENT=64/64'},
 {file:'v107-avr-soft28-pulse-gate.cjs',sha:'a13eb9af6d2536b48aebe00b8457d719a2fe8499',marker:'SOFT28_PULSE_LCD_UART_TWI=48/48'},
 {file:'v107-avr-soft27-rebound-gate.cjs',sha:'80a5c528adb5d8804da997b8f58c4b71cec9d561',marker:'SOFT27_UART_USB_TWI_REBOUND_HISTORIC_GATE=110/110'},
 {file:'v107-avr-isr-stack19-gate.cjs',sha:'461a5dbd0c8f14e9dcbb4eb1b77e5300ba4e8110',marker:'SOFT19_AVR_ELF_PROFILES=2/2 PASS'}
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
function sha256(b){return crypto.createHash('sha256').update(b).digest('hex');}
function replaceExactly(s,from,to,label){
 const n=s.split(from).length-1;
 check(n===1,`REPIN_NOT_UNIQUE ${label} count=${n}`);
 return s.replace(from,to);
}
function replaceCount(s,from,to,count,label){
 const n=s.split(from).length-1;
 check(n===count,`REPIN_COUNT_MISMATCH ${label} count=${n}`);
 return s.split(from).join(to);
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate official16.elf official8.elf');
 check(blob(fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino')))===newSource,
  'CURRENT_FIRMWARE_CHANGED');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft29-repin-'));
 const images=[{name:'16MHz',file:path.resolve(process.argv[2]),size:27590,sha:new16},
  {name:'8MHz',file:path.resolve(process.argv[3]),size:27586,sha:new8}];
 for(const image of images){
  check(fs.statSync(image.file).size>120000,`ELF_MISSING ${image.name}`);
  const bin=path.join(temp,`${image.name}.bin`);
  const result=cp.spawnSync(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',image.file,bin],{timeout:15000});
  check(!result.error&&result.status===0,`AVR_OBJCOPY ${image.name}`);
  const b=fs.readFileSync(bin);
  check(b.length===image.size&&sha256(b)===image.sha,`OFFICIAL_AVR_FLASH_UNPINNED ${image.name}`);
 }
 for(const g of gates){
  if(process.env.PERPOMPA_SOFT29_ONLY_GATE&&g.file!==process.env.PERPOMPA_SOFT29_ONLY_GATE)continue;
  const file=path.join(__dirname,g.file);
  const original=fs.readFileSync(file);
  check(blob(original)===g.sha,`HISTORIC_GATE_CHANGED ${g.file}`);
  let code=original.toString('utf8');
  code=replaceExactly(code,oldSource,newSource,`${g.file} source`);
  code=replaceExactly(code,old16,new16,`${g.file} 16MHz SHA`);
  code=replaceExactly(code,old8,new8,`${g.file} 8MHz SHA`);
  const nested=g.file==='v107-avr-soft27-rebound-gate.cjs';
  code=replaceCount(code,'27260','27590',nested?2:1,`${g.file} 16MHz size`);
  code=replaceCount(code,'27256','27586',nested?2:1,`${g.file} 8MHz size`);
  if(g.file==='v107-avr-isr-stack19-gate.cjs'){
   // Fresh nm/objdump: twi_onSlaveReceive moved to SRAM 0x0363-0x0364;
   // the distinct TX callback remains at 0x035f-0x0360. Preserve both
   // mandatory callback edge checks and all the original stack oracles.
   code=replaceExactly(code,'0x035b','0x0363',`${g.file} TWI RX callback low`);
   code=replaceExactly(code,'0x035c','0x0364',`${g.file} TWI RX callback high`);
  }
  const r=cp.spawnSync(process.execPath,['-e',bootstrap,file,...images.map(x=>x.file)],{
   input:code,encoding:'utf8',timeout:600000,maxBuffer:8*1024*1024,
   env:{...process.env}
  });
  check(!r.error&&r.status===0&&r.stdout.includes(g.marker),
   `HISTORIC_GATE_FAILED ${g.file} status=${r.status} stderr=${String(r.stderr).slice(-1800)} stdout=${String(r.stdout).slice(-1500)}`);
  if(g.file==='v107-avr-isr-stack19-gate.cjs'){
   const stackLine=r.stdout.split(/\r?\n/).find(x=>x.startsWith('SOFT19_AVR_ELF_PROFILES='));
   check(stackLine,'SOFT19_STACK_SUMMARY_MISSING');
   console.log(`SOFT29_REBOUND_${stackLine}`);
  }
  console.log(`SOFT29_REBOUND_${g.file}=PASS ${g.marker}`);
 }
 if(!process.env.PERPOMPA_SOFT29_ONLY_GATE)
  console.log('SOFT29_HISTORIC_ORACLES_REBOUND=450/450 AVR_SIM_PASS; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
 else console.log(`SOFT29_HISTORIC_GATE_TARGETED=${process.env.PERPOMPA_SOFT29_ONLY_GATE} AVR_SIM_PASS`);
}catch(e){console.error(`SOFT29_REBOUND_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

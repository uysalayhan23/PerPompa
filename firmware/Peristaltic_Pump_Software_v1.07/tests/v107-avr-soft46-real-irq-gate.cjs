#!/usr/bin/env node
'use strict';
/* SHA-locked real firmware FLASH + bounded simavr IRQ_RUNNING mechanism QA.
 * The 250ms LCD-uninitialized window does not reach any of four atomic paths.
 * Never promote per-vector observation to all-path SREG continuity. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const cases=[
 {hz:16000000,flash:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,flash:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const lines=[336,800,817,841];
const simCommit='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const simLib='62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998';
const simUart='e4e51b9d6f77c1cffd9251fa6c2be548dea4494c372084c84044775b7e3a10f9';
const probeSha='7bdf5f6e822d871feb3936a2d83317efe53f62c0';
const must=(v,msg)=>{if(!v)throw Error(msg);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const blob=b=>crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
function run(cmd,args,expected=0){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:60000,maxBuffer:6*1024*1024});
 must(!r.error&&r.status===expected,'EXEC_RED_'+path.basename(cmd)+'_'+r.status+' '+String(r.stderr).slice(-200));
 return r.stdout;
}
function addresses(dis){
 return lines.map(line=>{
  const re=new RegExp(`(?:^|\\n)[^\\n]*Peristaltic_Pump_Software_v1\\.07\\.ino:${line}\\n\\s*([0-9a-f]+):[^\\n]*\\bin\\s+r\\d+, 0x3f`,'g');
  const matches=[...dis.matchAll(re)];
  must(matches.length===1,'ATOMIC_PC_UNIQUE_RED_'+line);
  return '0x'+matches[0][1];
 });
}
function fields(s){
 const l=s.split(/\r?\n/).find(x=>x.startsWith('SOFT46_REAL_ELF_IRQ '));
 must(l,'MISSING_IRQ_TRACE');
 return Object.fromEntries(l.slice(20).trim().split(/\s+/).map(x=>x.split('=')));
}
let tmp;
try {
 must(process.argv.length===4,'USAGE: gate official16.elf official8.elf');
 must(blob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))==='1ca53e176c34234ddb422caa1ba367ef6bedebe6','SOURCE_SHA_RED');
 const probe=path.join(__dirname,'v107-avr-soft46-real-irq-observer.c');
 must(blob(fs.readFileSync(probe))===probeSha,'PROBE_SOURCE_SHA_RED');
 const sim=process.env.PERPOMPA_SOFT46_STOCK_SIMAVR_DIR;
 must(sim,'SIMAVR_NOT_PROVISIONED');
 must(run('git',['-C',sim,'rev-parse','HEAD']).trim()===simCommit,'SIMAVR_COMMIT_RED');
 must(sha(fs.readFileSync(path.join(sim,'simavr','sim','avr_uart.c')))===simUart,'UART_SOURCE_SHA_RED');
 const machine=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr','obj-'+machine,'libsimavr.a');
 must(sha(fs.readFileSync(lib))===simLib,'SIMAVR_ARCHIVE_SHA_RED');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft46-realirq-'));
 const exe=path.join(tmp,'observer');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),probe,lib,'-lm','-o',exe]);
 let positives=0,negatives=0;
 for(let i=0;i<2;i++){
  const p=cases[i],elf=path.resolve(process.argv[2+i]),bin=path.join(tmp,p.hz+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',['-O','binary','-j','.text','-j','.data',elf,bin]);
  const image=fs.readFileSync(bin);
  must(image.length===p.flash&&sha(image)===p.sha,'OFFICIAL_FLASH_SHA_RED_'+p.hz);
  const dis=run(process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump',['-d','-l',elf]);
  const base=[bin,String(p.hz),...addresses(dis)];
  const log=run(exe,base),f=fields(log);
  const entry=Number(f.entry),exit=Number(f.exit),global=Number(f.global_events);
  must(Number(f.hz)===p.hz&&entry>0&&entry===exit&&global===entry+exit&&
    Number(f.vectors_seen)>0&&Number(f.bad)===0&&Number(f.same_step)===0,
    'REAL_IRQ_EVENT_RED_'+p.hz);
  must(f.atomic_hits==='0,0,0,0','UNEXPECTED_ATOMIC_REACH_REVIEW_'+p.hz);
  positives++;
  for(const key of ['PERPOMPA_SOFT46_BAD_PC','PERPOMPA_SOFT46_BAD_HALF_OPEN']){
    const r=cp.spawnSync(exe,base,{encoding:'utf8',timeout:60000,env:{...process.env,[key]:'1'}});
    must(!r.error&&r.status===2&&Number(fields(r.stdout).bad)>0,'NEGATIVE_ESCAPED_'+key+'_'+p.hz);
    negatives++;
  }
  console.log(`SOFT46_REAL_ELF_IRQ_${p.hz}=PASS ENTRY=${entry} EXIT=${exit} GLOBAL=${global} `+
    'FOUR_ATOMIC_PATHS=0/4 OBSERVED_NOT_RUN SAME_STEP_REENTRY=NOT_OBSERVED');
 }
 must(positives===2&&negatives===4,'MATRIX_RED');
 console.log('SOFT46_FIRMWARE_IRQ_CALLBACK_MECHANISM=2/2 PASS '+
  'PC_HALF_OPEN_MUTANTS=4/4 DETECTED FOUR_ATOMIC_PATHS=NOT_RUN '+
  'SAME_AVR_RUN_HIDDEN_GAPS=REVIEW ALL_PATHS_SREG=NOT_RUN PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT46_REAL_IRQ_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

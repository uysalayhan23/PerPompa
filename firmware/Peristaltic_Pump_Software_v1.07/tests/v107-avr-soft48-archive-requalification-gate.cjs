#!/usr/bin/env node
'use strict';
/* SOFT48: deterministic-path requalification; historical SOFT43 pins remain
 * untouched. A source commit match alone cannot qualify an .a archive. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const expectedCommit='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const expectedArchive='62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998';
const expectedFlash=[['369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',27712],
 ['477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',27708]];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const must=(v,s)=>{if(!v)throw Error(s);};
function run(executable,args){const r=cp.spawnSync(executable,args,{encoding:'utf8',timeout:30000});
 must(!r.error&&r.status===0,'TOOL_FAILED_'+executable);return r.stdout.trim();}
function qualify(commit,archive,flashes){
 must(commit===expectedCommit,'SIMAVR_SOURCE_COMMIT_RED');
 must(sha(archive)===expectedArchive,'SIMAVR_ARCHIVE_BINARY_RED');
 for(let i=0;i<2;i++)must(sha(flashes[i])===expectedFlash[i][0]&&
  flashes[i].length===expectedFlash[i][1],'FIRMWARE_FLASH_RED_'+i);
}
try{
 must(process.argv.length===5,'USAGE stock-simavr-dir official16.elf official8.elf');
 const dir=path.resolve(process.argv[2]),commit=run('git',['-C',dir,'rev-parse','HEAD']);
 const lib=path.join(dir,'simavr','obj-'+run('gcc',['-dumpmachine']),'libsimavr.a');
 const archive=fs.readFileSync(lib),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'soft48-flash-'));
 let flashes=[];
 try{
  for(let i=0;i<2;i++){
   const out=path.join(tmp,`flash${i}.bin`);
   run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
    ['-O','binary','-j','.text','-j','.data',path.resolve(process.argv[3+i]),out]);
   flashes.push(fs.readFileSync(out));
  }
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
 qualify(commit,archive,flashes);
 const negatives=[
  ()=>qualify('0'.repeat(40),archive,flashes),
  ()=>qualify(commit,Buffer.concat([archive,Buffer.from([0])]),flashes),
  ()=>qualify(commit,archive,[Buffer.concat([flashes[0],Buffer.from([0])]),flashes[1]]),
  ()=>qualify(commit,archive,[flashes[0],Buffer.concat([flashes[1],Buffer.from([0])])])
 ];
 for(let i=0;i<negatives.length;i++){let caught=false;try{negatives[i]();}catch{caught=true;}
  must(caught,'NEGATIVE_NOT_CAUGHT_'+i);}
 console.log('SOFT48_ARCHIVE_SOURCE_BINARY_FLASH=4/4 PINNED PASS');
 console.log('SOFT48_SOURCE_ARCHIVE_FLASH_NEGATIVES=4/4 EXPECTED_RED');
 console.log('SOFT43_HISTORICAL_BINARY_PINS_UNCHANGED; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT48_REQUALIFICATION=FAIL '+e.message);process.exitCode=2;}

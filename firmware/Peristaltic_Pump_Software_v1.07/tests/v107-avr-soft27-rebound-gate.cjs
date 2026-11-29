#!/usr/bin/env node
'use strict';
// SOFT-27: execute *unchanged historical oracle logic* against the current
// source/official ELF. Only the exact source/FLASH pins are rebound in memory.
// The original historical gate files and their earlier evidence stay immutable.
// This is executable AVR instruction emulation, NOT electrical/physical QA.
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const v106=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const oldSource='672d765a13068990efdd24f160602e41d6deea8f';
const newSource='372c01899bf567156167d87fb492be80c7c9bbaf';
const old16='c2d82b8a32bba640ed7461d1499d324017164cdb0ad2abc13f15206e7bf13f9f';
const old8='03f2ba6272825eb9b2b1c0aa86be279b9cbfb0a254c7e0e2c740249fb7b026ab';
const new16='69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9';
const new8='d1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f';
const gates=[
 {file:'v107-avr-uart-wire9600-gate.cjs',sha:'d43406b4347f969d8822cea2ff84abc5514dad39',
  marker:'SOFT17_9600BAUD_1042US=50/50 PASS',size16:'length:27238',size8:'length:27234'},
 {file:'v107-avr-soft22-entry-gate.cjs',sha:'034c87a4790c220c9a0ed163957722bb42abdf9e',
  marker:'SOFT22_GUARD_8_16=60/60 SIM_PASS',size16:'size:27238',size8:'size:27234'}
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
function replaceExactly(s,oldText,newText,label){
 const n=s.split(oldText).length-1;
 check(n===1,`REPIN_NOT_UNIQUE ${label} count=${n}`);
 return s.replace(oldText,newText);
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node gate official16.elf official8.elf');
 check(blob(fs.readFileSync(path.join(active,'Peristaltic_Pump_Software_v1.07.ino')))===newSource,
  'CURRENT_FIRMWARE_CHANGED');
 check(blob(fs.readFileSync(path.join(v106,'Peristaltic_Pump_Software_v1.06.ino')))==='957f963c1d4f59a04f18a896e9f6c92890061a49',
  'V106_FROZEN_CHANGED');
 const images=[{name:'16MHz',file:path.resolve(process.argv[2]),size:27260,sha:new16},
  {name:'8MHz',file:path.resolve(process.argv[3]),size:27256,sha:new8}];
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft27-repin-'));
 for(const image of images){
  check(fs.statSync(image.file).size>120000,`ELF_MISSING ${image.name}`);
  const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const bin=path.join(temp,`${image.name}.bin`);
  const output=cp.spawnSync(copy,['-O','binary','-j','.text','-j','.data',image.file,bin],
   {encoding:null,timeout:15000,maxBuffer:1024*1024});
  check(!output.error&&output.status===0,`AVR_OBJCOPY ${image.name}`);
  const bytes=fs.readFileSync(bin);
  check(bytes.length===image.size&&sha256(bytes)===image.sha,
   `OFFICIAL_AVR_FLASH_UNPINNED ${image.name}`);
 }
 for(const g of gates){
  const file=path.join(__dirname,g.file),original=fs.readFileSync(file);
  check(blob(original)===g.sha,`HISTORIC_GATE_SOURCE_CHANGED ${g.file}`);
  let s=original.toString('utf8');
  s=replaceExactly(s,oldSource,newSource,`${g.file} source`);
  s=replaceExactly(s,old16,new16,`${g.file} 16MHz FLASH`);
  s=replaceExactly(s,old8,new8,`${g.file} 8MHz FLASH`);
  s=replaceExactly(s,g.size16,g.size16.replace('27238','27260'),`${g.file} 16MHz size`);
  s=replaceExactly(s,g.size8,g.size8.replace('27234','27256'),`${g.file} 8MHz size`);
  const r=cp.spawnSync(process.execPath,['-e',bootstrap,file,...images.map(x=>x.file)],{
   input:s,encoding:'utf8',timeout:600000,maxBuffer:5*1024*1024,
   env:{...process.env}
  });
  check(!r.error&&r.status===0&&r.stdout.includes(g.marker),
   `REBOUND_GATE_FAILED ${g.file} status=${r.status} ${String(r.stderr).slice(-1100)} ${String(r.stdout).slice(-500)}`);
  process.stdout.write(r.stdout);
  console.log(`SOFT27_REBOUND_${g.file}=PASS CURRENT_AVR_SHA_PINNED ORIGINAL_ORACLE_UNMODIFIED`);
 }
 console.log('SOFT27_UART_USB_TWI_REBOUND_HISTORIC_GATE=110/110 SIM_PASS ONLY');
}catch(err){console.error(`SOFT27_REBOUND_GATE=FAIL ${err.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

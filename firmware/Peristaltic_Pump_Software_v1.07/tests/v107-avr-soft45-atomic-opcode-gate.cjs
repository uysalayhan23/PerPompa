#!/usr/bin/env node
'use strict';
/* SOFT-45 static AVR ELF opcode inventory only. NOT an IRQ_RUNNING callback
 * trace, whole-path SREG.I proof, or physical interrupt guarantee. */
const fs=require('node:fs'),cp=require('node:child_process');
const path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const source=path.join(root,'Peristaltic_Pump_Software_v1.07.ino');
const profiles=[
  {name:'16MHz',size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
  {name:'8MHz',size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const lines=[336,800,817,841];
function must(ok,msg){if(!ok)throw Error(msg);}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(bin,args){const r=cp.spawnSync(bin,args,{encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
  must(!r.error&&r.status===0,'AVR_TOOL_RED_'+String(r.stderr).slice(-200));return r.stdout;}
function inventory(disassembly){
  const found=[];
  for(const line of lines){
    const matches=[...disassembly.matchAll(new RegExp(`(?:^|\\n)[^\\n]*Peristaltic_Pump_Software_v1\\.07\\.ino:${line}\\n([^\\n]*)`,'g'))];
    must(matches.length===1,'SOURCE_LINE_UNIQUE_RED_'+line+'_'+matches.length);
    const hit=matches[0];
    must(/\bin\s+r\d+, 0x3f\b/.test(hit[1]),'ATOMIC_SREG_IN_RED_'+line);
    const after=disassembly.slice(hit.index+hit[0].length,hit.index+hit[0].length+250);
    must(/\bcli\b/.test(after),'ATOMIC_CLI_RED_'+line);
    found.push(line);
  }
  const out=(disassembly.match(/\bout\s+0x3f, r\d+\b/g)||[]).length;
  must(out>=4,'SREG_RESTORE_OUT_COUNT_RED');
  return {entries:found.length,out};
}
let tmp;
try{
  must(process.argv.length===4,'USAGE: gate official16.elf official8.elf');
  must(blob(fs.readFileSync(source))==='1ca53e176c34234ddb422caa1ba367ef6bedebe6','ACTIVE_SOURCE_SHA_RED');
  const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
  const objdump=process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump';
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft45-opcode-'));
  let negative=0;
  for(let i=0;i<2;i++){
    const elf=path.resolve(process.argv[i+2]),b=path.join(tmp,`${i}.bin`);
    run(objcopy,['-O','binary','-j','.text','-j','.data',elf,b]);
    const bytes=fs.readFileSync(b);
    must(bytes.length===profiles[i].size&&sha(bytes)===profiles[i].sha,'OFFICIAL_FLASH_RED_'+profiles[i].name);
    const dis=run(objdump,['-d','-l',elf]);
    const result=inventory(dis);
    for(const line of lines){
      const marker=new RegExp(`(Peristaltic_Pump_Software_v1\\.07\\.ino:${line}\\n[^\\n]*\\bin\\s+r\\d+, 0x3f)`);
      const bad=dis.replace(marker,`Peristaltic_Pump_Software_v1.07.ino:${line}\n    0000: 00 00 nop`);
      must(bad!==dis,'MUTANT_SETUP_RED_'+line);
      try{inventory(bad);throw Error('MUTANT_ESCAPED_'+line);}catch(e){
        must(String(e.message).startsWith('ATOMIC_SREG_IN_RED_'),'MUTANT_CLASSIFICATION_RED_'+line);negative++;
      }
    }
    console.log(`SOFT45_${profiles[i].name}_ATOMIC_OPCODE=4/4 SOURCE_LINES=${lines.join(',')} OUT_SREG_TOTAL=${result.out} FLASH_SHA=MATCH`);
  }
  must(negative===8,'MUTANT_MATRIX_RED');
  console.log('SOFT45_STATIC_ELF_ATOMIC_ENTRIES=8/8 PASS NEGATIVE_SREG_IN_REMOVALS=8/8 DETECTED; '+
    'IRQ_RUNNING_REAL_FIRMWARE=NOT_RUN SAME_AVR_RUN_GAPS=REVIEW ALL_PATHS_SREG=NOT_RUN '+
    'PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT45_ATOMIC_OPCODE_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

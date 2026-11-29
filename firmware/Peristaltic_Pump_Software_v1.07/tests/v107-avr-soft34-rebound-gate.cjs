#!/usr/bin/env node
'use strict';
/* SOFT-34 legitimate source fix: run prior source/FLASH-pinned AVR oracles
 * against a newly compiled firmware in memory. Never rewrite historical
 * test files or claim their old SHA refers to the new firmware. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const crypto=require('node:crypto'),os=require('node:os');
const root=path.resolve(__dirname,'..');
const previous={source:'e2a41352093d7b8e15a2db1c83f8cbdd511be16a',
 f16:'118287e91549bcf935f500b63cfb30daf78cd14112db08987a84e622b02986b3',
 f8:'f307f00db307405023c3e1a23f55d36c9829e68ad30022f73e815740839ee83e',
 size16:'27700',size8:'27696'};
const current={source:'1ca53e176c34234ddb422caa1ba367ef6bedebe6',
 f16:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',
 f8:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',
 size16:'27712',size8:'27708'};
const gates=[
 {name:'v107-avr-soft31-encoder-gate.cjs',sha:'938cba910d37385c4c125fa97d03bf0ccd137b0a',marker:'SOFT31_ENCODER_GATE=20/20'},
 {name:'v107-avr-soft32-menu-fault-gate.cjs',sha:'bff5f39e8a32a1ec206a8b606235ae2fc37b5159',marker:'SOFT32_MENU_FAULT_GATE=12/12'},
 {name:'v107-avr-soft33-stale-contact-gate.cjs',sha:'b87c50c7104ce10438ee28db9dbf6dc5122516be',marker:'SOFT33_STALE_CONTACT_GATE=8/8'},
 {name:'v107-avr-soft30-rebound-gate.cjs',sha:'09875294e873a9db2f1d9956ebee753eabc8f0a3',marker:'SOFT30_HISTORIC_ORACLES_REBOUND=546/546',nested:true}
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
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const blob=b=>crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function once(s,from,to,label){
 const count=s.split(from).length-1;
 check(count===1,`REPIN_ANCHOR_${label}_${count}`);
 return s.replace(from,to);
}
let tmp;
try{
 check(process.argv.length===4,'USAGE: rebound new16.elf new8.elf');
 check(blob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))===current.source,
  'ACTIVE_SOURCE_UNPINNED');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft34-rebound-'));
 const images=[path.resolve(process.argv[2]),path.resolve(process.argv[3])];
 for(const [i,file] of images.entries()){
  const b=path.join(tmp,`${i}.bin`);
  const result=cp.spawnSync(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',file,b],{timeout:15000});
  check(!result.error&&result.status===0,`OBJCOPY_${i}`);
  const image=fs.readFileSync(b);
  check(image.length===Number(i?current.size8:current.size16)&&
   sha(image)===(i?current.f8:current.f16),`FLASH_MISMATCH_${i}`);
 }
 let count=0;
 for(const gate of gates){
  const file=path.join(__dirname,gate.name),bytes=fs.readFileSync(file);
  check(blob(bytes)===gate.sha,`HISTORIC_GATE_CHANGED_${gate.name}`);
  let code=bytes.toString('utf8');
  if(gate.nested){
   code=once(code,`const newSource='${previous.source}'`,`const newSource='${current.source}'`,'WRAP_SRC');
   code=once(code,`const new16='${previous.f16}'`,`const new16='${current.f16}'`,'WRAP16');
   code=once(code,`const new8='${previous.f8}'`,`const new8='${current.f8}'`,'WRAP8');
   code=once(code,`size:${previous.size16},sha:new16`,`size:${current.size16},sha:new16`,'WRAP_SIZE16');
   code=once(code,`size:${previous.size8},sha:new8`,`size:${current.size8},sha:new8`,'WRAP_SIZE8');
   code=once(code,`'27590','${previous.size16}'`,`'27590','${current.size16}'`,'WRAP_NEST16');
   code=once(code,`'27586','${previous.size8}'`,`'27586','${current.size8}'`,'WRAP_NEST8');
  }else{
   code=once(code,previous.source,current.source,`${gate.name}/SOURCE`);
   code=once(code,previous.f16,current.f16,`${gate.name}/FLASH16`);
   code=once(code,previous.f8,current.f8,`${gate.name}/FLASH8`);
   code=once(code,previous.size16,current.size16,`${gate.name}/SIZE16`);
   code=once(code,previous.size8,current.size8,`${gate.name}/SIZE8`);
   /* Old SOFT-31/32 'fresh' oracle intentionally permitted Pulse START while
    * the cursor remained on menu item 8 (Save); that is the proven SOFT-34
    * defect. Rebaseline ONLY those six expected-run rows to fail-closed idle.
    * The original test files stay SHA-locked, and this is not an unchanged
    * historical PASS. The native SOFT-34 case covers new START on item 0. */
   if(gate.name==='v107-avr-soft31-encoder-gate.cjs'){
    code=once(code,"const finalRun=!locked&&scenario==='hold_to_pulse_fresh';",
     'const finalRun=false;','SOFT31_SAFETY_REBASELINE');
    code=once(code,"(fresh&&!locked?n('steps')>0:true)",
     "(fresh&&!locked?n('steps')===0:true)",'SOFT31_NO_PREMATURE_STEP');
   }
   if(gate.name==='v107-avr-soft32-menu-fault-gate.cjs'){
    code=once(code,"const expectedRun=!locked&&scenario==='hold_to_pulse_fresh';",
     'const expectedRun=false;','SOFT32_SAFETY_REBASELINE');
    code=once(code,"(!fresh?n('steps')===0:true)",
     "(n('steps')===0)",'SOFT32_NO_PREMATURE_STEP');
   }
  }
  /* Nested legacy oracles invoke avr-objdump by name. Keep the official
   * AVR toolchain on PATH when the caller supplies the pinned avr-objcopy. */
  const tool=process.env.PERPOMPA_AVR_OBJCOPY;
  const childPath=tool&&path.isAbsolute(tool)?
   path.dirname(tool)+path.delimiter+(process.env.PATH||''):process.env.PATH;
  const r=cp.spawnSync(process.execPath,['-e',bootstrap,file,...images],{
   input:code,encoding:'utf8',timeout:750000,maxBuffer:8*1024*1024,
   env:{...process.env,PATH:childPath}
  });
  check(!r.error&&r.status===0&&r.stdout.includes(gate.marker),
   `REBOUND_FAILED_${gate.name} STATUS=${r.status} `+
   `${String(r.stderr||'').slice(-1700)} ${String(r.stdout||'').slice(-900)}`);
  console.log(`SOFT34_REBOUND_${gate.name}=PASS ${gate.marker}`);count++;
 }
 check(count===4,'MATRIX');
 console.log('SOFT34_HISTORIC_AVR_REBASELINE=586/586 SIM_PASS (20+12+8+546); '+
  'SOFT31_SOFT32_FRESH_EXPECTED_START=INTENTIONALLY_REBASED_6_CASES; '+
  'SOURCE_REBOUND_IN_MEMORY_ONLY; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT34_REBOUND_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

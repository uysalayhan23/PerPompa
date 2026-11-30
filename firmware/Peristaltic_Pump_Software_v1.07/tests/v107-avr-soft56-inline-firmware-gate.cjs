#!/usr/bin/env node
'use strict';
/* SOFT-56: compare stock versus QA-only inline-I-hook simavr with the SAME
 * immutable SOFT34 real firmware encoder/D5/LCD/TWI/EEPROM C fixture.
 * Pinned historical .a, source, ELF, and prior gate files stay untouched.
 * This is a bounded equivalence witness, not universal model equivalence. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const here=__dirname,firmware=path.resolve(here,'..');
const oldGate=path.join(here,'v107-avr-soft34-multi-contact-gate.cjs');
const oldProbe=path.join(here,'v107-avr-stack-probe.c');
const overlay=path.join(here,'v107-avr-soft56-inline-firmware.h');
const pins={
 commit:'13d4ed32433ad7a37bb757b7e0f7dbb5373396c0',
 archive:'62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998',
 header:'bc80a00eab15bb24918c1b109e0d78956510d76b67076b5b452cb75dd9aa3b66',
 core:'f69e4b8b115d104ac09c65f5e4b3a6c879ed3d98787fe5b3594493ce047a8e45',
 irq:'dbeb86accf1d6b5c47dedb7b68e305a3f7609036d067f7d71bbaabafc0f67170',
 timer:'7512c06e04e5a25fff2177bd5c6245a0034f17ba977c90861f0ccc9df98fadee',
 oldGate:'42079cf4fcb5dbb93e327a799a1f010c98f957d7',
 oldProbe:'70b7d9fc8e0e53b07fb3b4a0cf7c81ef37c774e8',
 overlay:'03fb7bf56fadc3bdd8e01232a39a3dd7275274f5',
 ino:'1ca53e176c34234ddb422caa1ba367ef6bedebe6',
 flash:[
  {hz:16000000,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',size:27712},
  {hz:8000000,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',size:27708}
 ]};
const must=(ok,label)=>{if(!ok)throw Error(label);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const requireOnce=(source,needle,label)=>{
 must(source.split(needle).length===2,'S56_ANCHOR_RED_'+label);
 return source;
};
function run(cmd,args,options={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:120000,maxBuffer:12*1024*1024,...options});
 must(!r.error&&r.status===0,'S56_COMMAND_RED_'+cmd+'_'+r.status+'_'
  +String(r.stderr).slice(-1000)+'_'+String(r.stdout).slice(-500));
 return r.stdout.trim();
}
function witness(file){
 const lines=fs.readFileSync(file,'utf8').trim().split(/\r?\n/).filter(Boolean);
 return lines.map((s,i)=>{
  must(/^SOFT56_WITNESS steps=\d+ digest=[0-9a-f]{16} i_writes=\d+ i_flips=\d+ in_step_flips=\d+ transient=\d+ irq_any=\d+ irq_vector=\d+ irq_bad=\d+ irq_digest=[0-9a-f]{16} irq_end=\d+ irq_begin=\d+ irq_inside=\d+$/.test(s),
   'S56_BAD_WITNESS_'+i+'_'+s);
  return Object.fromEntries(s.split(' ').slice(1).map(x=>x.split('=')));
 });
}
function compare(a,b){
 must(a.length===b.length&&a.length>=20,'S56_WITNESS_COUNT_RED_'+a.length+'_'+b.length);
 for(let i=0;i<a.length;i++)
  for(const key of ['steps','digest','irq_any','irq_vector','irq_bad',
   'irq_digest','irq_end','irq_begin','irq_inside'])
   must(a[i][key]===b[i][key],'S56_STOCK_ALT_'+key.toUpperCase()+'_RED_'+i);
}
function selfTests(){
 const a=Array.from({length:26},(_,i)=>({steps:String(100+i),digest:'abcdef0123456789',
   i_writes:'0',i_flips:'0',in_step_flips:'0',transient:'0',
   irq_any:'8',irq_vector:'8',irq_bad:'0',irq_digest:'0123456789abcdef',
   irq_end:'4',irq_begin:'4',irq_inside:'0'}));
 compare(a,a.map(x=>({...x})));
 const changes=[
  [0,'steps','0'],[1,'digest','0000000000000000'],[2,'steps','-1'],
  [3,'digest','abcdef0123456780'],[4,'steps','101'],[5,'digest',''],
  [6,'steps','999999999'],[7,'digest','ffffffffffffffff'],
  [8,'irq_digest','1111111111111111'],[9,'irq_any','0'],
  [10,'irq_vector','0'],[11,'irq_end','0'],
  [12,'irq_begin','0'],[13,'irq_inside','1'],
  [14,'irq_bad','1']
 ];
 for(const [i,key,value]of changes){
  const b=a.map(x=>({...x}));b[i][key]=value;
  let caught=false;try{compare(a,b);}catch{caught=true;}
  must(caught,'S56_NEGATIVE_NOT_CAUGHT_'+i);
 }
 const begin=23,end=36,points=[begin-1,begin,end-1,end,end+1];
 const valid=x=>x>=begin&&x<end;
 must(points.map(x=>+valid(x)).join(',')==='0,1,1,0,0','S56_HALF_OPEN_BASE_RED');
 const mutants=[x=>x>begin&&x<end,x=>x>=begin&&x<=end,
  x=>x>begin&&x<=end,x=>x>=begin,x=>x<end,x=>x<=end,
  x=>x>begin,x=>x===begin||x===end];
 for(let i=0;i<mutants.length;i++)must(points.some(x=>valid(x)!==mutants[i](x)),
  'S56_HALF_OPEN_NEGATIVE_NOT_CAUGHT_'+i);
 must(!valid(end)&&valid(begin)&&valid(end-1),
  'S56_CALLBACK_STEP_END_MASK_CONFLATED_RED');
 return{mutants:changes.length,halfOpen:mutants.length};
}
let temp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 const sim=process.env.PERPOMPA_SOFT47_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD'])===pins.commit,'S56_SIMAVR_COMMIT_RED');
 const src=path.join(sim,'simavr','sim');
 for(const [key,name]of Object.entries({header:'sim_core.h',core:'sim_core.c',
  irq:'sim_interrupts.c',timer:'sim_cycle_timers.c'}))
  must(sha(fs.readFileSync(path.join(src,name)))===pins[key],'S56_SOURCE_SHA_RED_'+key);
 const stock=path.join(sim,'simavr','obj-'+run('gcc',['-dumpmachine']),'libsimavr.a');
 must(sha(fs.readFileSync(stock))===pins.archive,'S56_STOCK_ARCHIVE_SHA_RED');
 for(const [filename,key]of [[oldGate,'oldGate'],[oldProbe,'oldProbe'],[overlay,'overlay'],
  [path.join(firmware,'Peristaltic_Pump_Software_v1.07.ino'),'ino']])
  must(blob(fs.readFileSync(filename))===pins[key],'S56_IMMUTABLE_BLOB_RED_'+key);
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft56-'));
 for(let i=0;i<2;i++){
  const output=path.join(temp,'flash'+i+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',path.resolve(process.argv[i+2]),output]);
  const b=fs.readFileSync(output);
  must(b.length===pins.flash[i].size&&sha(b)===pins.flash[i].sha,
   'S56_FLASH_SHA_RED_'+pins.flash[i].hz);
 }
 const patched=fs.readFileSync(path.join(src,'sim_core.h'),'utf8');
 const anchor='avr->sreg[flag] = ival;';
 requireOnce(patched,anchor,'sreg');
 const changed=patched
  .replace('static inline void avr_sreg_set(avr_t * avr, uint8_t flag, uint8_t ival)',
   'extern void perpompa_s55_sreg_hook(avr_t *,uint8_t,uint8_t);\n'+
   'static inline void avr_sreg_set(avr_t * avr, uint8_t flag, uint8_t ival)')
  .replace('if (flag == S_I) {',
   'uint8_t soft55_prev_i = avr->sreg[S_I];\n\tif (flag == S_I) {')
  .replace(anchor,anchor+'\n\tif (flag == S_I)\n\t\tperpompa_s55_sreg_hook(avr, soft55_prev_i, ival);');
 must(changed.includes('perpompa_s55_sreg_hook(avr, soft55_prev_i, ival);'),
  'S56_INLINE_PATCH_RED');
 fs.writeFileSync(path.join(temp,'sim_core.h'),changed);
 const includes=['-I',temp,'-I',src,'-I',path.join(sim,'simavr'),
  '-I',path.join(sim,'shared'),'-I',path.join(sim,'simavr','sim','avr')];
 const flags=['-std=gnu11','-O2','-g','-Wall','-Wextra','-Werror',
  '-Wno-unused-parameter','-Wno-unused-result','-Wno-missing-field-initializers',
  '-Wno-sign-compare',...includes];
 const objects=[];
 for(const name of ['sim_core.c','sim_interrupts.c']){
  fs.copyFileSync(path.join(src,name),path.join(temp,name));
  const obj=path.join(temp,name.replace('.c','.o'));
  run('gcc',[...flags,'-c',path.join(temp,name),'-o',obj]);objects.push(obj);
 }
 const alternate=path.join(temp,'libsimavr-soft56-qa.a');
 fs.copyFileSync(stock,alternate);
 run('ar',['rcs',alternate,...objects]);
 const members=run('ar',['t',alternate]).split(/\r?\n/);
 for(const obj of objects)must(members.filter(x=>x===path.basename(obj)).length===1,
  'S56_DUPLICATE_MEMBER_RED_'+obj);
 must(sha(fs.readFileSync(stock))===pins.archive,'S56_STOCK_ARCHIVE_MUTATED_RED');
 const originalC=fs.readFileSync(oldProbe,'utf8');
 const include='#include "sim_avr.h"';
 const boot='    avr_loadcode(avr, image, (uint32_t)length, 0);';
 requireOnce(originalC,include,'probe_include');
 requireOnce(originalC,'        avr_run(avr);','probe_step');
 requireOnce(originalC,boot,'probe_boot');
 const generatedC=originalC
  .replace(include,include+'\n#include '+JSON.stringify(overlay))
  .replace(boot,boot+'\n    soft56_register_irq(avr);')
  .replace('        avr_run(avr);',
   '        soft56_before_run(avr);\n        avr_run(avr);\n        soft56_after_run(avr);');
 const copyC=path.join(temp,'soft56-stack-qa.c');
 fs.writeFileSync(copyC,generatedC);
 const originalJs=fs.readFileSync(oldGate,'utf8');
 const libAnchor='const lib=path.join(sim,\'simavr\',`obj-${run(\'gcc\',[\'-dumpmachine\']).trim()}`,\'libsimavr.a\');';
 const probeAnchor="path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe";
 requireOnce(originalJs,libAnchor,'gate_archive');
 requireOnce(originalJs,probeAnchor,'gate_probe');
 const wrapper=String.raw`
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const source=process.argv[1],orig=fs.readFileSync(source,'utf8');
const archive=process.env.PERPOMPA_SOFT56_ALT_ARCHIVE;
const probe=process.env.PERPOMPA_SOFT56_QA_C_SOURCE;
const oldLib=${JSON.stringify(libAnchor)};
const oldProbe=${JSON.stringify(probeAnchor)};
if(orig.split(oldLib).length!==2||orig.split(oldProbe).length!==2)throw Error('S56_GATE_ANCHOR_RED');
const changed=orig.replace(oldLib,archive?"const lib=process.env.PERPOMPA_SOFT56_ALT_ARCHIVE;":oldLib)
 .replace(oldProbe,"process.env.PERPOMPA_SOFT56_QA_C_SOURCE,lib,'-lm','-o',probe");
const m=new Module(source,module);m.filename=source;m.paths=Module._nodeModulePaths(path.dirname(source));
m._compile(changed,source);
`;
 const opts={PERPOMPA_SIMAVR_DIR:sim,PERPOMPA_SOFT56_QA_C_SOURCE:copyC};
 const snapshots=[];
 for(const [name,archive]of [['STOCK',''],['INLINE_QA',alternate]]){
  const witnessPath=path.join(temp,name+'.witness');
  const r=cp.spawnSync(process.execPath,['-e',wrapper,oldGate,
   path.resolve(process.argv[2]),path.resolve(process.argv[3])],
   {encoding:'utf8',timeout:1000*60*18,maxBuffer:16*1024*1024,
    env:{...process.env,...opts,PERPOMPA_SOFT56_ALT_ARCHIVE:archive,
     PERPOMPA_SOFT56_WITNESS:witnessPath}});
  must(!r.error&&r.status===0,'S56_'+name+'_FIXTURE_RED_'+r.status+'_'
   +String(r.stderr).slice(-1200)+'_'+String(r.stdout).slice(-1200));
  const summaries=r.stdout.split(/\r?\n/).filter(s=>s.startsWith('SOFT34_PASS ')||
   s.startsWith('SOFT34_GPIO_MATRIX=')||s.startsWith('SOFT34_4PLUS_'));
  must(summaries.filter(s=>s.startsWith('SOFT34_PASS ')).length===8&&
   summaries.some(s=>s.startsWith('SOFT34_GPIO_MATRIX=8/8 SIM_PASS REBOOT=8/8')),
   'S56_'+name+'_POSITIVE_REBOOT_MISSING_RED');
  const traces=witness(witnessPath);
  must(traces.length===26,'S56_'+name+'_WITNESS_EXPECTED_26_RED_'+traces.length);
  snapshots.push({name,summary:summaries,traces});
 }
 const [baseline,qa]=snapshots;
 must(JSON.stringify(baseline.summary)===JSON.stringify(qa.summary),
  'S56_EXTERNAL_D5_TWI_ENCODER_EEPROM_DIFF_RED');
 compare(baseline.traces,qa.traces);
 must(baseline.traces.every(x=>+x.i_writes===0&&+x.i_flips===0),
  'S56_STOCK_UNEXPECTED_INLINE_HOOK_RED');
 must(baseline.traces.every(x=>+x.irq_bad===0&&+x.irq_any===+x.irq_vector&&
   +x.irq_any>0&&+x.irq_inside===0&&
   +x.irq_any===+x.irq_end + +x.irq_begin),
  'S56_STOCK_IRQ_CALLBACK_PC_CYCLE_VECTOR_RED');
 const writes=qa.traces.reduce((a,x)=>a+BigInt(x.i_writes),0n);
 const flips=qa.traces.reduce((a,x)=>a+BigInt(x.i_flips),0n);
 const transients=qa.traces.reduce((a,x)=>a+BigInt(x.transient),0n);
 must(writes>0n&&flips>0n,'S56_QA_INLINE_HOOK_NOT_REACHED_RED');
 const negatives=selfTests();
 console.log('SOFT56_STOCK_ALT_FIRMWARE_EQUIVALENCE=26/26 BOUNDED_SCENARIO_WITNESSES'+
  ' PC_CYCLE_SREG_GPIO_UART_TWI_IRQ_VECTOR_CALLBACK_SHA=EXACT; OPERATOR=8/8 REBOOT=8/8'+
  ' SHORT_D5=4/4 NO_STALL=2/2 NO_SAVE=4/4 SELF_TEST=2/2');
 console.log('SOFT56_INLINE_REAL_FIRMWARE_I_WRITES='+writes+' I_FLIPS='+flips+
  ' SAME_STEP_RETURN_I_TRANSIENTS='+transients+' OBSERVED_IN_QA_ARCHIVE; '+
  'STOCK_INNER_FUNCTIONS=NOT_PROVEN');
 console.log('SOFT56_EQUIVALENCE_NEGATIVES='+negatives.mutants+'/'+negatives.mutants+
  ' EXPECTED_RED HALF_OPEN='+negatives.halfOpen+'/'+negatives.halfOpen+
  ' EXPECTED_RED; SOURCE_ARCHIVE_FLASH_SHA=LOCKED');
 console.log('SOFT56_ALT_SCOPE=SOFT34_SUBSET_ONLY; SOFT54_18_OPERATOR_ALT=NOT_RUN; '+
  'SOFT53_8_SHORT_REBOOT_ALT=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(error){
 console.error('SOFT56_INLINE_FIRMWARE_GATE=FAIL '+error.message);
 process.exitCode=2;
}finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

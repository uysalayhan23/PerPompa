#!/usr/bin/env node
'use strict';
/* SOFT-57 disposable QA only. Re-run the COMPLETE SHA-pinned SOFT54 operator
 * and SOFT53 short-reboot gates with the original and a separately instrumented
 * archive. Intercept generated, disposable C / link argv only; never edit old
 * gates, fixtures, stock simavr or firmware. Equality is bounded to these runs. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const here=__dirname,root=path.resolve(here,'..');
const pins={
 sim:'13d4ed32433ad7a37bb757b7e0f7dbb5373396c0',
 archive:'62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998',
 core:'f69e4b8b115d104ac09c65f5e4b3a6c879ed3d98787fe5b3594493ce047a8e45',
 irq:'dbeb86accf1d6b5c47dedb7b68e305a3f7609036d067f7d71bbaabafc0f67170',
 header:'bc80a00eab15bb24918c1b109e0d78956510d76b67076b5b452cb75dd9aa3b66',
 soft56:'03fb7bf56fadc3bdd8e01232a39a3dd7275274f5',
 soft54:'f73c94f290688e3d94a256e1ebdb2b4b5a982bd2',
 soft53r:'1aebda227cfc47f3576acdcb37cdb90391f398a6',
 ino:'1ca53e176c34234ddb422caa1ba367ef6bedebe6',
 flash:[['369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',27712],
        ['477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',27708]]
};
const must=(x,s)=>{if(!x)throw Error(s);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const readPin=(file,hash,isBlob=true)=>{const b=fs.readFileSync(file);
 must((isBlob?blob(b):sha(b))===hash,'S57_PIN_RED_'+path.basename(file));return b;};
function run(cmd,args,opts={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:30000,maxBuffer:15*1024*1024,...opts});
 must(!r.error&&r.status===0,'S57_TOOL_RED_'+cmd+'_'+r.status+' '+String(r.stderr).slice(-500));
 return r.stdout.trim();
}
/* The SAME strict external stream as SOFT56; no model of hidden events is
 * used as an expected truth for real firmware. */
function witnesses(file){
 const lines=fs.readFileSync(file,'utf8').trim().split(/\r?\n/).filter(Boolean);
 return lines.map((line,i)=>{
  must(/^SOFT56_WITNESS steps=\d+ digest=[0-9a-f]{16} i_writes=\d+ i_flips=\d+ in_step_flips=\d+ transient=\d+ irq_any=\d+ irq_vector=\d+ irq_bad=\d+ irq_digest=[0-9a-f]{16} irq_end=\d+ irq_begin=\d+ irq_inside=\d+$/.test(line),
   'S57_BAD_WITNESS_'+i);
  return Object.fromEntries(line.split(' ').slice(1).map(x=>x.split('=')));
 });
}
const keys=['steps','digest','irq_any','irq_vector','irq_bad','irq_digest','irq_end','irq_begin','irq_inside'];
function compare(a,b,min){
 must(a.length===b.length&&a.length>=min,'S57_TRACE_CARDINALITY_RED_'+a.length+'_'+b.length);
 for(let i=0;i<a.length;i++)for(const key of keys)
  must(a[i][key]===b[i][key],'S57_EQUIVALENCE_'+key.toUpperCase()+'_RED_'+i);
}
function negatives(){
 const seed=Array.from({length:26},(_,i)=>Object.fromEntries([
  ...keys.map(k=>[k,k.includes('digest')?'1234567890abcdef':String(10+i)]),
  ['i_writes','0'],['i_flips','0'],['in_step_flips','0'],['transient','0']]));
 compare(seed,seed.map(x=>({...x})),26);
 let caught=0;
 for(const k of keys){const bad=seed.map(x=>({...x}));bad[caught][k]='corrupted';
  let red=false;try{compare(seed,bad,26);}catch{red=true;}
  must(red,'S57_NEGATIVE_NOT_CAUGHT_'+k);caught++;}
 const intervals=[{begin:100,end:113,event:99,inside:false},
  {begin:100,end:113,event:100,inside:true},
  {begin:100,end:113,event:112,inside:true},
  {begin:100,end:113,event:113,inside:false},
  {begin:100,end:113,event:114,inside:false}];
 for(const q of intervals)must((q.event>=q.begin&&q.event<q.end)===q.inside,
  'S57_HALF_OPEN_EDGE_RED');
 const variants=[q=>q.event>q.begin&&q.event<q.end,
  q=>q.event>=q.begin&&q.event<=q.end,
  q=>q.event>q.begin&&q.event<=q.end,
  q=>q.event>=q.begin,q=>q.event<q.end,
  q=>q.event<=q.end,q=>q.event>q.begin,
  q=>q.event===q.begin||q.event===q.end];
 variants.forEach((fn,i)=>must(intervals.some(q=>fn(q)!==q.inside),'S57_EDGE_MUTANT_NOT_CAUGHT_'+i));
 /* Two misleading pre/post-equal traces must remain detectable only as
  * synthetic transient counterexamples, not real firmware assertions. */
 const synthetic=[[0,1,0],[1,0,1]];
 synthetic.forEach((v,i)=>must(v[0]===v[2]&&v[0]!==v[1],
  'S57_HIDDEN_I_ADVERSARY_RED_'+i));
 return{stream:caught,edges:variants.length,hidden:synthetic.length};
}
const preload=String.raw`
'use strict';
/* Applies only to generated source with all SOFT54 or SOFT53R overlays.
 * All historical JS and C fixture blobs stay byte-for-byte original. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const oldWrite=fs.writeFileSync;
const one=(s,a,b,label)=>{
 if(s.split(a).length!==2)throw Error('S57_INJECTION_ANCHOR_RED_'+label);
 return s.replace(a,b);
};
fs.writeFileSync=function(target,data,...options){
 if(typeof target==='string'&&path.basename(target)==='probe.c'&&
    typeof data==='string'&&(data.includes('s54_install(&s54,avr);')||
     data.includes('s53r_init(&s53r,avr);'))&&
    !data.includes('soft56_register_irq(avr);')){
  const operator=data.includes('s54_install(&s54,avr);');
  const boot=operator?'s54_install(&s54,avr);':'s53r_init(&s53r,avr);';
  const before=operator?'s54_before(&s54,avr);':'s53r_before(&s53r,avr);';
  const after=operator?'s54_after(&s54,&s53,&s51,avr);':'s53r_after(&s53r,&s47,avr);';
  data=one(data,'#include "sim_avr.h"',
   '#include "sim_avr.h"\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT57_HEADER),'header');
  data=one(data,boot,boot+'soft56_register_irq(avr);','init');
  data=one(data,before,'soft56_before_run(avr);'+before,'before');
  data=one(data,after,after+'soft56_after_run(avr);','after');
  oldWrite.call(fs,process.env.PERPOMPA_SOFT57_PATCH_LOG,
   (operator?'OPERATOR':'REBOOT')+'\n',{flag:'a'});
 }
 return oldWrite.call(fs,target,data,...options);
};
const originalSpawn=cp.spawnSync;
cp.spawnSync=function(command,args,options){
 const stock=process.env.PERPOMPA_SOFT57_STOCK_ARCHIVE;
 const alt=process.env.PERPOMPA_SOFT57_ALT_ARCHIVE;
 if(alt&&Array.isArray(args)&&args.includes(stock)){
  if(!['gcc','cc'].includes(path.basename(command)))throw Error('S57_LINKER_RED');
  args=args.map(a=>a===stock?alt:a);
 }
 return originalSpawn.call(cp,command,args,options);
};
`;
let tmp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 const sim=process.env.PERPOMPA_SOFT47_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD'])===pins.sim,'S57_SIM_COMMIT_RED');
 const src=path.join(sim,'simavr','sim');
 for(const [file,hash]of [['sim_core.c',pins.core],['sim_interrupts.c',pins.irq],
  ['sim_core.h',pins.header]])readPin(path.join(src,file),hash,false);
 const stock=path.join(sim,'simavr','obj-'+run('gcc',['-dumpmachine']),'libsimavr.a');
 readPin(stock,pins.archive,false);
 const old54=path.join(here,'v107-avr-soft54-run-stage-gate.cjs');
 const old53r=path.join(here,'v107-avr-soft53-reboot-microstep-gate.cjs');
 const header=path.join(here,'v107-avr-soft56-inline-firmware.h');
 readPin(old54,pins.soft54);readPin(old53r,pins.soft53r);readPin(header,pins.soft56);
 readPin(path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),pins.ino);
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft57-'));
 for(let i=0;i<2;i++){
  const b=path.join(tmp,i+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',process.argv[2+i],b]);
  const bytes=fs.readFileSync(b);must(bytes.length===pins.flash[i][1]&&
   sha(bytes)===pins.flash[i][0],'S57_FLASH_SHA_RED_'+i);
 }
 const headerSource=fs.readFileSync(path.join(src,'sim_core.h'),'utf8');
 const anchor='avr->sreg[flag] = ival;';
 must(headerSource.split(anchor).length===2,'S57_SREG_HOOK_ANCHOR_RED');
 const patched=headerSource
  .replace('static inline void avr_sreg_set(avr_t * avr, uint8_t flag, uint8_t ival)',
   'extern void perpompa_s55_sreg_hook(avr_t *,uint8_t,uint8_t);\n'+
   'static inline void avr_sreg_set(avr_t * avr, uint8_t flag, uint8_t ival)')
  .replace('if (flag == S_I) {',
   'uint8_t soft55_prev_i = avr->sreg[S_I];\n\tif (flag == S_I) {')
  .replace(anchor,anchor+'\n\tif (flag == S_I)\n\t\tperpompa_s55_sreg_hook(avr, soft55_prev_i, ival);');
 const privateHeader=path.join(tmp,'sim_core.h');fs.writeFileSync(privateHeader,patched);
 const flags=['-std=gnu11','-O2','-g','-Wall','-Wextra','-Werror',
  '-Wno-unused-parameter','-Wno-unused-result',
  '-Wno-missing-field-initializers','-Wno-sign-compare',
  '-I',tmp,'-I',src,'-I',path.join(sim,'simavr'),'-I',path.join(sim,'shared'),
  '-I',path.join(sim,'simavr','sim','avr')];
 const objects=[];
 for(const name of ['sim_core.c','sim_interrupts.c']){
  const copy=path.join(tmp,name),obj=path.join(tmp,name.replace('.c','.o'));
  fs.copyFileSync(path.join(src,name),copy);
  run('gcc',[...flags,'-c',copy,'-o',obj]);objects.push(obj);
 }
 const alt=path.join(tmp,'libsimavr-soft57-inline-qa.a');fs.copyFileSync(stock,alt);
 run('ar',['rcs',alt,...objects]);
 must(sha(fs.readFileSync(stock))===pins.archive,'S57_STOCK_ARCHIVE_MUTATED_RED');
 const installed=path.join(tmp,'preload.cjs');fs.writeFileSync(installed,preload);
 const negativesResult=negatives();
 const outputs=[];
 for(const [name,script,min]of [['OPERATOR',old54,18],['REBOOT',old53r,8]]){
  const pair=[];
  for(const [kind,library]of [['STOCK',''],['INLINE_QA',alt]]){
   const witness=path.join(tmp,name+'-'+kind+'.witness');
   const patchedLog=path.join(tmp,name+'-'+kind+'.patches');
   const env={...process.env,PERPOMPA_SOFT57_STOCK_ARCHIVE:stock,
    PERPOMPA_SOFT57_ALT_ARCHIVE:library,PERPOMPA_SOFT57_HEADER:header,
    PERPOMPA_SOFT57_PATCH_LOG:patchedLog,PERPOMPA_SOFT56_WITNESS:witness,
    NODE_OPTIONS:[process.env.NODE_OPTIONS||'','--require='+installed].filter(Boolean).join(' ')};
   const r=cp.spawnSync(process.execPath,[script,...process.argv.slice(2)],
    {encoding:'utf8',timeout:900000,maxBuffer:16*1024*1024,env});
   must(!r.error&&r.status===0,'S57_'+name+'_'+kind+'_FIXTURE_RED_'+r.status+' '+
    String(r.stderr).slice(-1200)+' '+String(r.stdout).slice(-500));
   must(fs.existsSync(patchedLog)&&fs.readFileSync(patchedLog,'utf8').includes(name),
    'S57_MISSING_FULL_TRACE_INJECTION_RED_'+name);
   must(r.stdout.includes(name==='OPERATOR'?'SOFT54_REAL_AVR_STAGE':
    'SOFT53_REAL_REBOOT_MICRO'),'S57_MISSING_OLD_SHA_GATE_PASS_RED_'+name);
   const data=witnesses(witness);
   must(data.length>=min&&data.every(x=>+x.steps>0&&+x.irq_bad===0&&
    +x.irq_any===+x.irq_vector&&+x.irq_end + +x.irq_begin===+x.irq_any&&
    +x.irq_inside===0),'S57_IRQ_WITNESS_RED_'+name+'_'+kind);
   pair.push({kind,output:r.stdout.trim(),data});
  }
  compare(pair[0].data,pair[1].data,min);
  must(pair[0].output===pair[1].output,'S57_EXTERNAL_GATE_OUTPUT_DIFF_RED_'+name);
  must(pair[0].data.every(x=>+x.i_writes===0&&+x.i_flips===0),
   'S57_STOCK_UNEXPECTED_I_HOOK_RED');
  const w=pair[1].data.reduce((a,x)=>a+BigInt(x.i_writes),0n);
  const f=pair[1].data.reduce((a,x)=>a+BigInt(x.i_flips),0n);
  const t=pair[1].data.reduce((a,x)=>a+BigInt(x.transient),0n);
  must(w>0n&&f>0n,'S57_ALT_HOOK_NOT_OBSERVED_RED_'+name);
  outputs.push({name,scenarios:pair[0].data.length,writes:String(w),
   flips:String(f),sameStepReturns:String(t)});
  console.log('SOFT57_FULL_'+name+'_STOCK_ALT_EQUIVALENCE='+
   pair[0].data.length+'/'+pair[0].data.length+
   ' EXACT_PC_CYCLE_SREG_GPIO_UART_TWI_IRQ_VECTOR_CALLBACK; I_WRITES='+w+
   ' I_FLIPS='+f+' SAME_STEP_RETURN='+t+' OBSERVED; ALL_C_MICRO_EVENTS=NOT_PROVEN');
 }
 console.log('SOFT57_FULL_NEGATIVES='+negativesResult.stream+'/'+negativesResult.stream+
  ' STREAM_EXPECTED_RED HALF_OPEN='+negativesResult.edges+'/'+negativesResult.edges+
  ' EXPECTED_RED SYNTHETIC_HIDDEN_I='+negativesResult.hidden+'/'+
  negativesResult.hidden+' MODEL_ONLY');
 console.log('SOFT57_STOCK_ALT_SCOPE=SOFT54_OPERATOR_AND_SOFT53_SHORT_REBOOT_ONLY; '+
  'SREG_HOOK_RECOMPILED_OBJECTS_ONLY; PHYSICAL_NOT_RUN; ALL_PATHS_NOT_PROVEN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT57_FULL_INLINE_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

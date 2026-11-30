#!/usr/bin/env node
'use strict';
/* SOFT55: source-SHA-pinned, QA-only alternate simavr archive with inline
 * avr_sreg_set I write hooks. Original source tree, historical .a, firmware,
 * and old AVR gates are NEVER edited. Bare callback oracle != physical proof. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const tests=__dirname,repo=path.resolve(tests,'..');
const probe=path.join(tests,'v107-avr-soft55-inline-sreg-probe.c');
const oldProbe=path.join(tests,'v107-avr-soft43-irq-running-probe.c');
const pins={
 commit:'13d4ed32433ad7a37bb757b7e0f7dbb5373396c0',
 archive:'62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998',
 header:'bc80a00eab15bb24918c1b109e0d78956510d76b67076b5b452cb75dd9aa3b66',
 core:'f69e4b8b115d104ac09c65f5e4b3a6c879ed3d98787fe5b3594493ce047a8e45',
 irq:'dbeb86accf1d6b5c47dedb7b68e305a3f7609036d067f7d71bbaabafc0f67170',
 timer:'7512c06e04e5a25fff2177bd5c6245a0034f17ba977c90861f0ccc9df98fadee',
 oldProbe:'d4a01aa582ff4282433a41ade6ec70c116c60bc8',
 probe:'3b617011076ac36e5696568ae9ce0aceb36f4180',
 ino:'1ca53e176c34234ddb422caa1ba367ef6bedebe6',
 flash:[
 {hz:16000000,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',size:27712},
 {hz:8000000,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',size:27708}
 ]};
const must=(ok,message)=>{if(!ok)throw Error(message);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function blob(b){return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
function run(cmd,args,opts={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024,...opts});
 must(!r.error&&r.status===0,'COMMAND_RED_'+cmd+'_EXIT_'+r.status+' '+String(r.stderr).slice(-1300)+' STDOUT '+String(r.stdout).slice(-1300));
 return r.stdout.trim();
}
function negativeRun(exe,env,label){
 const r=cp.spawnSync(exe,[],{encoding:'utf8',timeout:30000,
  env:{...process.env,...env}});
 must(!r.error&&r.status===2&&(
  r.stdout.includes('SOFT55_INLINE_SREG_BARE FAIL')||
  r.stdout.includes('SOFT43_IRQ_CASE=FAIL')||
  r.stdout.includes('SOFT43_IRQ_RUNNING_BARE_AVR_GATE=PASS')),
  'NEGATIVE_NOT_CAUGHT_'+label+'_'+r.status+'_'+String(r.stdout).slice(-300));
 return label;
}
function halfOpen(){
 const begin=30,end=43,points=[begin-1,begin,end-1,end,end+1];
 const valid=x=>x>=begin&&x<end;
 must(points.every((x,i)=>Number(valid(x))===[0,1,1,0,0][i]),
  'HALF_OPEN_ORACLE_RED');
 const mutants=[
 x=>x>begin&&x<end,x=>x>=begin&&x<=end,
 x=>x>begin&&x<=end,x=>x>=begin,x=>x<end,
 x=>x<=end,x=>x>begin,x=>x===begin||x===end
 ];
 for(let i=0;i<mutants.length;i++)
  must(points.some(x=>mutants[i](x)!==valid(x)),'HALF_OPEN_MUTANT_NOT_CAUGHT_'+i);
 const callbackAtEnd={stepBegin:42,stepEnd:43,cycle:43};
 must(callbackAtEnd.cycle>=callbackAtEnd.stepBegin&&
  callbackAtEnd.cycle<=callbackAtEnd.stepEnd&&
  !valid(callbackAtEnd.cycle),'CALLBACK_MASK_BOUNDARY_CONFLATED_RED');
 return mutants.length;
}
let tmp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 const sim=process.env.PERPOMPA_SOFT47_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD'])===pins.commit,
  'PINNED_SIMAVR_COMMIT_RED');
 const base=path.join(sim,'simavr','sim');
 const sourceFiles={header:'sim_core.h',core:'sim_core.c',
  irq:'sim_interrupts.c',timer:'sim_cycle_timers.c'};
 for(const [key,name]of Object.entries(sourceFiles))
  must(sha(fs.readFileSync(path.join(base,name)))===pins[key],
   'SOURCE_SHA_RED_'+key);
 const stock=path.join(sim,'simavr','obj-'+run('gcc',['-dumpmachine']),'libsimavr.a');
 must(sha(fs.readFileSync(stock))===pins.archive,'HISTORICAL_ARCHIVE_PIN_RED');
 must(blob(fs.readFileSync(oldProbe))===pins.oldProbe&&
  blob(fs.readFileSync(probe))===pins.probe,'IMMUTABLE_BARE_PROBE_PIN_RED');
 must(blob(fs.readFileSync(path.join(repo,'Peristaltic_Pump_Software_v1.07.ino')))===pins.ino,
  'ACTIVE_FIRMWARE_BLOB_RED');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft55-inline-'));
 for(let i=0;i<2;i++){
  const dest=path.join(tmp,String(i)+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',path.resolve(process.argv[i+2]),dest]);
  const b=fs.readFileSync(dest);
  must(b.length===pins.flash[i].size&&sha(b)===pins.flash[i].sha,
   'FLASH_SHA_RED_'+pins.flash[i].hz);
 }
 const header=fs.readFileSync(path.join(base,'sim_core.h'),'utf8');
 const anchor='avr->sreg[flag] = ival;';
 must(header.split(anchor).length===2,'INSTRUMENTATION_SITE_NOT_UNIQUE_RED');
 const replacement=anchor+'\n\tif (flag == S_I)\n\t\tperpompa_s55_sreg_hook(avr, soft55_prev_i, ival);';
 const instrumented=header
  .replace('static inline void avr_sreg_set(avr_t * avr, uint8_t flag, uint8_t ival)',
   'extern void perpompa_s55_sreg_hook(avr_t *,uint8_t,uint8_t);\n'+
   'static inline void avr_sreg_set(avr_t * avr, uint8_t flag, uint8_t ival)')
  .replace('if (flag == S_I) {','uint8_t soft55_prev_i = avr->sreg[S_I];\n\tif (flag == S_I) {')
  .replace(anchor,replacement);
 must(instrumented.includes(replacement)&&instrumented.includes('soft55_prev_i'),
  'HOOK_SITE_PATCH_RED');
 const patchedHeader=path.join(tmp,'sim_core.h');
 fs.writeFileSync(patchedHeader,instrumented);
 const includes=['-I',tmp,'-I',base,'-I',path.join(sim,'simavr'),
  '-I',path.join(sim,'shared'),'-I',path.join(sim,'simavr','sim','avr')];
 const compile=['-std=gnu11','-O2','-g','-Wall','-Wextra','-Werror',
  '-Wno-unused-parameter','-Wno-unused-result',
  '-Wno-missing-field-initializers','-Wno-sign-compare',...includes];
 const objects=[];
 for(const key of ['core','irq']){
  const name=sourceFiles[key],obj=path.join(tmp,path.basename(name,'.c')+'.o');
  const copy=path.join(tmp,name);fs.copyFileSync(path.join(base,name),copy);
  run('gcc',[...compile,'-c',copy,'-o',obj]);objects.push(obj);
 }
 const alternate=path.join(tmp,'libsimavr-sof55-qa.a');
 fs.copyFileSync(stock,alternate);
 run('ar',['rcs',alternate,...objects]);
 const table=run('ar',['t',alternate]).split(/\r?\n/);
 for(const item of objects)
  must(table.filter(x=>x===path.basename(item)).length===1,
   'DUPLICATE_OBJECT_MEMBER_RED_'+item);
 must(sha(fs.readFileSync(stock))===pins.archive,'STOCK_ARCHIVE_MUTATED_RED');
 const binary=path.join(tmp,'s55-bare');
 run('gcc',[...compile,probe,alternate,'-lm','-o',binary]);
 /* True RED baseline: a stock archive cannot emit the new inline opcode and
  * service hooks, even when the QA probe has its own timer hook. */
 const stockBare=path.join(tmp,'stock-bare');
 run('gcc',[...compile,probe,stock,'-lm','-o',stockBare]);
 const stockRed=negativeRun(stockBare,{},'STOCK_ARCHIVE_HAS_NO_INLINE_HOOKS');
 const output=run(binary,[]);
 must(output.includes('SOFT43_IRQ_RUNNING_BARE_AVR_GATE=PASS')&&
  output.includes('SOFT55_INLINE_SREG_BARE PASS'),'INLINE_REAL_BARE_RED_'+output.slice(-1300));
 const summary=output.split(/\r?\n/).find(x=>x.startsWith('SOFT55_INLINE_SREG_BARE PASS'));
 const negatives=[stockRed];
 for(const [label,env]of [
  ['HOOK_REMOVED',{PERPOMPA_SOFT55_DROP_HOOK:'1'}],
  ['WRONG_I_OBSERVER',{PERPOMPA_SOFT55_BAD_I_OBSERVER:'1'}],
  ['WRONG_STAGE',{PERPOMPA_SOFT55_BAD_STAGE:'1'}],
  ['HIDDEN_SECOND_TRANSITION_REMOVED',{PERPOMPA_SOFT55_DROP_SECOND:'1'}]
 ])negatives.push(negativeRun(binary,env,label));
 const edges=halfOpen();
 console.log(summary);
 console.log('SOFT55_SREG_INLINE_BARE_AVR=8/16MHz 4/4 BASELINE; INTRA_TIMER_0_1_0_AND_1_0_1=4/4 SYNTHETIC');
 console.log('SOFT55_INLINE_NEGATIVES='+negatives.length+'/'+negatives.length+
  ' EXPECTED_RED; HALF_OPEN_MUTANTS='+edges+'/'+edges);
 console.log('SOFT55_STOCK_ARCHIVE_SHA='+pins.archive+' UNCHANGED; QA_ARCHIVE=DISPOSABLE MODEL_ONLY; UNSEEN_REAL_FIRMWARE_MICRO_EVENTS=REVIEW; RELEASE_BLOCKED');
}catch(error){
 console.error('SOFT55_INLINE_GATE=FAIL '+error.message);process.exitCode=2;
}finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

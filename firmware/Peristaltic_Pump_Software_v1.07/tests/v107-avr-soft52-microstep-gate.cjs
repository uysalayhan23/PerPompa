#!/usr/bin/env node
'use strict';
/* QA-only independent real simavr callback/avr_run stage oracle. No physical
 * AVR or all-firmware-path completeness assertion. Pinned SOFT43 source and
 * exact stock libsimavr.a; historical test source remains unchanged. */
const fs=require('node:fs'),cp=require('node:child_process'),path=require('node:path');
const os=require('node:os'),crypto=require('node:crypto');
const src=path.join(__dirname,'v107-avr-soft43-irq-running-probe.c');
const pins={source:'d4a01aa582ff4282433a41ade6ec70c116c60bc8',
 commit:'13d4ed32433ad7a37bb757b7e0f7dbb5373396c0',
 archive:'62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998'};
const must=(x,m)=>{if(!x)throw Error(m);};
function blob(b){return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(bin,args,env={}){
 const r=cp.spawnSync(bin,args,{encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024,
  env:{...process.env,...env}});
 must(!r.error&&r.status===0,'EXEC_RED_'+path.basename(bin)+' '+r.status+' '+String(r.stderr).slice(-700));
 return r.stdout.trim();
}
function parse(log){
 const cases=new Map();
 for(const line of log.split(/\r?\n/)){
  if(!line.startsWith('S43_'))continue;
  if(line.startsWith('S43_INSTRUCTION ')){
   const m=line.match(/^S43_INSTRUCTION hz=(\d+) out=(\d) step=(\d+) cycle=(\d+):(\d+) SREG_I=(\d):(\d) pc=(\d+) events=(\d+)$/);
   must(m,'INSTRUCTION_FORMAT_RED');
   const [,hz,out,step,b,e,i0,i1,pc,n]=m.map(String),key=hz+'/'+out;
   if(!cases.has(key))cases.set(key,{hz:Number(hz),out:Number(out),steps:[],callbacks:[]});
   cases.get(key).steps.push({step:Number(step),begin:Number(b),end:Number(e),
    beforeI:Number(i0),afterI:Number(i1),pc:Number(pc),count:Number(n)});
  }else if(line.startsWith('S43_CALLBACK ')){
   const m=line.match(/^S43_CALLBACK hz=(\d+) out=(\d) kind=([VA]) step=(\d+) cycle=(\d+) pc=(\d+) I=(\d) event=(\d+) vector=(\d+)$/);
   must(m,'CALLBACK_FORMAT_RED');
   const [,hz,out,kind,step,cycle,pc,i,value,vector]=m,key=hz+'/'+out;
   must(cases.has(key),'CALLBACK_WITHOUT_STEP_RED');
   cases.get(key).callbacks.push({kind,step:Number(step),cycle:Number(cycle),pc:Number(pc),
    i:Number(i),value:Number(value),vector:Number(vector)});
  }
 }
 must(cases.size===4,'CASE_COUNT_RED');
 return [...cases.values()];
}
function classifyCase(c){
 const pairs=[],stepMap=new Map(c.steps.map(s=>[s.step,s]));
 must(c.hz===8000000||c.hz===16000000,'CPU_RED');
 must(c.steps.every((s,i)=>s.step===i&&s.end>s.begin&&(i===0||s.begin===c.steps[i-1].end)),
  'RUN_STEP_CYCLE_RED');
 for(const s of c.steps){
  const cb=c.callbacks.filter(e=>e.step===s.step);
  must(cb.length===s.count&&cb.length%2===0,'CALLBACK_STEP_COUNT_RED');
  for(let i=0;i<cb.length;i+=2){
   const v=cb[i],a=cb[i+1];
   must(v.kind==='V'&&a.kind==='A'&&v.vector===3&&a.vector===0&&
    v.pc===12&&a.pc===v.pc&&a.cycle===v.cycle&&a.i===v.i&&
    /* Callback event at the step's END belongs to this avr_run invocation:
     * avr_run_one and the timer service happen inside the same call.
     * Do not substitute the mask's independent half-open [begin,end) rule. */
    v.cycle>=s.begin&&v.cycle<=s.end, 'CALLBACK_PC_CYCLE_ORDER_RED');
   must(v.value===1||v.value===0,'VECTOR_VALUE_RED');
   must(v.i===(v.value===1?0:1)&&a.value===(v.value===1?3:0),
    'IRQ_RUNNING_I_VECTOR_RED');
   pairs.push({...v,step:s.step});
  }
 }
 const entries=pairs.filter(e=>e.value===1),exits=pairs.filter(e=>e.value===0);
 must(entries.length===2&&exits.length===1,'REENTRY_COUNT_RED');
 const sequence=pairs.map(e=>e.value).join('');
 must(sequence==='101','IRQ_SEQUENCE_RED');
 const sameStep=pairs.some((e,i)=>i>0&&e.value===1&&pairs[i-1].value===0&&e.step===pairs[i-1].step);
 must(!sameStep,'REENTRY_SAME_RUN_CHANGED_REVIEW');
 const entrySteps=entries.map(e=>e.step),exitStep=exits[0].step;
 must(entrySteps[0]<exitStep&&exitStep<entrySteps[1],'ORDER_RED');
 const execEntry=c.steps[entrySteps[0]],execExit=c.steps[exitStep];
 must(execEntry.beforeI===1&&execEntry.afterI===0&&
  execExit.beforeI===0&&execExit.afterI===1,'SREG_STEP_RED');
 return{hz:c.hz,mode:c.out?'OUT_SREG':'SEI',entry:entries.length,exit:exits.length,
  eventAtStepEnd:entries.filter(e=>e.cycle===stepMap.get(e.step).end).length,
  eventAtStepBegin:exits.filter(e=>e.cycle===stepMap.get(e.step).begin).length,
  sameStep,firstEntry:entrySteps[0],exitStep,reentryStep:entrySteps[1]};
}
/* Counterexamples deliberately NOT attributed to a real firmware run.
 * Matching pre/post SREG.I can conceal an interior transition, and a
 * callback-free transcript is epistemically UNDETERMINED, never PASS. */
function invisibleTransitionAdversaries(){
 const invented=[
  {opcode:'SEI',pre:0,post:0,events:[{kind:'OP_SET_I',i:1},{kind:'IRQ_ENTER',i:0}]},
  {opcode:'OUT_SREG',pre:0,post:0,events:[{kind:'OP_SET_I',i:1},{kind:'IRQ_ENTER',i:0}]},
  {opcode:'RETI',pre:0,post:0,events:[{kind:'IRQ_EXIT',i:1},{kind:'IRQ_ENTER',i:0}]}
 ];
 for(const [k,scenario] of invented.entries()){
  const naiveContinuous=scenario.pre===scenario.post;
  const interior=scenario.events.some(e=>e.i!==scenario.pre);
  must(naiveContinuous&&interior,'SYNTHETIC_HIDDEN_I_COUNTEREXAMPLE_'+k);
  const omitted={...scenario,events:[]};
  const classification=omitted.events.length===0?'UNDETERMINED':'EVENT_OBSERVED';
  must(classification==='UNDETERMINED','NO_CALLBACKS_FALSE_MASK_PASS_'+k);
 }
 return invented.length;
}
let tmp;
try{
 must(process.argv.length===2,'NO_ARGS_REQUIRE_PINNED_STOCK_SIMAVR');
 must(blob(fs.readFileSync(src))===pins.source,'SOURCE_PIN_RED');
 const dir=process.env.PERPOMPA_SOFT47_SIMAVR_DIR;
 must(dir,'SIMAVR_DIR_NOT_SET');
 must(run('git',['-C',dir,'rev-parse','HEAD'])===pins.commit,'SOURCE_COMMIT_RED');
 const lib=path.join(dir,'simavr','obj-'+run('gcc',['-dumpmachine']),'libsimavr.a');
 must(sha(fs.readFileSync(lib))===pins.archive,'ARCHIVE_BINARY_RED');
 const simavr=path.join(dir,'simavr','sim');
 const simSrc=fs.readFileSync(path.join(simavr,'sim_avr.c'),'utf8');
 must(simSrc.includes('avr->pc = avr_run_one(avr);')&&
  simSrc.includes('avr_cycle_timer_process(avr);')&&
  simSrc.includes('avr_service_interrupts(avr);'),'RUN_PIPELINE_RED');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'soft52-micro-'));
 const bin=path.join(tmp,'bare');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',simavr,src,lib,'-lm','-o',bin]);
 const raw=run(bin,[],{PERPOMPA_SOFT43_TRACE:'1'});
 must(raw.includes('SOFT43_IRQ_RUNNING_BARE_AVR_GATE=PASS 8_16MHz=4/4'),
  'HISTORICAL_BARE_SOURCE_RED');
 const cases=parse(raw),result=cases.map(classifyCase);
 must(result.every(r=>r.eventAtStepEnd===2&&r.eventAtStepBegin===1),
  'FIRST_LAST_MICRO_BOUNDARY_RED');
 const mutants=[
  c=>{c.callbacks[0].cycle=c.steps[c.callbacks[0].step].end+1;},
  c=>{c.callbacks[0].cycle=c.steps[c.callbacks[0].step].begin-1;},
  c=>{c.callbacks[0].step++;},
  c=>{c.callbacks[0].pc+=2;},
  c=>{c.callbacks[0].i^=1;},
  c=>{c.callbacks[0].kind='A';},
  c=>{c.callbacks[1].value=0;},
  c=>{c.callbacks.splice(1,1);},
  c=>{c.callbacks[0].value=0;},
  c=>{c.steps[c.callbacks[0].step].count=0;},
  c=>{c.steps[c.callbacks[0].step].afterI=1;},
  c=>{c.steps[1].begin++;},
  c=>{c.callbacks[2].step=c.callbacks[0].step;},
  c=>{c.callbacks[4].step=c.callbacks[2].step;}
 ];
 for(const [i,change] of mutants.entries()){
  const altered=JSON.parse(JSON.stringify(cases[i%cases.length]));change(altered);
  let red=false;try{classifyCase(altered);}catch{red=true;}
  must(red,'MICRO_MUTANT_NOT_CAUGHT_'+i);
 }
 const hidden=invisibleTransitionAdversaries();
 console.log('SOFT52_MICRO_IRQ '+JSON.stringify(result));
 console.log('SOFT52_MICRO_MUTANTS='+mutants.length+'/'+mutants.length+' EXPECTED_RED');
 console.log('SOFT52_SYNTHETIC_SAME_RUN_HIDDEN_I='+hidden+'/'+hidden+
  ' COUNTEREXAMPLES; MISSING_CALLBACK=UNDETERMINED_NOT_PASS');
 console.log('SOFT52_CALLBACK_AT_AVR_RUN_END_IS_STEP_OBSERVED; MASK_HALF_OPEN_IS_SEPARATE; REAL_FIRMWARE_UNSEEN_TRANSITIONS_REVIEW; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT52_MICRO_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

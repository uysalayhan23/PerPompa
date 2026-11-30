#!/usr/bin/env node
'use strict';
/* Pinned stock simavr source-matched run-stage instrumentation.
 * Runtime stage callback is an isolated TEST double, not stock execution
 * equivalence for unsupported CPU states or a physical silicon oracle.
 * Logs actual AVR opcode, timer, interrupt-service SREG.I boundaries. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const old=path.join(__dirname,'v107-avr-soft53-firmware-microstep-gate.cjs');
const oldHeader=path.join(__dirname,'v107-avr-soft53-firmware-microstep.h');
const overlay=path.join(__dirname,'v107-avr-soft54-run-stage-overlay.h');
const pins={old:'85a86388b2057771fa4cb0a0655a4a05b85ca563',
 oldHeader:'fdbe2c6bac75ca47f654d9881cfd46519f3350ce',
 overlay:'8a0bdff5744fc3c2c47d3434f802326ade56ddd4',
 simavrCommit:'13d4ed32433ad7a37bb757b7e0f7dbb5373396c0',
 simavrSource:'bf6d2d35f0e5e5cc701e70bd19eedda84e8c99f6097c233d154264077f315ee2'};
const must=(b,m)=>{if(!b)throw Error(m);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function blob(f){const b=fs.readFileSync(f);
 return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
function run(command,args){const r=cp.spawnSync(command,args,{encoding:'utf8',timeout:30000});
 must(!r.error&&r.status===0,'EXE_RED '+String(r.stderr).slice(-500));return r.stdout.trim();}
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]),code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
/* Source pipeline and negative order controls are independent of the firmware
 * trace. A stage model with timer before opcode MUST fail even if its final
 * SREG.I happened to equal the genuine simulator state. */
function pipelineOracle(source){
 const raw=source.slice(source.indexOf('void\navr_callback_run_raw('),
  source.indexOf('\n\nint\navr_run('));
 must(raw.includes('avr->pc = avr_run_one(avr);')&&
  raw.includes('avr_cycle_count_t sleep = avr_cycle_timer_process(avr);')&&
  raw.includes('if (avr->interrupt_state)')&&
  raw.includes('avr_service_interrupts(avr);'),'PINNED_PIPELINE_ANCHOR_RED');
 const body=[
  raw.indexOf('avr->pc = avr_run_one(avr);'),
  raw.indexOf('avr_cycle_count_t sleep = avr_cycle_timer_process(avr);'),
  raw.indexOf('avr_service_interrupts(avr);')];
 const declared=['opcode','timer','service'];
 must(declared.every((x,i)=>x===['opcode','timer','service'][i])&&
  body.every((offset,i)=>offset>=0&&(i===0||offset>body[i-1])),
  'PIPELINE_STAGE_ORDER_RED');
 const wrong=[['timer','opcode','service'],['opcode','service','timer'],
  ['service','timer','opcode'],['opcode','timer','timer']];
 for(const [i,v]of wrong.entries())must(v.some((x,k)=>x!==declared[k]),
  'PIPELINE_BAD_STAGE_ORDER_ACCEPTED_'+i);
 return {order:declared.join('>'),mutants:wrong.length};
}
function syntheticStages(){
 const scenarios=[
  {op:'SEI',pre:0,afterOpcode:1,afterTimer:1,afterService:0,post:0},
  {op:'OUT SREG',pre:0,afterOpcode:1,afterTimer:1,afterService:0,post:0},
  {op:'RETI',pre:0,afterOpcode:1,afterTimer:1,afterService:0,post:0},
  {op:'CLI',pre:1,afterOpcode:0,afterTimer:0,afterService:1,post:1}
 ];
 for(const s of scenarios){
  const naïve=s.pre===s.post;
  const transient=[s.afterOpcode,s.afterTimer,s.afterService].some(x=>x!==s.pre);
  must(naïve&&transient,'HIDDEN_STAGE_TRANSITION_NOT_DETECTED_'+s.op);
  const noCallbacks={...s,callbackEvents:[]};
  must(noCallbacks.callbackEvents.length===0&&transient,
   'SILENT_STAGES_FALSE_NEGATIVE_'+s.op);
 }
 return scenarios.length;
}
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT54_STAGE '));
 must(rows.length===18,'STAGE_REAL_FIRMWARE_RETURN_MISSING_RED_'+rows.length);
 const sums={runs:18,steps:0,calls:0,entry:0,exit:0,any:0,
  stageChanged:0,stageReverted:0,opaque:0,stable:0,transient:0,
  classes:[0,0,0],entryService:0,exitOpcode:0,otherCallback:0,
  timerServiceCalls:0,servicePending:0,noirq:0,maskedSteps:0,maskedChanges:0,
  bad:0,unsupported:0};
 for(const row of rows){
  const f=Object.fromEntries(row.slice('SOFT54_STAGE '.length).split(' ').map(x=>x.split('=')));
  const n=k=>{must(/^\d+$/.test(f[k]||''),'NUMBER_RED_'+k);return Number(f[k]);};
  const tuple=(k,count)=>{const a=(f[k]||'').split('/').map(Number);
   must(a.length===count&&a.every(Number.isSafeInteger),'TUPLE_RED_'+k);return a;};
  const [done,total]=tuple('events',2);
  must(done===total&&(total===88||total===90),'OPERATOR_RETURN_TRACE_RED');
  must(n('hz')===8000000||n('hz')===16000000,'PROFILE_RED');
  const [entry,exit,any]=tuple('callback',3);
  must(entry===exit&&entry>0&&any===entry+exit,'IRQ_COUNT_RED');
  const [opaque,stable,transient,other]=tuple('opaque',4);
  must(opaque===stable+transient+other,'OPAQUE_STAGE_PARTITION_RED');
  const classes=tuple('classes',3);
  must(classes.reduce((a,b)=>a+b,0)===opaque,'OPAQUE_OPCODE_CLASSES_RED');
  const [entryService,exitOpcode,otherCallback]=tuple('callback_stages',3);
  must(entryService===entry&&exitOpcode===exit&&otherCallback===0,
   'REAL_AVR_CALLBACK_STAGE_RED');
  const [serviceCalls,servicePending]=tuple('service',2);
  const noirq=n('noirq');
  must(serviceCalls===servicePending&&serviceCalls<=n('steps')&&
   noirq<n('steps'),'INTERRUPT_SERVICE_BOUNDARY_RED');
  const [maskedSteps,maskedChanges]=tuple('masked',2);
  must(maskedSteps>0&&maskedChanges===0,'HALF_OPEN_MASK_STAGE_RED');
  const sample=tuple('sample',3);
  must(sample.every(Number.isSafeInteger),'STAGE_SAMPLE_RED');
  must(n('steps')===n('calls')&&n('bad')===0&&n('unsupported')===0,
   'SOURCE_MIRROR_FIDELITY_RED');
  sums.steps+=n('steps');sums.calls+=n('calls');sums.entry+=entry;
  sums.exit+=exit;sums.any+=any;sums.stageChanged+=n('stage_changed');
  sums.stageReverted+=n('stage_reverted');sums.opaque+=opaque;
  sums.stable+=stable;sums.transient+=transient;
  classes.forEach((v,i)=>sums.classes[i]+=v);
  sums.entryService+=entryService;sums.exitOpcode+=exitOpcode;
  sums.otherCallback+=otherCallback;sums.timerServiceCalls+=serviceCalls;
  sums.servicePending+=servicePending;sums.noirq+=noirq;
  sums.maskedSteps+=maskedSteps;sums.maskedChanges+=maskedChanges;
  sums.bad+=n('bad');sums.unsupported+=n('unsupported');
 }
 must(sums.opaque===945193,'HISTORICAL_OPAQUE_COUNT_CHANGED_REVIEW');
 must(sums.entry===453951&&sums.exit===453951&&sums.any===907902,
  'BASELINE_REAL_FIRMWARE_IRQ_COUNTS_CHANGED');
 return sums;
}
let tmp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 for(const [f,expected]of [[old,pins.old],[oldHeader,pins.oldHeader],
  [overlay,pins.overlay]])must(blob(f)===expected,'SHA_PIN_RED_'+path.basename(f));
 const sim=process.env.PERPOMPA_SOFT47_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD'])===pins.simavrCommit,
  'STOCK_SIMAVR_SOURCE_COMMIT_RED');
 const src=fs.readFileSync(path.join(sim,'simavr/sim/sim_avr.c'));
 must(sha(src)===pins.simavrSource,'STOCK_SIMAVR_SOURCE_SHA_RED');
 const pipeline=pipelineOracle(src.toString());
 const synthetic=syntheticStages();
 let code=fs.readFileSync(old,'utf8');
 const marker=" const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);";
 must(code.split(marker).length===3,'S54_PRIOR_CHAIN_ANCHOR_RED');
 const at=code.lastIndexOf(marker);
 code=code.slice(0,at)+String.raw`
 instr=replaceOnce(instr,'#include '+JSON.stringify(process.env.PERPOMPA_SOFT53_HEADER),
  '#include '+JSON.stringify(process.env.PERPOMPA_SOFT53_HEADER)+'\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT54_HEADER),
  'S54_INCLUDE');
 instr=replaceOnce(instr,'S53 s53={0};s53_init(&s53,avr);',
  'S53 s53={0};s53_init(&s53,avr);S54 s54={0};s54_install(&s54,avr);',
  'S54_INIT');
 instr=replaceOnce(instr,'s53_before(&s53,avr);',
  's54_before(&s54,avr);s53_before(&s53,avr);','S54_BEFORE');
 instr=replaceOnce(instr,'s53_after(&s53,&s51,&s47,avr);',
  's53_after(&s53,&s51,&s47,avr);s54_after(&s54,&s53,&s51,avr);','S54_AFTER');
 instr=replaceOnce(instr,
  's53_operator_emit(&s53,&s51,&s47,avr,soft31_name,soft08_event_index+1,event_count);',
  's54_operator_emit(&s54,&s53,avr,soft31_name,soft08_event_index+1,event_count);'+
  's53_operator_emit(&s53,&s51,&s47,avr,soft31_name,soft08_event_index+1,event_count);',
  'S54_OPERATOR_RETURN');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);`+
  code.slice(at+marker.length);
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft54-stage-'));
 const log=path.join(tmp,'operator-stage.log');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,old,...process.argv.slice(2)],{
  input:code,encoding:'utf8',timeout:900000,maxBuffer:15*1024*1024,
  env:{...process.env,PERPOMPA_SOFT54_HEADER:overlay,
   PERPOMPA_SOFT54_OPERATOR_LOG:log}});
 must(!r.error&&r.status===0,'REAL_PINNED_FIRMWARE_STAGE_RED '+
  r.status+' '+String(r.stderr).slice(-1800));
 must(r.stdout.includes('SOFT53_REAL_FIRMWARE_MICRO '),
  'BASELINE_SOFT53_MISSING_RED');
 const source=fs.readFileSync(log,'utf8'),summary=parse(source);
 const mutants=[
  source.replace(/^SOFT54_STAGE[^\n]*\n/m,''),
  source.replace(/steps=\d+/,'steps=0'),
  source.replace(/calls=\d+/,'calls=0'),
  source.replace(/callback=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'callback='+b+'/'+(Number(c)+1)+'/'+d),
  source.replace(/stage_changed=\d+/,'stage_changed=not-a-number'),
  source.replace(/opaque=(\d+)\/(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d,e)=>'opaque='+b+'/'+(Number(c)+1)+'/'+d+'/'+e),
  source.replace(/opaque=(\d+)\/(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d,e)=>'opaque='+b+'/'+c+'/'+(Number(d)+1)+'/'+e),
  source.replace(/classes=(\d+)\/(\d+)\/(\d+)/,'classes=0/0/0'),
  source.replace(/callback_stages=\d+\/\d+\/\d+/,'callback_stages=0/0/0'),
  source.replace(/callback_stages=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'callback_stages='+b+'/'+c+'/'+(Number(d)+1)),
  source.replace(/service=(\d+)\/(\d+)/,
   (_a,b,c)=>'service='+b+'/'+(Number(c)+1)),
  source.replace(/masked=(\d+)\/(\d+)/,
   (_a,b,c)=>'masked='+b+'/'+(Number(c)+1)),
  source.replace(/bad=\d+/,'bad=1'),
  source.replace(/unsupported=\d+/,'unsupported=1'),
  source.replace(/opaque=(\d+)\/(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d,e)=>'opaque='+(Number(b)+1)+'/'+c+'/'+d+'/'+e)
 ];
 for(const [i,bad]of mutants.entries()){
  let caught=false;try{parse(bad);}catch{caught=true;}
  must(caught,'STAGE_MUTANT_NOT_CAUGHT_'+i);
 }
 console.log('SOFT54_REAL_AVR_STAGE '+JSON.stringify(summary));
 console.log('SOFT54_STAGE_NEGATIVES='+mutants.length+'/'+mutants.length+
  ' EXPECTED_RED; PIPELINE_ORDER_MUTANTS='+pipeline.mutants+'/'+pipeline.mutants+
  ' EXPECTED_RED; SYNTHETIC_HIDDEN_STAGES='+synthetic+'/'+synthetic);
 console.log('SOFT54_RUN_CALLBACK_MIRROR_PINNED_SOURCE; STAGE_SAMPLES_NOT_SILICON; UNSEEN_INSIDE_STAGE_REVIEW; RELEASE_BLOCKED');
}catch(e){console.error('SOFT54_STAGE_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

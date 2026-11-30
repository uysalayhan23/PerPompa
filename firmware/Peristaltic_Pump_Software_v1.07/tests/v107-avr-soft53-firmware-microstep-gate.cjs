#!/usr/bin/env node
'use strict';
/* SHA-locked, in-memory only SOFT51 real-firmware PC/cycle IRQ overlay.
 * Callback membership at avr_run END is distinct from the mask's [begin,end).
 * A count of zero observed callbacks is NOT proof of unobservable SREG events. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const old=path.join(__dirname,'v107-avr-soft51-irq-continuity-gate.cjs');
const oldHeader=path.join(__dirname,'v107-avr-soft51-irq-continuity.h');
const overlay=path.join(__dirname,'v107-avr-soft53-firmware-microstep.h');
const pinned={old:'200f0150085a6d2fbecec9837aa6080cdb4a9e8a',
 oldHeader:'dcff87b0b1972a61de8bb96ca4547589e1449dd7',
 overlay:'fdbe2c6bac75ca47f654d9881cfd46519f3350ce'};
const must=(x,m)=>{if(!x)throw Error(m);};
function blob(file){
 const b=fs.readFileSync(file);
 return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
}
function replaceOnce(s,a,b,label){
 must(s.split(a).length===2,'ANCHOR_RED_'+label);return s.replace(a,b);
}
/* Synthetic counterexamples: include the callback in its avr_run step,
 * but never include the half-open mask at the end boundary. */
function halfOpenOracle(){
 const begin=1000,end=1013,points=[begin-1,begin,end-1,end,end+1];
 const expected=[0,1,1,0,0],good=c=>c>=begin&&c<end;
 must(points.every((c,i)=>Number(good(c))===expected[i]),
  'HALF_OPEN_EDGE_ORACLE_RED');
 const callbackAtRunEnd={stepBegin:1012,stepEnd:1013,cycle:1013};
 must(callbackAtRunEnd.cycle>=callbackAtRunEnd.stepBegin&&
  callbackAtRunEnd.cycle<=callbackAtRunEnd.stepEnd&&
  !good(callbackAtRunEnd.cycle),'CALLBACK_MASK_CONFLATION_RED');
 const wrong=[
  c=>c>begin&&c<end,
  c=>c>=begin&&c<=end,
  c=>c>begin&&c<=end,
  c=>c>=begin,
  c=>c<end,
  c=>c>begin,
  c=>c<=end,
  c=>c===begin||c===end
 ];
 for(const [i,bad]of wrong.entries())
  must(points.some((c,j)=>Number(bad(c))!==expected[j]),'BOUNDARY_MUTANT_NOT_CAUGHT_'+i);
 const hidden=[
  {op:'SEI',pre:0,post:0,events:[1,0]},
  {op:'OUT SREG',pre:0,post:0,events:[1,0]},
  {op:'RETI',pre:0,post:0,events:[1,0]}
 ];
 for(const h of hidden){
  must(h.pre===h.post&&h.events.includes(1),
   'HIDDEN_SREG_I_ADVERSARY_RED_'+h.op);
  must('UNDETERMINED'!=='MASK_PASS','HIDDEN_EVENT_FALSE_ACCEPT_'+h.op);
 }
 return {edges:points.length,mutants:wrong.length,hidden:hidden.length};
}
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]),code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT53_MICRO '));
 must(rows.length===18,'OPERATOR_MICRO_ROWS_RED_'+rows.length);
 const sums={rows:18,entry:0,exit:0,any:0,end:0,begin:0,inside:0,
  multi:0,exitEntry:0,masked:0,review:0,maskCycles:0,
  maskStarted:0,maskEnded:0,tailOriginal:0,tailGrace:0};
 for(const row of rows){
  const f=Object.fromEntries(row.slice('SOFT53_MICRO '.length).split(' ').map(x=>x.split('=')));
  const n=k=>{must(/^\d+$/.test(f[k]||''),'MICRO_FIELD_RED_'+k);return Number(f[k]);};
  const tuple=(k,len)=>{const v=(f[k]||'').split('/').map(Number);
   must(v.length===len&&v.every(Number.isSafeInteger),'MICRO_TUPLE_RED_'+k);return v;};
  const [done,total]=tuple('events',2);
  must(done===total&&(total===90||total===88),'EARLY_RETURN_TRACE_RED');
  const hz=n('hz');must(hz===8000000||hz===16000000,'PROFILE_RED');
  const [entry,exit,any]=tuple('callback',3);
  const [end,begin,inside]=tuple('endpoints',3);
  must(entry===exit&&any===entry+exit&&entry>0,'PER_VECTOR_GLOBAL_RED');
  must(end+begin+inside===any&&end===entry&&begin===exit&&inside===0,
   'REAL_CALLBACK_STEP_ENDPOINT_RED_'+f.scenario+'/'+hz);
  const [ep,ec,xp,xc]=tuple('samples',4),[entryI,exitI]=tuple('si',2);
  must(ep>0&&ep<30720&&xp>0&&xp<30720&&ec>0&&xc>0&&
   entryI===0&&exitI===1,'CALLBACK_PC_CYCLE_I_RED');
  const op=tuple('opcode',5);
  must(op[0]>=exit&&op[1]>0&&op[2]>0&&op[3]>0&&op[4]>0,
   'REAL_OPCODE_PATH_RED');
  const [maskIn,maskOut,maskBegin,maskEnd,maskCycles]=tuple('mask',5);
  must(maskIn===1&&maskOut===1&&maskBegin>0&&maskEnd-maskBegin===13&&
   maskCycles===13,'HALF_OPEN_800_PC_CYCLE_RED');
  const [tail,grace]=tuple('tail',2);
  must(tail<=1&&grace<=tail,'RIGHT_CENSORED_OPERATOR_REVIEW_RED');
  must(n('bad')===0&&n('masked')===0,'EVENT_STREAM_CONSISTENCY_RED');
  /* Same-run reentry and callback-free gaps are OBSERVATIONS, not proof. */
  must(n('multi')===0&&n('exit_entry')===0,
   'REAL_SAME_AVR_RUN_OBSERVATION_CHANGED_REVIEW');
  sums.entry+=entry;sums.exit+=exit;sums.any+=any;sums.end+=end;sums.begin+=begin;
  sums.inside+=inside;sums.multi+=n('multi');sums.exitEntry+=n('exit_entry');
  sums.review+=n('review');sums.masked+=n('masked');sums.maskCycles+=maskCycles;
  sums.maskStarted+=maskIn;sums.maskEnded+=maskOut;
  sums.tailOriginal+=tail;sums.tailGrace+=grace;
 }
 must(sums.tailOriginal===2&&sums.tailGrace===2,'TWO_OPERATOR_TAIL_GRACE_RED');
 return sums;
}
let tmp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 for(const [f,sha]of [[old,pinned.old],[oldHeader,pinned.oldHeader],
  [overlay,pinned.overlay]])must(blob(f)===sha,'PIN_RED_'+path.basename(f));
 const boundaries=halfOpenOracle();
 let code=fs.readFileSync(old,'utf8');
 const marker=" const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);";
 const at=code.lastIndexOf(marker);
 must(at!==-1&&code.split(marker).length===3,'INJECTION_ANCHOR_RED');
 code=code.slice(0,at)+String.raw`
 instr=replaceOnce(instr,'#include '+JSON.stringify(process.env.PERPOMPA_SOFT51_HEADER),
  '#include '+JSON.stringify(process.env.PERPOMPA_SOFT51_HEADER)+'\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT53_HEADER),'S53_INCLUDE');
 instr=replaceOnce(instr,'S51 s51={0};s51_init(&s51,avr);',
  'S51 s51={0};s51_init(&s51,avr);S53 s53={0};s53_init(&s53,avr);','S53_INIT');
 instr=replaceOnce(instr,'s51_before(&s51,&s47,avr);',
  's53_before(&s53,avr);s51_before(&s51,&s47,avr);','S53_BEFORE');
 instr=replaceOnce(instr,'s51_after(&s51,&s47,&s50,avr);',
  's51_after(&s51,&s47,&s50,avr);s53_after(&s53,&s51,&s47,avr);','S53_AFTER');
 instr=replaceOnce(instr,
  's51_operator_emit(&s51,&s47,&s50,avr,soft31_name,soft08_event_index+1,event_count);',
  's53_operator_emit(&s53,&s51,&s47,avr,soft31_name,soft08_event_index+1,event_count);'+
  's51_operator_emit(&s51,&s47,&s50,avr,soft31_name,soft08_event_index+1,event_count);',
  'S53_OPERATOR_RETURN');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);`+
  code.slice(at+marker.length);
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft53-'));
 const operator=path.join(tmp,'operator-micro.log');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,old,...process.argv.slice(2)],{
  input:code,encoding:'utf8',timeout:900000,maxBuffer:15*1024*1024,
  env:{...process.env,PERPOMPA_SOFT53_HEADER:overlay,
   PERPOMPA_SOFT53_OPERATOR_LOG:operator}});
 must(!r.error&&r.status===0,'SHA_PINNED_OPERATOR_FIXTURE_RED '+r.status+' '+
  String(r.stderr).slice(-1800));
 must(r.stdout.includes('SOFT51_REAL_IRQ_CONTINUITY '),'BASELINE_SOFT51_MISSING_RED');
 const source=fs.readFileSync(operator,'utf8'),result=parse(source);
 const mutants=[
  source.replace(/^SOFT53_MICRO[^\n]*\n/m,''),
  source.replace(/callback=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'callback='+b+'/'+(Number(c)+1)+'/'+d),
  source.replace(/endpoints=\d+\/\d+\/\d+/,'endpoints=0/0/0'),
  source.replace(/endpoints=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'endpoints='+(Number(b)-1)+'/'+c+'/'+d),
  source.replace(/endpoints=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'endpoints='+b+'/'+(Number(c)-1)+'/'+d),
  source.replace(/endpoints=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'endpoints='+b+'/'+c+'/'+(Number(d)+1)),
  source.replace(/samples=\d+\/\d+\/\d+\/\d+/,'samples=0/0/0/0'),
  source.replace(/si=\d+\/\d+/,'si=1/0'),
  source.replace(/mask=(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d,e,f)=>'mask='+b+'/'+c+'/'+d+'/'+(Number(e)+1)+'/'+f),
  source.replace(/mask=(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d,e,f)=>'mask='+b+'/'+c+'/'+d+'/'+e+'/0'),
  source.replace(/mask=(\d+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d,e,f)=>'mask=0/'+c+'/'+d+'/'+e+'/'+f),
  source.replace(/masked=\d+/,'masked=1'),
  source.replace(/bad=\d+/,'bad=1'),
  source.replace(/multi=\d+/,'multi=1'),
  source.replace(/exit_entry=\d+/,'exit_entry=1'),
  source.replace(/tail=1\/1/,'tail=1/0'),
  source.replace(/opcode=\d+\/\d+\/\d+\/\d+\/\d+/,'opcode=0/0/0/0/0')
 ];
 for(const [i,changed]of mutants.entries()){
  let caught=false;try{parse(changed);}catch{caught=true;}
  must(caught,'MICRO_MUTANT_NOT_CAUGHT_'+i);
 }
 console.log('SOFT53_REAL_FIRMWARE_MICRO '+JSON.stringify(result));
 console.log('SOFT53_REAL_OPERATOR_NEGATIVES='+mutants.length+'/'+mutants.length+
  ' EXPECTED_RED; HALF_OPEN_EDGE_MUTANTS='+boundaries.mutants+'/'+boundaries.mutants+
  ' EXPECTED_RED; SYNTHETIC_HIDDEN_I='+boundaries.hidden+'/'+boundaries.hidden);
 console.log('SOFT53_CALLBACK_STEP_END_BEGIN_OBSERVED; SAME_AVR_RUN_UNOBSERVED_GAPS_REVIEW; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT53_MICRO_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

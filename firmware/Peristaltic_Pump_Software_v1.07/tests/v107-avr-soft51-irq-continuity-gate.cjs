#!/usr/bin/env node
'use strict';
/* SHA-locked disposable instrumentation of SOFT50.  Historical source files
 * are neither edited nor promoted to a physical motor/USART acceptance. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const prior=path.join(__dirname,'v107-avr-soft50-epoch-reach-gate.cjs');
const header=path.join(__dirname,'v107-avr-soft51-irq-continuity.h');
const pins={prior:'e75bfd651df6b8d2faae5a9da4bcbbf14881ced7',header:'dcff87b0b1972a61de8bb96ca4547589e1449dd7'};
function must(x,msg){if(!x)throw Error(msg);}
function blob(f){const b=fs.readFileSync(f);return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function replaceOnce(s,a,b,label){must(s.split(a).length===2,'ANCHOR_RED_'+label);return s.replace(a,b);}
function intervalOracle(){
 const begin=1000,end=1013,points=[begin-1,begin,end-1,end];
 const expected=[false,true,true,false];
 const correct=c=>c>=begin&&c<end;
 must(points.every((p,i)=>correct(p)===expected[i]),'HALF_OPEN_BOUNDARY_RED');
 const adversaries=[c=>c>begin&&c<end,c=>c>=begin&&c<=end,
  c=>c>=begin,c=>c<end];
 for(const [i,bad] of adversaries.entries())must(points.some((p,j)=>bad(p)!==expected[j]),
  'HALF_OPEN_MUTANT_NOT_CAUGHT_'+i);
 return adversaries.length;
}
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]),code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT51_IRQ '));
 must(rows.length===18,'OPERATOR_RETURN_MISSING_RED_'+rows.length);
 const sums={rows:rows.length,entries:0,exits:0,any:0,reti:0,sei:0,cli:0,
   in_sreg:0,out_sreg:0,masks:0,masked_callbacks:0,
   tail_seen:0,tail_restored:0,tail_bad:0,multi:0,exit_entry:0,same:0};
 let operatorTail=[];
 for(const row of rows){
  const f=Object.fromEntries(row.slice(11).split(' ').map(x=>x.split('=')));
  const n=k=>{must(/^\d+$/.test(f[k]||''),'FIELD_RED_'+k);return Number(f[k]);};
  const tuple=(k,count)=>{const a=(f[k]||'').split('/').map(Number);
   must(a.length===count&&a.every(x=>Number.isSafeInteger(x)&&x>=0),'TUPLE_RED_'+k);return a;};
  const [done,total]=tuple('events',2);must(done===total&&(total===90||total===88),'RETURN_EVENTS_RED');
  const hz=n('hz');must(hz===8000000||hz===16000000,'HZ_RED');
  const [entries,exits]=tuple('irq',2),any=n('any');
  must(entries===exits&&any===entries+exits,'PER_VECTOR_ANY_RED');
  const [ei,xo]=tuple('callback_i',2);
  must(ei===entries&&xo===exits&&n('callback_pc')===entries&&
    n('any_pc')===entries&&n('any_reti_i')===exits,'CALLBACK_PC_I_RED');
  const [ep,ec,xp,xc]=tuple('callback_sample',4);
  must(ep>0&&ep<30720&&xp>0&&xp<30720&&ec>0&&xc>0,
   'CALLBACK_SAMPLE_PC_CYCLE_RED');
  /* Zero is an observation of THIS fixture, not proof of hidden absence. */
  must(n('exit_entry')===0&&n('multi')===0&&n('same')===0,
   'SAME_RUN_OBSERVATION_CHANGED_REVIEW_RED');
  const [reti,sei,cli,ins,outs]=tuple('opcodes',5);
  must(reti>=exits&&sei>0&&cli>0&&ins>0&&outs>0,'REAL_OPCODE_COVERAGE_RED');
  const [maskStarts,maskEnds,maskBad,opIn,opRestore]=tuple('mask',5);
  must(maskStarts===1&&maskEnds===1&&maskBad===0&&opIn===1&&opRestore===1,
   'REAL_800_HALF_OPEN_RED');
  must(n('mask_begin')>0&&n('mask_end')-n('mask_begin')===13&&
    n('mask_i')===1&&n('masked_callbacks')===0,'MASK_CALLBACK_REVIEW_RED');
  const [tail,restored,bad]=tuple('tail',3);
  must(tail<=1&&restored<=tail&&bad===0&&n('active336')===0,'TAIL_INVARIANT_RED');
  if(tail){must(restored===1&&n('tail_cycles')>0&&
   n('tail_atomic_cycles')>n('tail_cycles'),'OPERATOR_TAIL_GRACE_RED');
   operatorTail.push({hz,scenario:f.scenario,cycles:n('tail_cycles'),
    atomic:n('tail_atomic_cycles')});}
  must(n('bad')===0,'CALLBACK_SEQUENCE_RED');
  sums.entries+=entries;sums.exits+=exits;sums.any+=any;
  sums.reti+=reti;sums.sei+=sei;sums.cli+=cli;sums.in_sreg+=ins;sums.out_sreg+=outs;
  sums.masks+=maskEnds;sums.masked_callbacks+=n('masked_callbacks');
  sums.tail_seen+=tail;sums.tail_restored+=restored;sums.tail_bad+=bad;
  sums.multi+=n('multi');sums.exit_entry+=n('exit_entry');sums.same+=n('same');
 }
 must(sums.tail_seen===2&&sums.tail_restored===2,'REAL_OPERATOR_336_TAIL_RED');
 return {...sums,operatorTail};
}
let temp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 must(blob(prior)===pins.prior,'PRIOR_PIN_RED');
 must(blob(header)===pins.header,'HEADER_PIN_RED');
 let code=fs.readFileSync(prior,'utf8');
 const insertion=" const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);";
 must(code.split(insertion).length===3,'S51_PRIOR_NESTING_RED');
 const at=code.lastIndexOf(insertion);
 code=code.slice(0,at)+String.raw`
 instr=replaceOnce(instr,'#include '+JSON.stringify(process.env.PERPOMPA_SOFT50_HEADER),
  '#include '+JSON.stringify(process.env.PERPOMPA_SOFT50_HEADER)+'\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT51_HEADER),'S51_INCLUDE');
 instr=replaceOnce(instr,'S50 s50={0};',
  'S50 s50={0};S51 s51={0};s51_init(&s51,avr);','S51_INIT');
 instr=replaceOnce(instr,
  's50_before(&s50,&s49,&s47,avr,soft31_mode_changed,avr->data[in_menu_addr],avr->data[in_action_addr]);',
  's51_before(&s51,&s47,avr);s50_before(&s50,&s49,&s47,avr,soft31_mode_changed,avr->data[in_menu_addr],avr->data[in_action_addr]);','S51_BEFORE');
 instr=replaceOnce(instr,
  's50_after(&s50,&s49,&s47,avr,soft31_mode_changed,avr->data[in_menu_addr]);',
  's50_after(&s50,&s49,&s47,avr,soft31_mode_changed,avr->data[in_menu_addr]);s51_after(&s51,&s47,&s50,avr);','S51_AFTER');
 instr=replaceOnce(instr,
  's50_operator_emit(&s50,&s49,&s47,avr,soft08_start,soft31_name,',
  's51_operator_emit(&s51,&s47,&s50,avr,soft31_name,soft08_event_index+1,event_count);'+
  's50_operator_emit(&s50,&s49,&s47,avr,soft08_start,soft31_name,','S51_OPERATOR_RETURN');
 instr=replaceOnce(instr,'(soft31_slow?9000:4400))*clock/1000)break;',
  '(soft31_slow?9000:4400))*clock/1000){'+
  'if(soft31&&s47.have_active&&s47.active==0u){s51_tail_hold(&s51,&s47,avr);}'+
  'else{if(soft31)s51_tail_release(&s51,&s47,avr);break;}}','S51_OPERATOR_336_GRACE');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);`+code.slice(at+insertion.length);
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'soft51-irq-'));
 const operator=path.join(temp,'operator.log');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,prior,...process.argv.slice(2)],{
  input:code,encoding:'utf8',timeout:900000,maxBuffer:8*1024*1024,
  env:{...process.env,PERPOMPA_SOFT51_HEADER:header,PERPOMPA_SOFT51_OPERATOR_LOG:operator,
   PERPOMPA_SOFT50_EXTEND:''}});
 must(!r.error&&r.status===0,'SOURCE_FIXTURE_RED '+r.status+' '+String(r.stderr).slice(-1600));
 must(r.stdout.includes('SOFT50_REAL_OPERATOR '),'BASELINE_OPERATOR_RED');
 const log=fs.readFileSync(operator,'utf8'),result=parse(log);
 const boundaryMutants=intervalOracle();
 const mutants=[
  log.replace(/^SOFT51_IRQ[^\n]*\n/m,''),
  log.replace(/callback_i=\d+\/\d+/,'callback_i=0/0'),
  log.replace(/callback_pc=\d+/,'callback_pc=0'),
  log.replace(/any_pc=\d+/,'any_pc=0'),
  log.replace(/any_reti_i=\d+/,'any_reti_i=0'),
  log.replace(/callback_sample=\d+\/\d+\/\d+\/\d+/,'callback_sample=0/0/0/0'),
  log.replace(/irq=(\d+)\/(\d+)/,(_m,a,b)=>`irq=${a}/${Number(b)+1}`),
  log.replace(/any=\d+/,'any=0'),
  log.replace(/mask=\d+\/\d+\/\d+\/\d+\/\d+/,'mask=1/1/1/1/1'),
  log.replace(/mask_begin=\d+/,'mask_begin=1'),
  log.replace(/mask_end=\d+/,'mask_end=1'),
  log.replace(/mask_i=\d+/,'mask_i=0'),
  log.replace(/masked_callbacks=\d+/,'masked_callbacks=1'),
  log.replace(/tail=1\/1\/0/,'tail=1/0/0'),
  log.replace(/tail=1\/1\/0 tail_cycles=\d+/,'tail=1/1/0 tail_cycles=0'),
  log.replace(/bad=\d+/,'bad=1'),
  log.replace(/active336=\d+/,'active336=1'),
  log.replace(/multi=\d+/,'multi=1'),
  log.replace(/exit_entry=\d+/,'exit_entry=1'),
  log.replace(/same=\d+/,'same=1'),
  log.replace(/exit_entry=\d+/,'exit_entry=999999'),
  log.replace(/same=\d+/,'same=999999'),
  log.replace(/opcodes=\d+\/\d+\/\d+\/\d+\/\d+/,'opcodes=0/0/0/0/0')];
 for(const [i,bad]of mutants.entries()){
  let caught=false;try{parse(bad);}catch{caught=true;}
  must(caught,'MUTANT_NOT_CAUGHT_'+i);
 }
 console.log('SOFT51_REAL_IRQ_CONTINUITY '+JSON.stringify(result));
 console.log('SOFT51_HALF_OPEN_BEGIN_END_4_OF_4; BOUNDARY_MUTANTS='+
   boundaryMutants+'/'+boundaryMutants+' EXPECTED_RED (SYNTHETIC_ORACLE_ONLY)');
 console.log('SOFT51_NEGATIVES='+mutants.length+'/'+mutants.length+' EXPECTED_RED');
 console.log('SOFT51_SAME_AVR_RUN_UNSEEN_GAPS_REVIEW; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT51_IRQ_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

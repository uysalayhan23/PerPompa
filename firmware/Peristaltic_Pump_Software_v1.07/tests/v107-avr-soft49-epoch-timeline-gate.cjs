#!/usr/bin/env node
'use strict';
/* Retain historical SOFT34/47 bytes. Inject a read-only source/PC timeline
 * at runtime and test classifier mutants; do not claim an unobserved PC. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const prior=path.join(__dirname,'v107-avr-soft47-atomic-path-gate.cjs');
const header=path.join(__dirname,'v107-avr-soft49-epoch-timeline.h');
const pins={prior:'80ae211817a3fec6a880f4b71475d63fe828b908',
 header:'df8b8a5b129eb8d6644623e69fcef126ea3748a6'};
function blob(p){const b=fs.readFileSync(p);return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function must(v,m){if(!v)throw Error(m);}
function replace(s,old,replacement,label){must(s.split(old).length===2,'ANCHOR_RED_'+label);return s.replace(old,replacement);}
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(s=>s.startsWith('SOFT49_EPOCH_TRACE '));
 must(rows.length===8,'TRACE_COUNT_RED');
 const totals={samples:0,mismatch:0,guard:0,guard_mismatch:0,branch:0,in:0,cli:0,mode_changes:0,unbracketed:0,tail336:0,overlap336:0,pc_bracketed:0};
 const examples=[];
 for(const row of rows){
  const fields=Object.fromEntries(row.slice('SOFT49_EPOCH_TRACE '.length).split(' ').map(x=>x.split('=')));
  for(const key of Object.keys(totals)){
   must(/^\d+$/.test(fields[key]),'TRACE_INVALID_'+key);
   totals[key]+=Number(fields[key]);
  }
  must(Number(fields.unbracketed)<=Number(fields.mode_changes),'UNBRACKETED_RED');
  must(Number(fields.guard_mismatch)<=Number(fields.guard),'GUARD_RED');
  must(Number(fields.pc_bracketed)<=Number(fields.mode_changes),'BRACKET_RED');
  must(Number(fields.in)<=Number(fields.samples),'PC_COUNT_RED');
  if(Number(fields.mode_changes)>0){
   const sample={pre:Number(fields.first_pre_pc),post:Number(fields.first_post_pc),
    cycles:Number(fields.first_cycle_span),i_pre:Number(fields.first_i_pre),i_post:Number(fields.first_i_post)};
   must(Number.isInteger(sample.cycles)&&sample.cycles>0&&
    [sample.i_pre,sample.i_post].every(x=>x===0||x===1),'FIRST_INTERVAL_RED');
   examples.push(sample);
  }
 }
 return {...totals,examples};
}
const boot=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]);const code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
let audit;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 for(const [p,sha] of [[prior,pins.prior],[header,pins.header]])must(blob(p)===sha,'PIN_RED_'+path.basename(p));
 let gate=fs.readFileSync(prior,'utf8');
 gate=replace(gate,' const tempC=path.join(tmp,\'probe.c\');fs.writeFileSync(tempC,instr);',String.raw`
 instr=replaceOnce(instr,'#include '+JSON.stringify(overlay),
  '#include '+JSON.stringify(overlay)+'\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT49_HEADER),'TIMELINE_INCLUDE');
 instr=replaceOnce(instr,'S47 s47={0};s47_init(&s47,avr);',
  'S47 s47={0};s47_init(&s47,avr);S49 s49={0};s49_init(&s49);','TIMELINE_INIT');
 instr=replaceOnce(instr,'s47_before(&s47,avr);avr_run(avr);s47_after(&s47,avr);',
  's49_before(&s49,&s47,avr);s47_before(&s47,avr);avr_run(avr);s47_after(&s47,avr);s49_after(&s49,&s47,avr);','TIMELINE_STEP');
 if(!instr.includes('s47_emit(&s47);avr_terminate(avr);'))throw Error('TIMELINE_TAIL_ANCHOR_RED');
 instr=instr.replaceAll('s47_emit(&s47);avr_terminate(avr);',
  's49_emit(&s49,&s47);s47_emit(&s47);avr_terminate(avr);');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);`,'PROBE_INSTRUMENTATION');
 audit=fs.mkdtempSync(path.join(os.tmpdir(),'soft49-trace-'));
 const file=path.join(audit,'trace.log');
 const child=cp.spawnSync(process.execPath,['-e',boot,prior,...process.argv.slice(2)],{
  input:gate,encoding:'utf8',timeout:900000,maxBuffer:8*1024*1024,
  env:{...process.env,PERPOMPA_SOFT49_HEADER:header,PERPOMPA_SOFT49_AUDIT_LOG:file}});
 must(!child.error&&child.status===0,'BASELINE_RED '+child.status+' '+child.stderr?.slice(-400));
 const log=fs.readFileSync(file,'utf8'),totals=parse(log);
 const mutants=[
  log.replace(/samples=\d+/, 'samples=-1'),
  log.replace(/unbracketed=\d+/, 'unbracketed=99999999'),
  log.replace(/^SOFT49_EPOCH_TRACE[^\n]*\n/m,'')];
 for(let k=0;k<mutants.length;k++){let caught=false;try{parse(mutants[k]);}catch{caught=true;}
  must(caught,'NEGATIVE_NOT_CAUGHT_'+k);}
 const m=child.stdout.match(/SOFT47_REAL_ATOMIC_TRACE (\{[^\n]+\})/);
 must(m,'SOFT47_TRACE_MISSING');const old=JSON.parse(m[1]);
 console.log('SOFT49_TIMELINE '+JSON.stringify(totals));
 console.log('SOFT49_336_CENSOR_ATTRIBUTION '+JSON.stringify({reported:old.censored[0],tail:totals.tail336,overlap:totals.overlap336,
  remainder:old.censored[0]-totals.tail336-totals.overlap336}));
 console.log('SOFT49_TIMELINE_MUTANTS=3/3 EXPECTED_RED');
 console.log('SOFT49_UNSEEN_PC_AND_SAME_AVR_RUN_GAPS_REVIEW; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT49_TIMELINE_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(audit)fs.rmSync(audit,{recursive:true,force:true});}

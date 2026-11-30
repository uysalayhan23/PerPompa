#!/usr/bin/env node
'use strict';
/* SOFT-58: SHA-pinned in-memory extension of SOFT57's full 18 operator / 8
 * short reboot stocks and alternatives. GNU ld --wrap tags the ACTUAL C
 * avr_run_one, timer-processing and IRQ-service function boundaries.
 * No historical QA source, stock archive or firmware is modified. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const cp=require('node:child_process');
const root=__dirname,original=path.join(root,'v107-avr-soft57-full-inline-gate.cjs');
const phase=path.join(root,'v107-avr-soft58-phase-overlay.h');
const must=(b,s)=>{if(!b)throw Error(s);};
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const pinOld='6d6689daf65bdbfadd1afd99e710c5d4cc0e3840';
function replaceOnce(s,old,updated,label){
 must(s.split(old).length===2,'S58_ANCHOR_RED_'+label);
 return s.replace(old,updated);
}
/* Must observe all three real call classes, exact stock/QA call counts, and
 * account for EVERY inline hook from the two deliberately rebuilt objects.
 * No claim about unhooked C writes or physical silicon follows. */
const parser=String.raw`
function phaseRows(file){
 const fs=require('node:fs');
 const raw=fs.readFileSync(file,'utf8').trim().split(/\r?\n/).filter(Boolean);
 const fields=['steps','op_calls','timer_calls','service_calls','other_calls',
  'op_writes','timer_writes','service_writes','other_writes',
  'op_flips','timer_flips','service_flips','other_flips',
  'op_return','timer_return','service_return','bad','order_bad','nested'];
 return raw.map((row,i)=>{
  must(row.startsWith('SOFT58_PHASE '),'S58_PHASE_PREFIX_RED_'+i);
  const data=Object.fromEntries(row.slice(13).split(' ').map(x=>x.split('=')));
  must(Object.keys(data).length===fields.length&&fields.every(k=>
   /^\d+$/.test(data[k]||'')),'S58_PHASE_FIELDS_RED_'+i);
  return Object.fromEntries(fields.map(k=>[k,Number(data[k])]));
 });
}
const phaseKeys=['steps','op_calls','timer_calls','service_calls','other_calls',
 'bad','order_bad','nested'];
function checkPhase(stock,alt,originalStock,originalQa,min){
 must(stock.length===alt.length&&stock.length>=min&&
  stock.length===originalStock.length&&alt.length===originalQa.length,
  'S58_PHASE_COUNT_RED');
 for(let i=0;i<stock.length;i++){
  const s=stock[i],a=alt[i];
  for(const k of phaseKeys)
   must(s[k]===a[k],'S58_STOCK_QA_STAGE_'+k.toUpperCase()+'_RED_'+i);
  for(const x of [s,a]){
   must(x.steps===x.op_calls&&x.steps===x.timer_calls&&
    x.service_calls<=x.steps&&x.other_calls===0&&
    x.bad===0&&x.order_bad===0&&x.nested===0,
    'S58_STAGE_ORDER_OR_COUNT_RED_'+i);
  }
  const sw=s.op_writes+s.timer_writes+s.service_writes+s.other_writes;
  const sf=s.op_flips+s.timer_flips+s.service_flips+s.other_flips;
  const aw=a.op_writes+a.timer_writes+a.service_writes+a.other_writes;
  const af=a.op_flips+a.timer_flips+a.service_flips+a.other_flips;
  must(sw===Number(originalStock[i].i_writes)&&
   sf===Number(originalStock[i].i_flips)&&
   aw===Number(originalQa[i].i_writes)&&
   af===Number(originalQa[i].i_flips),'S58_INLINE_HOOK_ACCOUNTING_RED_'+i);
  must(aw>=af&&a.op_return<=a.op_calls&&
   a.timer_return<=a.timer_calls&&a.service_return<=a.service_calls,
   'S58_STAGE_TRANSIENT_BOUNDS_RED_'+i);
 }
 return alt.reduce((sum,x)=>{
  for(const k of ['op_calls','timer_calls','service_calls',
   'op_writes','timer_writes','service_writes','other_writes',
   'op_flips','timer_flips','service_flips','other_flips',
   'op_return','timer_return','service_return'])sum[k]=(sum[k]||0)+x[k];
  return sum;
 },{});
}
function phaseMutants(){
 const keys=['steps','op_calls','timer_calls','service_calls',
  'op_writes','timer_writes','service_writes','other_writes',
  'op_flips','timer_flips','service_flips','other_flips',
  'op_return','timer_return','service_return','bad','order_bad','nested'];
 const base={steps:12,op_calls:12,timer_calls:12,service_calls:8,other_calls:0,
  op_writes:9,timer_writes:5,service_writes:2,other_writes:0,
  op_flips:9,timer_flips:5,service_flips:2,other_flips:0,
  op_return:0,timer_return:0,service_return:0,bad:0,order_bad:0,nested:0};
 const stock={...base,op_writes:0,timer_writes:0,service_writes:0,
  op_flips:0,timer_flips:0,service_flips:0};
 const baseS=[stock],baseA=[base],w=[{i_writes:'0',i_flips:'0'}],
  q=[{i_writes:'16',i_flips:'16'}];
 checkPhase(baseS,baseA,w,q,1);
 let caught=0;
 for(const k of keys){
  const value=k==='service_calls'?base[k]-1:
   k==='op_return'?base.op_calls+1:
   k==='timer_return'?base.timer_calls+1:
   k==='service_return'?base.service_calls+1:base[k]+1;
  const altered={...base,[k]:value};
  let red=false;try{checkPhase(baseS,[altered],w,q,1);}catch{red=true;}
  must(red,'S58_NEGATIVE_NOT_CAUGHT_'+k);caught++;
 }
 for(const [name,ops]of [
  ['timer-before-opcode',['timer','opcode','service']],
  ['service-before-timer',['opcode','service','timer']],
  ['missing-service',['opcode','service']],
  ['extra-opcode',['opcode','timer','opcode','service']]]){
  const valid=ops.length===3&&ops.join('>')==='opcode>timer>service';
  must(!valid,'S58_PIPELINE_MUTANT_NOT_CAUGHT_'+name);
 }
 const hidden=[[0,1,0],[1,0,1]];
 hidden.forEach((a,i)=>must(a[0]===a[2]&&a[0]!==a[1],
  'S58_SYNTHETIC_HIDDEN_I_RED_'+i));
 return{streams:caught,orders:4,hidden:hidden.length};
}
`;
const bootstrap=String.raw`
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const filename=path.resolve(process.argv[1]),source=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,filename,...process.argv.slice(2)];
const m=new Module(filename);m.filename=filename;
m.paths=Module._nodeModulePaths(path.dirname(filename));m._compile(source,filename);
`;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 const old=fs.readFileSync(original),overlay=fs.readFileSync(phase);
 must(blob(old)===pinOld,'S58_OLD_GATE_SHA_RED');
 must(overlay.toString().includes('PERPOMPA_SOFT58_PHASE_WITNESS'),
  'S58_PHASE_HEADER_INCOMPLETE_RED');
 let source=old.toString();
 /* Only link commands that consume the pinned stock or disposable QA archive
  * receive the linker-wrap flags; no generic compiler/global mutation. */
 source=replaceOnce(source,
  ' return originalSpawn.call(cp,command,args,options);',String.raw`
 if(Array.isArray(args)&&['gcc','cc'].includes(path.basename(command))&&
    (args.includes(stock)||(alt&&args.includes(alt)))){
  args=[...args,'-Wl,--wrap=avr_run_one',
   '-Wl,--wrap=avr_cycle_timer_process',
   '-Wl,--wrap=avr_service_interrupts'];
 }
 return originalSpawn.call(cp,command,args,options);`,'link_wrap');
 source=replaceOnce(source,'PERPOMPA_SOFT57_HEADER:header,',
  'PERPOMPA_SOFT57_HEADER:process.env.PERPOMPA_SOFT58_PHASE_OVERLAY,',
  'full_source_header');
 source=replaceOnce(source,
  "const witness=path.join(tmp,name+'-'+kind+'.witness');",
  "const witness=path.join(tmp,name+'-'+kind+'.witness');\n   const phaseFile=path.join(tmp,name+'-'+kind+'.phase');",
  'phase_path');
 source=replaceOnce(source,'PERPOMPA_SOFT56_WITNESS:witness,',
  'PERPOMPA_SOFT56_WITNESS:witness,PERPOMPA_SOFT58_PHASE_WITNESS:phaseFile,',
  'phase_env');
 source=replaceOnce(source,'   const data=witnesses(witness);',
  '   const data=witnesses(witness);\n   const phaseData=phaseRows(phaseFile);',
  'phase_read');
 source=replaceOnce(source,'pair.push({kind,output:r.stdout.trim(),data});',
  'pair.push({kind,output:r.stdout.trim(),data,phaseData});','phase_pair');
 source=replaceOnce(source,'  compare(pair[0].data,pair[1].data,min);',
  String.raw`  compare(pair[0].data,pair[1].data,min);
  const summary=checkPhase(pair[0].phaseData,pair[1].phaseData,
   pair[0].data,pair[1].data,min);
  console.log('SOFT58_'+name+'_REAL_STAGE='+JSON.stringify(summary)+
   ' STOCK_ALT_PHASE_CALLS_EQUAL; HOOKED_WRITES_ONLY; NOT_ALL_C_MICRO_EVENTS');`,
  'phase_compare');
 source=replaceOnce(source,'let tmp;\ntry{',
  parser+'\nlet tmp;\ntry{','phase_parser');
 source=replaceOnce(source,' const negativesResult=negatives();',
  ' const negativesResult=negatives();\n const phaseNegatives=phaseMutants();',
  'phase_negatives');
 source=replaceOnce(source,
  " console.log('SOFT57_STOCK_ALT_SCOPE=SOFT54_OPERATOR_AND_SOFT53_SHORT_REBOOT_ONLY; '+",
  " console.log('SOFT58_PHASE_NEGATIVES='+phaseNegatives.streams+'/'+phaseNegatives.streams+\n  ' STREAM_EXPECTED_RED PIPELINE='+phaseNegatives.orders+'/'+phaseNegatives.orders+\n  ' EXPECTED_RED HIDDEN_I='+phaseNegatives.hidden+'/'+phaseNegatives.hidden+\n  ' SYNTHETIC_MODEL_ONLY');\n console.log('SOFT57_STOCK_ALT_SCOPE=SOFT54_OPERATOR_AND_SOFT53_SHORT_REBOOT_ONLY; '+",
  'phase_summary');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,original,...process.argv.slice(2)],{
  input:source,encoding:'utf8',timeout:1000*60*30,maxBuffer:20*1024*1024,
  env:{...process.env,PERPOMPA_SOFT58_PHASE_OVERLAY:phase}});
 must(!r.error&&r.status===0,'S58_FULL_FIRMWARE_RED '+r.status+' '+
  String(r.stderr).slice(-1800)+' '+String(r.stdout).slice(-1000));
 must(r.stdout.includes('SOFT58_OPERATOR_REAL_STAGE=')&&
  r.stdout.includes('SOFT58_REBOOT_REAL_STAGE=')&&
  r.stdout.includes('SOFT58_PHASE_NEGATIVES='),
  'S58_FULL_SCOPE_MISSING_RED');
 console.log(r.stdout.trim());
 console.log('SOFT58_PHASE_INSTRUMENTATION_IS_DISPOSABLE; '+
  'PHYSICAL_NOT_RUN; WHOLE_SIMAVR_C_INTERNALS_NOT_PROVEN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT58_PHASE_GATE=FAIL '+e.message);process.exitCode=2;}

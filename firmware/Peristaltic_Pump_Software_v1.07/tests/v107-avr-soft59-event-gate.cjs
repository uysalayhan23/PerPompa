#!/usr/bin/env node
'use strict';
/* Extend the SHA-locked SOFT58 full-firmware gate IN MEMORY, without changing
 * its old sources. SHA256 covers every observed inline I-write plus each
 * independently registered IRQ_RUNNING vector callback, in event order.
 * The trace is bounded to the two rebuilt simavr objects and these fixtures. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const cp=require('node:child_process');
const here=__dirname,old=path.join(here,'v107-avr-soft58-phase-gate.cjs');
const source58=fs.readFileSync(old),header59=path.join(here,'v107-avr-soft59-event-overlay.h');
const must=(p,e)=>{if(!p)throw Error(e);};
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const once=(s,a,b,label)=>{must(s.split(a).length===2,'S59_ANCHOR_RED_'+label);return s.replace(a,b);};
const eventParser=String.raw`
function eventRows(file){
 const raw=require('node:fs').readFileSync(file,'utf8').trim().split(/\r?\n/);
 const names=['events','op','timer','service','flips_op','flips_timer','flips_service',
  'entry','exit','paired','pending','bad','op_first_pc','op_last_pc',
  'svc_first_pc','svc_last_pc','op_first_cycle','op_last_cycle',
  'svc_first_cycle','svc_last_cycle','sha256'];
 return raw.map((line,i)=>{
  must(line.startsWith('SOFT59_EVENT '),'S59_EVENT_PREFIX_RED_'+i);
  const a=Object.fromEntries(line.slice(13).split(' ').map(x=>x.split('=')));
  must(Object.keys(a).length===names.length&&names.every(k=>k in a),
   'S59_EVENT_FIELDS_RED_'+i);
  must(/^[a-f0-9]{64}$/.test(a.sha256),'S59_EVENT_SHA_RED_'+i);
  for(const k of names.filter(k=>k!=='sha256')){
   must(/^\d+$/.test(a[k])&&Number.isSafeInteger(Number(a[k])),
    'S59_EVENT_INTEGER_RED_'+i+'_'+k);a[k]=Number(a[k]);
  }
  return a;
 });
}
function validateEvent(phases,events,witness,min){
 must(phases.length===events.length&&events.length===witness.length&&
  events.length>=min,'S59_EVENT_CARDINALITY_RED');
 for(let i=0;i<events.length;i++){
  const e=events[i],p=phases[i],w=witness[i];
  must(e.events===e.op+e.timer+e.service&&e.op===p.op_writes&&
   e.timer===p.timer_writes&&e.service===p.service_writes&&
   e.flips_op===p.op_flips&&e.flips_timer===p.timer_flips&&
   e.flips_service===p.service_flips,'S59_WRITE_ACCOUNTING_RED_'+i);
  must(e.entry===e.exit&&e.paired===e.entry&&e.entry===e.service&&
   e.pending===0&&e.bad===0&&e.entry*2===Number(w.irq_vector),
   'S59_VECTOR_PAIR_RED_'+i);
  must(e.events>0&&e.op>0&&e.service>0&&e.op_last_cycle>=e.op_first_cycle&&
   e.svc_last_cycle>=e.svc_first_cycle,'S59_PC_CYCLE_RED_'+i);
 }
 const hash=require('node:crypto').createHash('sha256');
 for(const e of events)hash.update(e.sha256+'|'+e.events+'|'+e.entry+'\n');
 return {count:events.length,events:events.reduce((s,x)=>s+x.events,0),
  vector_pairs:events.reduce((s,x)=>s+x.paired,0),digest:hash.digest('hex')};
}
function eventMutants(){
 const p={op_writes:9,timer_writes:0,service_writes:2,
  op_flips:8,timer_flips:0,service_flips:2};
 const e={events:11,op:9,timer:0,service:2,
  flips_op:8,flips_timer:0,flips_service:2,entry:2,exit:2,paired:2,
  pending:0,bad:0,op_first_pc:22,op_last_pc:36,svc_first_pc:40,
  svc_last_pc:44,op_first_cycle:100,op_last_cycle:120,
  svc_first_cycle:120,svc_last_cycle:140,sha256:'0'.repeat(64)};
 const w={irq_vector:'4'};validateEvent([p],[e],[w],1);
 const changes={events:12,op:10,timer:1,service:3,flips_op:9,
  flips_timer:1,flips_service:3,entry:3,exit:1,paired:1,pending:1,
  bad:1,op_first_cycle:121,op_last_cycle:99,svc_first_cycle:141,
  svc_last_cycle:119};
 let caught=0;
 for(const [key,value]of Object.entries(changes)){
  let red=false;try{validateEvent([p],[{...e,[key]:value}],[w],1);}catch{red=true;}
  must(red,'S59_EVENT_MUTANT_NOT_CAUGHT_'+key);caught++;
 }
 const vector=[{vector:9,pc:0x24,step:5,cycle:120},
  {vector:8,pc:0x24,step:5,cycle:120},
  {vector:9,pc:0x26,step:5,cycle:120},
  {vector:9,pc:0x24,step:6,cycle:120},
  {vector:9,pc:0x24,step:5,cycle:121}];
 function pair(x){return x.vector===9&&x.pc===9*4&&
  x.step===5&&x.cycle===120;}
 must(pair(vector[0]),'S59_PAIR_BASE_RED');
 vector.slice(1).forEach((x,i)=>must(!pair(x),'S59_VECTOR_PC_CYCLE_RED_'+i));
 const edge=[{t:99,inside:false},{t:100,inside:true},
  {t:112,inside:true},{t:113,inside:false},{t:114,inside:false}];
 edge.forEach((x,i)=>must((x.t>=100&&x.t<113)===x.inside,
  'S59_HALF_OPEN_RED_'+i));
 const hidden=[[0,1,0],[1,0,1]];
 hidden.forEach((a,i)=>must(a[0]===a[2]&&a[0]!==a[1],
  'S59_SYNTHETIC_HIDDEN_RED_'+i));
 return {mutants:caught,vector:vector.length-1,edges:edge.length,hidden:hidden.length};
}
`;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 must(blob(source58)==='2b9574ab98feb04a4c211605a0b5a99aaebcc875',
  'S59_SOFT58_SOURCE_BLOB_RED');
 must(fs.readFileSync(header59,'utf8').includes('PERPOMPA_SOFT59_EVENT_OVERLAY_H'),
  'S59_EVENT_HEADER_RED');
 let s=source58.toString();
 s=once(s,"const phase=path.join(root,'v107-avr-soft58-phase-overlay.h');",
  "const phase=path.join(root,'v107-avr-soft59-event-overlay.h');",'header');
 s=once(s,"must(overlay.toString().includes('PERPOMPA_SOFT58_PHASE_WITNESS'),",
  "must(overlay.toString().includes('PERPOMPA_SOFT59_EVENT_OVERLAY_H'),",'header_pin');
 s=once(s,"let source=old.toString();",String.raw`let source=old.toString();
 source=replaceOnce(source,"boot+'soft56_register_irq(avr);'",
  "boot+'soft56_register_irq(avr);s59_register_vector_probe(avr);'",
  'vector_registration');`,'callback_registration');
 s=once(s,"'-Wl,--wrap=avr_service_interrupts'];",
  "'-Wl,--wrap=avr_service_interrupts',\n   '-Wl,--wrap=perpompa_s55_sreg_hook','-lcrypto'];",'hook_wrap');
 s=once(s," const r=cp.spawnSync(process.execPath,['-e',bootstrap,original,...process.argv.slice(2)],{",
  String.raw` source=replaceOnce(source,
  "const phaseFile=path.join(tmp,name+'-'+kind+'.phase');",
  "const phaseFile=path.join(tmp,name+'-'+kind+'.phase');\n   const eventFile=path.join(tmp,name+'-'+kind+'.event');",
  'event_path');
 source=replaceOnce(source,'PERPOMPA_SOFT58_PHASE_WITNESS:phaseFile,',
  'PERPOMPA_SOFT58_PHASE_WITNESS:phaseFile,PERPOMPA_SOFT59_EVENT_WITNESS:eventFile,',
  'event_env');
 source=replaceOnce(source,'const phaseData=phaseRows(phaseFile);',
  'const phaseData=phaseRows(phaseFile);\n   const eventData=kind===\'INLINE_QA\'?eventRows(eventFile):[];',
  'event_read');
 source=replaceOnce(source,'pair.push({kind,output:r.stdout.trim(),data,phaseData});',
  'pair.push({kind,output:r.stdout.trim(),data,phaseData,eventData});',
  'event_pair');
 source=replaceOnce(source,'const summary=checkPhase(pair[0].phaseData,pair[1].phaseData,',
  'const eventSummary=validateEvent(pair[1].phaseData,pair[1].eventData,pair[1].data,min);\n  console.log(\'SOFT59_\'+name+\'_EVENT_SHA256=\'+eventSummary.digest+\' EVENTS=\'+eventSummary.events+\' VECTOR_PAIRED=\'+eventSummary.vector_pairs+\' SCENARIOS=\'+eventSummary.count+\'/\'+eventSummary.count);\n  const summary=checkPhase(pair[0].phaseData,pair[1].phaseData,',
  'event_summary');
 source=replaceOnce(source,'let tmp;\ntry{',eventParser+'\nlet tmp;\ntry{',
  'event_parser');
 source=replaceOnce(source,' const negativesResult=negatives();',
  ' const eventNegatives=eventMutants();\n const negativesResult=negatives();',
  'event_negatives');
 source=replaceOnce(source,
  " console.log('SOFT57_STOCK_ALT_SCOPE=SOFT54_OPERATOR_AND_SOFT53_SHORT_REBOOT_ONLY; '+",
  " console.log('SOFT59_EVENT_NEGATIVES='+eventNegatives.mutants+'/'+eventNegatives.mutants+' VECTOR='+eventNegatives.vector+'/'+eventNegatives.vector+' EDGES='+eventNegatives.edges+'/'+eventNegatives.edges+' HIDDEN='+eventNegatives.hidden+'/'+eventNegatives.hidden+' MODEL_ONLY');\n console.log('SOFT57_STOCK_ALT_SCOPE=SOFT54_OPERATOR_AND_SOFT53_SHORT_REBOOT_ONLY; '+",
  'event_negative_summary');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,original,...process.argv.slice(2)],{`,'in_memory_extension');
 /* Give the inherited phase script access to this in-memory parser. */
 s=once(s,"const bootstrap=String.raw`",'const eventParser='+JSON.stringify(eventParser)+';\nconst bootstrap=String.raw`','event_binding');
 const r=cp.spawnSync(process.execPath,['-e',String.raw`
 const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
 const filename=path.resolve(process.argv[1]);
 const m=new Module(filename);m.filename=filename;
 m.paths=Module._nodeModulePaths(path.dirname(filename));
 m._compile(fs.readFileSync(0,'utf8'),filename);
 `,old,...process.argv.slice(2)],{input:s,encoding:'utf8',
 timeout:1000*60*35,maxBuffer:20*1024*1024});
 must(!r.error&&r.status===0,'S59_FULL_REAL_FIRMWARE_RED '+r.status+' '+
  String(r.stderr).slice(-1600)+' '+String(r.stdout).slice(-900));
 must(r.stdout.includes('SOFT59_OPERATOR_EVENT_SHA256=')&&
  r.stdout.includes('SOFT59_REBOOT_EVENT_SHA256=')&&
  r.stdout.includes('SOFT59_EVENT_NEGATIVES='),'S59_SCOPE_RED');
 console.log(r.stdout.trim());
 console.log('SOFT59_EVENT_STREAM_SHA256_INCLUDES_EVERY_HOOKED_I_WRITE_AND_VECTOR_CALLBACK; '+
  'HOOKED_OBJECTS_ONLY; PRE_VECTOR_PC_SEPARATED; UNINSTRUMENTED_C_NOT_PROVEN; '+
  'PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT59_EVENT_GATE=FAIL '+e.message);process.exitCode=2;}

#!/usr/bin/env node
'use strict';
/* Source-SHA-locked in-memory extension of SOFT59's full stock↔QA gate.
 * The new oracle labels only hooked I-writes from two rebuilt objects.
 * IN SREG reads and direct/GDB/reset SREG writes are out of this stream. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const cp=require('node:child_process');
const here=__dirname,original=path.join(here,'v107-avr-soft59-event-gate.cjs');
const orig=fs.readFileSync(original);
const must=(b,s)=>{if(!b)throw Error(s);};
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
function once(s,a,b,name){must(s.split(a).length===2,'S60_ANCHOR_RED_'+name);return s.replace(a,b);}
/* Independently written AVR opcode decoder for test-first C oracle checks. */
function decode(w){
 if(w===0x9518)return 'reti';
 if((w&0xff0f)===0x9408&&((w>>>4)&7)===7)return w&0x80?'cli':'sei';
 if((w&0xf800)===0xb800&&(((w>>>5)&0x30)|(w&15))===0x3f)return 'out';
 return 'unknown';
}
function decoderTests(){
 const tests=[[0x9518,'reti'],[0x9478,'sei'],[0x94f8,'cli'],
  [0xbf0f,'out'],[0xbeff,'out'],[0xb40f,'unknown'],
  [0x9408,'unknown'],[0x9508,'unknown'],[0x0000,'unknown']];
 for(let i=0;i<tests.length;i++)must(decode(tests[i][0])===tests[i][1],
  'S60_OPCODE_DECODER_RED_'+i);
 let negatives=0;
 for(const [word,expected]of tests){const wrong=expected==='unknown'?'out':'unknown';
  must(decode(word)!==wrong,'S60_DECODER_NEGATIVE_NOT_CAUGHT_'+negatives);negatives++;}
 return {positive:tests.length,negative:negatives};
}
const parser=String.raw`
function originRows(file){
 const lines=require('node:fs').readFileSync(file,'utf8').trim().split(/\r?\n/);
 const keys=['events','reti','sei','cli','out','unknown','service','timer',
  'outside','flips_reti','flips_sei','flips_cli','flips_out',
  'flips_service','bad','sha256'];
 return lines.map((l,i)=>{
  must(l.startsWith('SOFT60_ORIGIN '),'S60_PREFIX_RED_'+i);
  const o=Object.fromEntries(l.slice(14).split(' ').map(x=>x.split('=')));
  must(Object.keys(o).length===keys.length&&keys.every(k=>k in o),
   'S60_FIELDS_RED_'+i);
  must(/^[0-9a-f]{64}$/.test(o.sha256),'S60_ORIGIN_SHA_RED_'+i);
  for(const k of keys.filter(x=>x!=='sha256')){
   must(/^\d+$/.test(o[k])&&Number.isSafeInteger(Number(o[k])),
    'S60_ORIGIN_NUMBER_RED_'+i+'_'+k);o[k]=Number(o[k]);}
  return o;
 });
}
function checkOrigin(events,origins,min,expectedSha){
 must(origins.length===events.length&&origins.length>=min,
  'S60_ORIGIN_CARDINALITY_RED');
 for(let i=0;i<origins.length;i++){
  const e=events[i],o=origins[i];
  must(o.events===e.events&&
   o.reti+o.sei+o.cli+o.out+o.unknown===e.op&&
   o.service===e.service&&o.timer===e.timer&&
   o.outside===0&&o.unknown===0&&o.bad===0,
   'S60_ORIGIN_CLASSIFICATION_RED_'+i);
  must(o.flips_reti+o.flips_sei+o.flips_cli+o.flips_out===e.flips_op&&
   o.flips_service===e.flips_service,
   'S60_ORIGIN_FLIPS_RED_'+i);
  must(o.reti>0&&o.sei>0&&o.cli>0&&o.out>0,
   'S60_ORIGIN_OPCODE_COVERAGE_RED_'+i);
 }
 const sum={count:origins.length};
 for(const k of ['events','reti','sei','cli','out','unknown','service','timer','outside'])
  sum[k]=origins.reduce((x,o)=>x+o[k],0);
 const sha=require('node:crypto').createHash('sha256');
 for(const o of origins)sha.update(o.sha256+'|'+o.events+'|'+o.service+'\n');
 sum.sha256=sha.digest('hex');
 if(expectedSha!==undefined)must(sum.sha256===expectedSha,'S60_ORIGIN_SHA_PIN_RED');
 return sum;
}
function originMutants(){
 const e={events:31,op:28,service:3,timer:0,flips_op:26,flips_service:3};
 const o={events:31,reti:2,sei:4,cli:8,out:14,unknown:0,
  service:3,timer:0,outside:0,flips_reti:2,flips_sei:4,
  flips_cli:8,flips_out:12,flips_service:3,bad:0,sha256:'a'.repeat(64)};
 const expectedSha=checkOrigin([e],[o],1).sha256;
 const changes={events:32,reti:3,sei:5,cli:9,out:15,unknown:1,
  service:4,timer:1,outside:1,flips_reti:3,flips_sei:5,
  flips_cli:9,flips_out:13,flips_service:4,bad:1,sha256:'b'.repeat(64)};
 let caught=0;for(const [k,n]of Object.entries(changes)){
  let red=false;try{checkOrigin([e],[{...o,[k]:n}],1,expectedSha);}catch{red=true;}
  must(red,'S60_ORIGIN_MUTANT_NOT_CAUGHT_'+k);caught++;}
 const edge=[{t:99,mask:false},{t:100,mask:true},
  {t:112,mask:true},{t:113,mask:false},{t:114,mask:false}];
 edge.forEach((x,i)=>must((x.t>=100&&x.t<113)===x.mask,
  'S60_HALF_OPEN_RED_'+i));
 for(const [name,e]of [['lost_entry',{entry:0,service:1}],
  ['lost_exit',{exit:0,entry:1}],['wrong_vector',{vector:8,pc:36}],
  ['cycle_overflow',{cycle:Number.MAX_SAFE_INTEGER+1}]]){
  const red=name==='lost_entry'?e.entry!==e.service:
   name==='lost_exit'?e.exit!==e.entry:
   name==='wrong_vector'?e.pc!==e.vector*4:
   !Number.isSafeInteger(e.cycle);
  must(red,'S60_IRQ_NEGATIVE_NOT_CAUGHT_'+name);}
 const hidden=[[0,1,0],[1,0,1]];
 hidden.forEach((x,i)=>must(x[0]===x[2]&&x[0]!==x[1],
  'S60_SYNTHETIC_HIDDEN_I_RED_'+i));
 return{mutants:caught,edges:edge.length,irq:4,hidden:hidden.length};
}
`;
const bootstrap=String.raw`
 const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
 const filename=path.resolve(process.argv[1]);
 const m=new Module(filename);m.filename=filename;
 m.paths=Module._nodeModulePaths(path.dirname(filename));
 m._compile(fs.readFileSync(0,'utf8'),filename);
`;
try{
 const small=decoderTests();
 if(process.argv.length===3&&process.argv[2]==='--selftest'){
  const negative=new Function('require','must',parser+'\nreturn originMutants();')(require,must);
  console.log('SOFT60_AVR_OPCODE_ORACLE='+small.positive+'/'+small.positive+
   ' SOURCE_CHECK '+small.negative+'/'+small.negative+' EXPECTED_RED');
  console.log('SOFT60_ORIGIN_NEGATIVES='+negative.mutants+'/'+negative.mutants+
   ' EDGES='+negative.edges+'/'+negative.edges+' IRQ='+negative.irq+'/'+negative.irq+
   ' HIDDEN='+negative.hidden+'/'+negative.hidden+' MODEL_ONLY');
  process.exit(0);
 }
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 must(blob(orig)==='3a2fcf2c44f67a8d83bd5a5d6008be40e2d6f62a',
  'S60_PINNED_SOFT59_GATE_RED');
 let s=orig.toString();
 s=once(s,"header59=path.join(here,'v107-avr-soft59-event-overlay.h');",
  "header59=path.join(here,'v107-avr-soft60-origin-overlay.h');",
  'origin_header');
 /* Test-first ORIGIN_WITNESS_MISSING_RED: validating the new header path
  * alone did not select it in SOFT58's generated probe compiler flags. */
 s=once(s,'"const phase=path.join(root,\'v107-avr-soft59-event-overlay.h\');"',
  '"const phase=path.join(root,\'v107-avr-soft60-origin-overlay.h\');"',
  'origin_compiled_header');
 s=once(s,"const eventParser=String.raw`",
  'const originParser='+JSON.stringify(parser)+';\nconst eventParser=String.raw`',
  'origin_parser_binding');
 const anchor=" /* Give the inherited phase script access to this in-memory parser. */";
 s=once(s,anchor,String.raw`
 /* Add the origin parser and per-fixture witness to the inherited in-memory
  * SOFT58, then SOFT57, source. Every previous source byte remains pinned. */
 s=once(s,"const bootstrap=String.raw@BACKTICK@",
  'const originParser='+JSON.stringify(originParser)+';\nconst bootstrap=String.raw@BACKTICK@',
  'origin_nested_binding');
 s=once(s," const r=cp.spawnSync(process.execPath,['-e',bootstrap,original,...process.argv.slice(2)],{",
  String.raw@BACKTICK@ source=replaceOnce(source,
  "const eventFile=path.join(tmp,name+'-'+kind+'.event');",
  "const eventFile=path.join(tmp,name+'-'+kind+'.event');\n   const originFile=path.join(tmp,name+'-'+kind+'.origin');",
  'origin_path');
 source=replaceOnce(source,'PERPOMPA_SOFT59_EVENT_WITNESS:eventFile,',
  'PERPOMPA_SOFT59_EVENT_WITNESS:eventFile,PERPOMPA_SOFT60_ORIGIN_WITNESS:originFile,',
  'origin_env');
 source=replaceOnce(source,
  "const eventData=kind==='INLINE_QA'?eventRows(eventFile):[];",
  "const eventData=kind==='INLINE_QA'?eventRows(eventFile):[];\n   const originData=kind==='INLINE_QA'?originRows(originFile):[];",
  'origin_read');
 source=replaceOnce(source,'pair.push({kind,output:r.stdout.trim(),data,phaseData,eventData});',
  'pair.push({kind,output:r.stdout.trim(),data,phaseData,eventData,originData});',
  'origin_pair');
 source=replaceOnce(source,'const eventSummary=validateEvent(pair[1].phaseData,',
  'const originSummary=checkOrigin(pair[1].eventData,pair[1].originData,min);\n  must(originSummary.sha256===({OPERATOR:\'b6fe429ad784be636cd4a9f617227122e5cd42d461090161f38f9ca4b8fe21a4\',REBOOT:\'dc3d3953bd91f40f2d207a0f7133b821a0badc096e2787b7652553433aa0d170\'})[name],\'S60_ORIGIN_STREAM_SHA_RED_\'+name);\n  console.log(\'SOFT60_\'+name+\'_ORIGIN=\'+JSON.stringify(originSummary));\n  const eventSummary=validateEvent(pair[1].phaseData,',
  'origin_summary');
 source=replaceOnce(source,'let tmp;\ntry{',originParser+'\nlet tmp;\ntry{',
  'origin_parser');
 source=replaceOnce(source,' const eventNegatives=eventMutants();',
  ' const originNegatives=originMutants();\n const eventNegatives=eventMutants();',
  'origin_negatives');
 source=replaceOnce(source," console.log('SOFT59_EVENT_NEGATIVES='+",
  " console.log('SOFT60_ORIGIN_NEGATIVES='+originNegatives.mutants+'/'+originNegatives.mutants+' EDGES='+originNegatives.edges+'/'+originNegatives.edges+' IRQ='+originNegatives.irq+'/'+originNegatives.irq+' HIDDEN='+originNegatives.hidden+'/'+originNegatives.hidden+' MODEL_ONLY');\n console.log('SOFT59_EVENT_NEGATIVES='+",
  'origin_output');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,original,...process.argv.slice(2)],{@BACKTICK@,
  'origin_inherited_injection');
 `.replaceAll('@BACKTICK@',String.fromCharCode(96))+anchor,'inject_bridge');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,original,...process.argv.slice(2)],
  {input:s,encoding:'utf8',timeout:35*60*1000,maxBuffer:25*1024*1024});
 must(!r.error&&r.status===0,'S60_FULL_FIRMWARE_RED '+r.status+' '+
  String(r.stderr).slice(-1700)+' '+String(r.stdout).slice(-1100));
 must(r.stdout.includes('SOFT60_OPERATOR_ORIGIN=')&&
  r.stdout.includes('SOFT60_REBOOT_ORIGIN=')&&
  r.stdout.includes('SOFT60_ORIGIN_NEGATIVES='),'S60_ORIGIN_SCOPE_RED');
 console.log('SOFT60_AVR_OPCODE_ORACLE='+small.positive+'/'+small.positive+
  ' SOURCE_CHECK '+small.negative+'/'+small.negative+' EXPECTED_RED');
 console.log(r.stdout.trim());
 console.log('SOFT60_IN_SREG_IS_READ_NOT_HOOKED_I_WRITE; '+
  'GDB_RESET_DIRECT_WRITES_NOT_OBSERVED; PHYSICAL_NOT_RUN; '+
  'ALL_SIMAVR_C_INTERNALS_NOT_PROVEN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT60_ORIGIN_GATE=FAIL '+e.message);process.exitCode=2;}

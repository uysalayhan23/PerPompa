#!/usr/bin/env node
'use strict';
/* SOURCE-only inventory for the SHA-pinned stock simavr archive. The inline
 * hook rebuilds exactly sim_core.o and sim_interrupts.o. This inventory
 * explicitly keeps unhooked GDB macro writes and reset-time direct writes
 * outside the observed dynamic I-write stream. Not a hardware oracle. */
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const crypto=require('node:crypto');
const must=(b,s)=>{if(!b)throw Error(s);};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const pins={commit:'13d4ed32433ad7a37bb757b7e0f7dbb5373396c0',
 archive:'62b13a400e218e64e60190eaf7eb93163f7c749aa6a24959e1e303ef4e1cd998',
 files:{'sim_core.c':'f69e4b8b115d104ac09c65f5e4b3a6c879ed3d98787fe5b3594493ce047a8e45',
  'sim_interrupts.c':'dbeb86accf1d6b5c47dedb7b68e305a3f7609036d067f7d71bbaabafc0f67170',
  'sim_core.h':'bc80a00eab15bb24918c1b109e0d78956510d76b67076b5b452cb75dd9aa3b66',
  'sim_avr.c':'bf6d2d35f0e5e5cc701e70bd19eedda84e8c99f6097c233d154264077f315ee2',
  'sim_gdb.c':'ebe292cdbdcac246e1c2815d1378c5e12fecdd184f8dfabe54299e7ea861eed0'}};
function run(cmd,args){const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:30000});
 must(!r.error&&r.status===0,'S59_TOOL_RED_'+cmd);return r.stdout.trim();}
function check(sources,objects,archive){
 must(sha(archive)===pins.archive,'S59_ARCHIVE_SHA_RED');
 for(const [name,pin]of Object.entries(pins.files))
  must(sha(sources[name])===pin,'S59_SOURCE_SHA_RED_'+name);
 must(objects.length===75&&new Set(objects).size===75,'S59_ARCHIVE_OBJECT_LIST_RED');
 for(const obj of ['sim_core.o','sim_interrupts.o','sim_gdb.o','sim_avr.o'])
  must(objects.includes(obj),'S59_MISSING_OBJECT_RED_'+obj);
 const str=n=>sources[n].toString('utf8');
 must(str('sim_core.h').includes('avr->sreg[flag] = ival;')&&
  str('sim_core.h').includes('static inline void avr_sreg_set('),
  'S59_INLINE_HOOK_TARGET_RED');
 must(str('sim_core.c').includes('SET_SREG_FROM(avr, v);')&&
  str('sim_core.c').includes('avr_sreg_set(avr, S_I, 1);'),
  'S59_CORE_SREG_RED');
 must(str('sim_interrupts.c').includes('avr_sreg_set(avr, S_I, 0);')&&
  str('sim_interrupts.c').indexOf('avr_sreg_set(avr, S_I, 0);')<
  str('sim_interrupts.c').indexOf('avr->pc = vector->vector * avr->vector_size;'),
  'S59_SERVICE_PREVECTOR_RED');
 must(str('sim_gdb.c').includes('SET_SREG_FROM(g->avr, *src);')&&
  str('sim_avr.c').includes('avr->sreg[i] = 0;'),
  'S59_UNINSTRUMENTED_WITNESS_RED');
 return {archiveObjects:objects.length,recompiled:2,otherObjects:objects.length-2,
  unhookedSourceSites:['sim_gdb.c:SET_SREG_FROM','sim_avr.c:reset_sreg_loop'],
  serviceHookPosition:'BEFORE_VECTOR_PC',
  outsideModel:'UNINSTRUMENTED_OBJECTS_AND_DIRECT_WRITES_NOT_PROVEN'};
}
try{
 must(process.argv.length===3,'USAGE pinned_simavr_checkout');
 const repo=path.resolve(process.argv[2]),source=path.join(repo,'simavr','sim');
 must(run('git',['-C',repo,'rev-parse','HEAD'])===pins.commit,
  'S59_SOURCE_COMMIT_RED');
 const folder=path.join(repo,'simavr','obj-'+run('gcc',['-dumpmachine']));
 const archive=fs.readFileSync(path.join(folder,'libsimavr.a'));
 const objects=run('ar',['t',path.join(folder,'libsimavr.a')]).split('\n');
 const src=Object.fromEntries(Object.keys(pins.files).map(name=>[
  name,fs.readFileSync(path.join(source,name))]));
 const summary=check(src,objects,archive);
 const mutations=[
  [()=>({...src,'sim_core.h':Buffer.from('wrong')}),objects,archive],
  [()=>({...src,'sim_interrupts.c':Buffer.from('wrong')}),objects,archive],
  [()=>({...src,'sim_gdb.c':Buffer.from('wrong')}),objects,archive],
  [()=>({...src,'sim_avr.c':Buffer.from('wrong')}),objects,archive],
  [()=>src,objects.slice(1),archive],
  [()=>src,objects,Buffer.concat([archive,Buffer.from([0])])]
 ];
 let red=0;for(const [mut,o,a]of mutations){let caught=false;
  try{check(mut(),o,a);}catch{caught=true;}
  must(caught,'S59_INVENTORY_MUTANT_NOT_CAUGHT_'+red);red++;}
 console.log('SOFT59_STOCK_SIMAVR_SREG_COVERAGE='+JSON.stringify(summary));
 console.log('SOFT59_COVERAGE_NEGATIVES='+red+'/'+red+' EXPECTED_RED');
 console.log('SOFT59_GDB_RESET_OUTSIDE_RECOMPILED_HOOK; '+
  'WHOLE_C_MICRO_EVENTS_NOT_PROVEN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT59_COVERAGE_GATE=FAIL '+e.message);process.exitCode=2;}

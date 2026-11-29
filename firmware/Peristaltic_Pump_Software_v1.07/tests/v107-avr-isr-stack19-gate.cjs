#!/usr/bin/env node
'use strict';
// SOFT-19: pinned real-ELF static ISR edges and bounded, instruction-level
// stack-watermark scenarios. No firmware changes, hardware, or Actions.
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const active=path.resolve(__dirname,'..');
const frozen=path.resolve(active,'..','Peristaltic_Pump_Software_v1.06');
const source='372c01899bf567156167d87fb492be80c7c9bbaf';
const frozenSource='957f963c1d4f59a04f18a896e9f6c92890061a49';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const headers={
 'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
 'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
 'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
 'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
 'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
 'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8'
};
const profiles=[
 {tag:'16MHz',hz:16000000,len:27260,
  flash:'69808c2562bb3e932bf8e7653918e05aa5aa7bbae7bffc728bd0a377442baac9'},
 {tag:'8MHz',hz:8000000,len:27256,
  flash:'d1ca2eeef9a08f3359bbeca10b3fb00414373d43c691b4cccadc9089670be29f'}
];
function check(b,s){if(!b)throw Error(s);}
function blob(p){const b=fs.readFileSync(p);
 return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(cmd,args,env={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:240000,
  maxBuffer:12*1024*1024,env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAIL ${cmd} status=${r.status} `+
  `${r.error||''} ${String(r.stderr||'').slice(-1100)} `+
  `${String(r.stdout||'').slice(-450)}`);
 return r.stdout;
}
function symbol(nm,name) {
 const line=nm.split(/\r?\n/).find(s=>s.trim().endsWith(` ${name}`));
 check(line,`SYMBOL_MISSING ${name}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function parse(text) {
 const l=text.split(/\r?\n/).find(x=>x.startsWith('SOFT10_RESULT '));
 const s=text.split(/\r?\n/).find(x=>x.startsWith('SOFT19_STACK '));
 check(l&&s,'MISSING_BOUND_STACK_OR_STOP_RESULT');
 const kv=v=>Object.fromEntries(v.slice(v.indexOf(' ')+1).split(' ').map(x=>x.split('=')));
 return {stop:kv(l),stack:kv(s),
  num:(section,key)=>{const value=section==='stack'?kv(s)[key]:kv(l)[key];
   check(/^\d+$/.test(value||''),`MISSING_NUMERIC_METRIC ${section}.${key}`);
   return Number(value);}};
}
function fields(output,prefix) {
 const line=output.split(/\r?\n/).find(x=>x.startsWith(prefix+' '));
 check(line,`OUTPUT_SECTION_MISSING ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).split(' ').map(s=>s.split('=')));
}
function functions(disassembly) {
 const nodes=new Map();let current=null;
 for(const l of disassembly.split(/\r?\n/)){
  const head=l.match(/^[0-9a-fA-F]+ <(.+)>:$/);
  if(head){current=head[1];nodes.set(current,{direct:new Set(),indirect:0,lines:[]});continue;}
  if(!current)continue;
  const op=l.match(/^\s*[0-9a-fA-F]+:\s+(?:[0-9a-fA-F]{2}\s+)+([a-z]+)\s*(.*)$/);
  if(!op)continue;
  nodes.get(current).lines.push(op[1]+' '+op[2]);
  if(/^(?:icall|eicall|ijmp|eijmp)$/.test(op[1]))nodes.get(current).indirect++;
  if(/^(?:call|rcall|jmp|rjmp)$/.test(op[1])) {
   const target=op[2].match(/<(.+)>/);
   if(target){const name=target[1].replace(/[+-]0x[0-9a-fA-F]+$/,'');
    if(name!==current)nodes.get(current).direct.add(name);}
  }
 }
 return nodes;
}
function reach(nodes,root){
 const seen=new Set(),pending=[root];
 while(pending.length){const name=pending.pop();
  if(seen.has(name)||!nodes.has(name))continue;
  seen.add(name);
  for(const next of nodes.get(name).direct)pending.push(next);
 }
 return seen;
}
function inspectIsr(nm,assembly,tag) {
 const nodes=functions(assembly);
 const vectors=[13,16,18,19,24].map(x=>`__vector_${x}`);
 vectors.forEach(v=>check(nodes.has(v)&&new RegExp(`\\bT ${v}$`,'m').test(nm),
  `STRONG_ISR_MISSING ${tag} ${v}`));
 const timer=nodes.get('__vector_13'),twi=nodes.get('__vector_24');
 check(timer.indirect===1&&twi.indirect===2,
  `ISR_INDIRECT_EDGE_MISMATCH ${tag} TIMER=${timer.indirect} TWI=${twi.indirect}`);
 check(timer.lines.some(l=>/lds\s+r30, 0x0100/.test(l))&&
       timer.lines.some(l=>/lds\s+r31, 0x0101/.test(l)),
  `TIMER1_SRAM_CALLBACK_SLOT_MISMATCH ${tag}`);
 check(twi.lines.some(l=>/lds\s+r30, 0x035b/i.test(l))&&
       twi.lines.some(l=>/lds\s+r31, 0x035c/i.test(l))&&
       twi.lines.some(l=>/lds\s+r30, 0x035f/i.test(l))&&
       twi.lines.some(l=>/lds\s+r31, 0x0360/i.test(l)),
  `TWI_SRAM_CALLBACK_SLOTS_MISMATCH ${tag}`);
 ['timerIsr()','TwoWire::onReceiveService(unsigned char*, int)',
  'TwoWire::onRequestService()','twi_stop','twi_handleTimeout'].forEach(n=>
   check(nodes.has(n),`CALLBACK_OR_TIMEOUT_SYMBOL_MISSING ${tag} ${n}`));
 /* TimerOne::attachInterrupt writes a 16-bit FLASH word address into the
  * callback slot. Assert the observed setup write resolves to timerIsr's
  * actual byte address, rather than merely finding an unbound symbol. */
 const main=nodes.get('main');check(main,'MAIN_SETUP_SYMBOL_MISSING');
 const setup=main.lines.join('\n');
 const pointerWrites=[...setup.matchAll(/ldi\s+r24,\s*0x([0-9a-f]+)[^\n]*\nldi\s+r25,\s*0x([0-9a-f]+)[^\n]*\nsts\s+0x0101,\s*r25[^\n]*\nsts\s+0x0100,\s*r24/gi)];
 const timerByteAddress=parseInt(symbol(nm,'timerIsr()'),16);
 check(pointerWrites.some(m=>((parseInt(m[2],16)<<8)|parseInt(m[1],16))*2===timerByteAddress),
  `TIMER1_SETUP_POINTER_TARGET_MISMATCH ${tag}`);
 const twiReach=reach(nodes,'__vector_24');
 check(twiReach.has('twi_stop')&&twiReach.has('twi_handleTimeout'),
  `TWI_TIMEOUT_TAIL_EDGE_MISSING ${tag}`);
 const timerReach=reach(nodes,'timerIsr()');
 check(timerReach.size>1,`TIMER_CALLBACK_DIRECT_GRAPH_EMPTY ${tag}`);
 /* SRAM-initialized callbacks are observed possible targets, not closed-world
  * proof: firmware writes can alias callback storage, and LTO inlines work. */
 const reachable=new Set();
 for(const vec of vectors)for(const name of reach(nodes,vec))reachable.add(name);
 for(const name of ['timerIsr()','TwoWire::onReceiveService(unsigned char*, int)',
  'TwoWire::onRequestService()'])for(const x of reach(nodes,name))reachable.add(x);
 const outSp=(assembly.match(/\bout\s+0x3e,\s*r\d+/g)||[]).length;
 const outSl=(assembly.match(/\bout\s+0x3d,\s*r\d+/g)||[]).length;
 const unknownSp=/\bsts\s+0x005[de],/i.test(assembly);
 check(outSp>0&&outSp===outSl&&!unknownSp,
  `STACK_POINTER_STATIC_WRITER_UNCLASSIFIED ${tag} SPH=${outSp} SPL=${outSl}`);
 return {reachable:reachable.size,roots:vectors.length,timerIndirect:timer.indirect,
  twiIndirect:twi.indirect,outPairs:outSp};
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node v107-avr-isr-stack19-gate.cjs current16.elf current8.elf');
 check(blob(path.join(active,'Peristaltic_Pump_Software_v1.07.ino'))===source,
  'SOURCE_BLOB_CHANGED');
 check(blob(path.join(frozen,'Peristaltic_Pump_Software_v1.06.ino'))===frozenSource,
  'FROZEN_V106_CHANGED');
 for(const [file,s] of Object.entries(headers))
  check(blob(path.join(active,file))===s&&blob(path.join(frozen,file))===s,
   `FROZEN_HEADER_CHANGED ${file}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,
  'SIMAVR_COMMIT_CHANGED');
 const arch=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr',`obj-${arch}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const objdump=process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft19-'));
 const probe=path.join(temp,'probe'),fixture=path.join(temp,'fixture');
 const saveProbe=path.join(temp,'save_probe'),saveFixture=path.join(temp,'save_fixture');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),path.join(__dirname,'v107-avr-stop-probe.c'),
  lib,'-lm','-o',probe]);
 const unit=run(probe,['--soft19-self-test']);
 check(unit.includes('SOFT19_SP_SELFTEST=PASS')&&
  (unit.match(/NEGATIVE=CAUGHT/g)||[]).length===5,'SP_NEGATIVES_NOT_CAUGHT');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror',
  '-I',active,path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fixture]);
 const eeprom=profiles.map(p=>path.join(temp,`${p.tag}.eep`));
 run(fixture,eeprom);
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror',
  '-I',path.join(sim,'simavr','sim'),path.join(__dirname,'v107-avr-stack-probe.c'),
  lib,'-lm','-o',saveProbe]);
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror',
  '-I',active,path.join(__dirname,'v107-avr-eeprom-fixture.cpp'),'-o',saveFixture]);
 const saveFiles=['initial','expected','invalid'].map(x=>path.join(temp,`save-${x}.eep`));
 run(saveFixture,saveFiles);
 let profilesPassed=0,measures=0,saveMeasures=0,maxUsed=0,minMargin=2048;
 for(let i=0;i<profiles.length;i++){
  const p=profiles[i],elf=path.resolve(process.argv[i+2]);
  const image=path.join(temp,`${p.tag}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const bytes=fs.readFileSync(image);
  check(bytes.length===p.len&&sha(bytes)===p.flash,
   `ELF_PROFILE_OR_FLASH_SHA_MISMATCH ${p.tag}`);
  const nm=run(nmTool,['--defined-only','-C',elf]);
  const rawNm=run(nmTool,['--defined-only',elf]);
  const asm=run(objdump,['-d','-C',elf]);
  const graph=inspectIsr(nm,asm,p.tag);
  const wrong=Buffer.from(bytes);wrong[512]^=0x01;
  check(sha(wrong)!==p.flash,'FLASH_NEGATIVE_NOT_CAUGHT');
  let graphNegative=0;
  for(const corrupt of [asm.replace(/\bicall\b/g,'nop'),
      asm.replace(/\bout\s+0x3e,\s*r\d+/,'sts 0x005e, r29'),
      asm.replace(/sts\s+0x0100,\s+r24/,'sts 0x0102, r24')]){
   try{inspectIsr(nm,corrupt,p.tag);}catch{graphNegative++;}
  }
  check(graphNegative===3,`STATIC_GRAPH_NEGATIVES_NOT_CAUGHT ${p.tag}`);
  const args=['lcd_init_ok','menu_number_1','in_action','remote_started',
   'usb_start','rng_running'].map(n=>symbol(rawNm,n));
  const env={PERPOMPA_SOFT19_BRKVAL_ADDR:symbol(rawNm,'__brkval'),
   PERPOMPA_SOFT19_BSS_END:symbol(rawNm,'__bss_end'),
   PERPOMPA_SOFT16_SERIAL_ADDR:symbol(rawNm,'Serial'),
   PERPOMPA_SOFT18_RX_VECTOR_ADDR:symbol(rawNm,'__vector_18'),
   PERPOMPA_SOFT18_TIMER1_VECTOR_ADDR:symbol(rawNm,'__vector_13'),
   PERPOMPA_SOFT18_TWI_VECTOR_ADDR:symbol(rawNm,'__vector_24')};
  const fault={...env,PERPOMPA_SOFT18_VAL_CHANGE_ADDR:symbol(rawNm,'val_change'),
   PERPOMPA_SOFT18_LCD_CACHE_ADDR:symbol(rawNm,'lcd_cache_valid'),
   PERPOMPA_SOFT18_TWI_STOP_ADDR:symbol(rawNm,'twi_stop'),
   PERPOMPA_SOFT18_TWI_TIMEOUT_ADDR:symbol(rawNm,'twi_handleTimeout')};
  const scenarios=[
   ['local',2,env],['remote',2,env],
   ...Array.from({length:5},(_,phase)=>['usb_wire_stop_slow',phase,env]),
   ...Array.from({length:5},(_,phase)=>['usb_wire_stop_slow',phase,fault]),
   ...Array.from({length:5},(_,phase)=>['usb_wire_white_fast',phase,
    {...fault,PERPOMPA_SOFT18_FAULT_AT_MS:'1290'}])
  ];
  let localTests=0,profileMaxUsed=0,profileMinMargin=2048;
  for(const [mode,phase,variables] of scenarios){
   const result=parse(run(probe,[image,String(p.hz),eeprom[i],...args,
    mode,String(phase)],variables));
   const n=(k)=>result.num('stop',k),s=(k)=>result.num('stack',k);
   const faulted=variables.PERPOMPA_SOFT18_VAL_CHANGE_ADDR!==undefined;
   check(n('lcd')===1&&n('eeprom_changed')===0&&
    n('step_port')===0&&n('rng_port')===0&&
    s('watermark_bytes')===0x8ff-parseInt(result.stack.min_sp,16)&&
    s('min_heap_gap')>0&&s('min_heap_gap')<677&&
    s('sph_spl_pairs')>0&&s('samples')>100000&&
    s('collision')===0&&
    (faulted?n('fault_timeout_hit')===1:n('fault_refresh')===0),
    `SCENARIO_STACK_OR_STOP_FAIL ${p.tag} ${mode} phase=${phase} `+
    `min_sp=${result.stack.min_sp} gap=${result.stack.min_heap_gap} `+
    `stop=${n('usb_stops')} fault=${n('fault_timeout_hit')}`);
   if(mode.startsWith('usb_wire_')){
    check(n('usb_starts')===2&&n('usb_stops')===2&&
     n('irq_sent')===n('irq_stored')&&n('irq_stored')===n('irq_read')&&
     ['isr_rx','isr_timer1','isr_twi'].every(k=>
       /^\d+\/\d+$/.test(result.stop[k])&&Number(result.stop[k].split('/')[0])>0),
     `ISR_OR_UART_COVERAGE_FAIL ${p.tag} ${mode} phase=${phase}`);
   }
   maxUsed=Math.max(maxUsed,s('watermark_bytes'));
   minMargin=Math.min(minMargin,s('min_heap_gap'));
   profileMaxUsed=Math.max(profileMaxUsed,s('watermark_bytes'));
   profileMinMargin=Math.min(profileMinMargin,s('min_heap_gap'));
   measures++;localTests++;
  }
  /* A distinct, natural GPIO encoder->Cal->Save path has larger nested
   * frames than USB STOP. Reuse the historical probe implementation but
   * execute it afresh against *current* SHA-checked ELF and new fixture.
   * EEPROM simulation proves no EEPE timing/power-cut property. */
  const stackCommon=[image,String(p.hz),'90000000',
   ...[13,16,18,19,24].map(x=>symbol(rawNm,`__vector_${x}`)),
   symbol(rawNm,'__brkval'),symbol(rawNm,'_end')];
  const saveArgs=[symbol(rawNm,'lcd_init_ok'),symbol(rawNm,'menu_number_1'),
   symbol(rawNm,'in_menu'),symbol(rawNm,'in_action'),symbol(rawNm,'migrationBoot')];
  for(const [label,mode,fixturePath,oracle,expectedChange,boot] of [
   ['SAVE','--soft08-menu',saveFiles[0],saveFiles[1],30,0],
   ['NO_SAVE','--soft08-no-save',saveFiles[0],saveFiles[0],0,0],
   ['BAD_WITNESS','--soft08-menu',saveFiles[2],saveFiles[2],0,2]]){
   const outputPath=path.join(temp,`${p.tag}-${label}.eep`);
   const log=run(saveProbe,[...stackCommon,mode,saveArgs[0],fixturePath,
    ...saveArgs.slice(1),outputPath]);
   const stack=fields(log,'SOFT06_RESULT'),ee=fields(log,'SOFT08_RESULT');
   const observed=fs.readFileSync(outputPath),want=fs.readFileSync(oracle);
   check(observed.length===1024&&observed.equals(want)&&
    Number(ee.eeprom_changed)===expectedChange&&Number(ee.boot)===boot&&
    Number(ee.events_completed)===Number(ee.events_total)&&
    Number(stack.heap_collision)===0&&Number(stack.invalid_sp)===0&&
    Number(stack.pending_pair)===0&&Number(stack.completed_pairs)>0&&
    Number(stack.min_sim_heap_gap)>0&&Number(stack.twi)>0&&
    Number(stack.timer1)>0&&Number(stack.uart_rx)>0,
    `NATURAL_SAVE_STACK_OR_EEPROM_ORACLE_FAIL ${p.tag} ${label}`);
   const used=0x8ff-Number(stack.min_completed_sp);
   maxUsed=Math.max(maxUsed,used);
   minMargin=Math.min(minMargin,Number(stack.min_sim_heap_gap));
   profileMaxUsed=Math.max(profileMaxUsed,used);
   profileMinMargin=Math.min(profileMinMargin,Number(stack.min_sim_heap_gap));
   saveMeasures++;
  }
  profilesPassed++;
  console.log(`SOFT19_${p.tag}_STATIC_ISR_GRAPH=PASS VECTOR_ROOTS=${graph.roots} `+
   `DIRECT_REACHABLE_SYMBOLS_WITH_OBSERVED_CALLBACKS=${graph.reachable} `+
   `TIMER1_ICALL=${graph.timerIndirect} TWI_ICALL=${graph.twiIndirect} `+
   `SPH_SPL_WRITERS=${graph.outPairs} `+
   `MAX_OBSERVED_STACK_BYTES=${profileMaxUsed} MIN_OBSERVED_HEAP_GAP=${profileMinMargin} `+
   `BOUNDED_STACK_SCENARIOS=${localTests}/${scenarios.length} SIM_PASS `+
   'NATURAL_EEPROM_SAVE_NO_SAVE_BAD_WITNESS=3/3_SIM_PASS '+
   `STATIC_NEGATIVES=3/3_CAUGHT FLASH_NEGATIVE=1/1_CAUGHT`);
 }
 console.log(`SOFT19_AVR_ELF_PROFILES=${profilesPassed}/2 PASS `+
  `BOUNDED_STACK_SCENARIOS=${measures}/${profiles.length*17} SIM_PASS `+
  `NATURAL_EEPROM_PATH_SCENARIOS=${saveMeasures}/6 SIM_PASS `+
  `MAX_OBSERVED_STACK_BYTES=${maxUsed} MIN_OBSERVED_HEAP_GAP=${minMargin} `+
  `SP_CLASSIFIER_NEGATIVES=5/5_CAUGHT STATIC_GRAPH_NEGATIVES=6/6_CAUGHT `+
  `FLASH_SHA_NEGATIVES=2/2_CAUGHT`);
 console.log('INDIRECT_POINTER_TARGETS=OBSERVED_NOT_ALL_RUNTIME_PATHS; '+
  'ALL_PATHS_ISR_STACK=REVIEW/NOT_RUN; REAL_PHYSICAL_STACK_PEAK=NOT_RUN; '+
  'EEPROM_POWER_CUT=NOT_RUN; G01_G10=NOT_RUN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT19_ISR_STACK_GATE=FAIL_OR_NOT_RUN',e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

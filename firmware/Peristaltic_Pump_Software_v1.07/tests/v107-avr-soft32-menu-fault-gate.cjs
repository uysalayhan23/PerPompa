#!/usr/bin/env node
'use strict';
/* SOFT-32: source-pinned AVR, genuine D2/D3/D4 menu/Edit/Save, simultaneous
 * injected TWI stuck-STOP and Timer0 rollover. This is a simulation model;
 * real contact bounce, power loss and I2C electrical failure are NOT_RUN. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,bytes:27700,sha:'118287e91549bcf935f500b63cfb30daf78cd14112db08987a84e622b02986b3'},
 {hz:8000000,bytes:27696,sha:'f307f00db307405023c3e1a23f55d36c9829e68ad30022f73e815740839ee83e'}
];
const scenarios=['hold_to_pulse_idle','hold_to_pulse_fresh',
 'pulse_to_hold_idle','pulse_to_hold_contact'];
function check(ok,msg){if(!ok)throw Error(msg);}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC ${path.basename(exe)} ${r.status} `+
  `${(r.stderr||'').slice(-700)} ${(r.stdout||'').slice(-700)}`);
 return r.stdout;
}
function fields(log,prefix){
 const line=log.split(/\r?\n/).find(s=>s.startsWith(prefix+' '));
 check(line,`MISSING_${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).split(' ').map(s=>s.split('=')));
}
function hash(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
let dir;
try{
 check(process.argv.length===4,'USAGE: gate 16MHz.elf 8MHz.elf');
 check(blob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))==='e2a41352093d7b8e15a2db1c83f8cbdd511be16a','ACTIVE_SOURCE_UNPINNED');
 check(blob(fs.readFileSync(path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino')))==='957f963c1d4f59a04f18a896e9f6c92890061a49','FROZEN_V106_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()==='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','SIMAVR_UNPINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_MISSING');
 dir=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft32-'));
 const maker=path.join(dir,'fixtures'),probe=path.join(dir,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_CLASSIFIER');
 const records={};
 for(const [mode,extras] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const dst=path.join(dir,mode);fs.mkdirSync(dst);
  records[mode]=new Map(run(maker,[dst,...extras]).split(/\r?\n/)
   .filter(s=>s.startsWith('SOFT24_FIXTURE '))
   .map(s=>{const v=fields(s,'SOFT24_FIXTURE');return [`${v.hz}:${v.name}`,v];}));
 }
 const nm=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 let positive=0,denied=0,reboots=0,negatives=0,uart=0,waits=0;
 let pendingPeak=0,minGap=Infinity;
 for(let i=0;i<2;i++){
  const clock=clocks[i],elf=path.resolve(process.argv[i+2]);
  const image=path.join(dir,`${clock.hz}.bin`);
  run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const flash=fs.readFileSync(image);
  check(flash.length===clock.bytes&&hash(flash)===clock.sha,`FLASH_UNPINNED_${clock.hz}`);
  const symbols=run(nm,['--defined-only',elf]);
  const a=s=>{
   const line=symbols.split(/\r?\n/).find(x=>x.trim().endsWith(` ${s}`));
   check(line,`SYMBOL_MISSING_${s}`);
   return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&65535).toString(16)}`;
  };
  const vectors=[13,16,18,19,24].map(n=>a(`__vector_${n}`));
  const common=[image,String(clock.hz),'110000000',...vectors,a('__brkval'),a('__heap_start')];
  const prefix=[a('lcd_init_ok'),null,a('menu_number_1'),a('in_menu'),
   a('in_action'),a('migrationBoot')];
  const env={
   PERPOMPA_SOFT31_PENDING_ADDR:a('remote_pulse_irq_pending'),
   PERPOMPA_SOFT31_STARTED_ADDR:a('remote_started'),
   PERPOMPA_SOFT31_RNG_ADDR:a('rng_running'),
   PERPOMPA_SOFT31_MODE_ADDR:a('remote_mode_seen'),
   PERPOMPA_SOFT31_MENU_TABLE_ADDR:a('menu'),
   PERPOMPA_SOFT24_RNG_ADDR:a('rng_running'),
   PERPOMPA_SOFT24_USB_ADDR:a('usb_start'),
   PERPOMPA_SOFT24_REMOTE_ADDR:a('remote_armed'),
   PERPOMPA_SOFT32_MILLIS_ADDR:a('timer0_millis'),
   PERPOMPA_SOFT32_TWI_VAL_ADDR:a('val_change'),
   PERPOMPA_SOFT32_TWI_CACHE_ADDR:a('lcd_cache_valid'),
   PERPOMPA_SOFT32_TWI_STOP_PC:a('twi_stop'),
   PERPOMPA_SOFT32_TWI_TIMEOUT_PC:a('twi_handleTimeout'),
   PERPOMPA_SOFT32_TIMER0_WRAP:'1',PERPOMPA_SOFT32_TWI_FAULT:'1',
   ...(clock.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  for(const fixture of ['slotB_complete','witness_damaged'])
   for(const scenario of scenarios){
    const locked=fixture==='witness_damaged';
    if(locked&&scenario.startsWith('hold_'))continue;
    const pulse=scenario.startsWith('pulse_');
    const f=records[pulse?'pulse':'hold'].get(`${clock.hz}:${fixture}`);
    check(f&&f.boot===(locked?'2':'0'),`FIXTURE_${clock.hz}_${fixture}_${scenario}`);
    const saved=path.join(dir,`${clock.hz}-${fixture}-${scenario}.eep`);
    const args=[...common,'--soft31-encoder',prefix[0],f.file,...prefix.slice(2),saved];
    const log=run(probe,args,{...env,PERPOMPA_SOFT31_SCENARIO:scenario});
    const v=fields(log,'SOFT31_ENCODER_RESULT');
    const q=fields(log,'SOFT32_MENU_FAULT_RESULT');
    const sp=fields(log,'SOFT06_RESULT');
    const n=s=>Number(v[s]),m=s=>Number(q[s]);
    const fresh=scenario.endsWith('fresh')||scenario.endsWith('contact');
    const expectedMode=pulse?0:1;
    const expectedRun=!locked&&scenario==='hold_to_pulse_fresh';
    const tag=`${clock.hz}/${fixture}/${scenario}`;
    check(v.events==='90/90'&&n('mode_changed')===1&&n('changed_in_menu')===1&&
     n('save_seen')===1&&n('in_menu')===0&&n('final_mode')===expectedMode&&
     n('mode_seen')===expectedMode&&n('started')===Number(expectedRun)&&
     n('in_action')===Number(expectedRun)&&n('rng')===Number(expectedRun)&&
     n('pending')===0&&n('uart_sent')===12&&n('uart_rx')>=12&&
     n('timer1')>0&&n('twi')>0&&
     (locked?n('eeprom_changed')===0:n('eeprom_changed')>0)&&
     (!fresh?n('steps')===0:true)&&
     Number(sp.invalid_sp)===0&&Number(sp.heap_collision)===0&&
     Number(sp.min_sim_heap_gap)>0,
     `OPERATOR_ORACLE ${tag} ${JSON.stringify(v)}`);
    check(m('wrap')===1&&m('rollover_seen')===1&&m('fault_in_menu')===1&&
     m('pending_at_change')===0&&m('fault_refresh')===1&&m('fault_wait')>0&&
     m('fault_timeout')===1&&m('fault_duration_us')>=900&&
     m('fault_duration_us')<=2500&&m('replay')===0&&
     m('saved_mode')===expectedMode&&m('mode_seen')===expectedMode,
     `FAULT_ORACLE ${tag} ${JSON.stringify(q)}`);
    const reboot=path.join(dir,`${clock.hz}-${fixture}-${scenario}-reboot.eep`);
    const boot=fields(run(probe,[...common,'--soft31-reboot',prefix[0],saved,
     ...prefix.slice(2),reboot],env),'SOFT31_REBOOT_RESULT');
    check(Number(boot.ready)===1&&Number(boot.boot)===(locked?2:0)&&
     Number(boot.saved_mode)===(locked?1:expectedMode)&&
     Number(boot.started)===0&&Number(boot.rng)===0&&
     Number(boot.in_action)===0&&Number(boot.eeprom_changed)===0&&
     fs.readFileSync(saved).equals(fs.readFileSync(reboot)),`REBOOT_${tag}`);
    positive++;reboots++;if(locked)denied++;
    uart+=n('uart_rx');waits+=m('fault_wait');
    pendingPeak=Math.max(pendingPeak,m('pending_max'));
    minGap=Math.min(minGap,Number(sp.min_sim_heap_gap));
    console.log(`SOFT32_PASS ${tag} TWI_WAIT=${m('fault_wait')} `+
     `FAULT_US=${m('fault_duration_us')} PENDING_PEAK=${m('pending_max')} `+
     `GPIO=90/90 REBOOT=PASS GAP=${sp.min_sim_heap_gap}`);
   }
  for(const mode of ['hold','pulse']){
   const f=records[mode].get(`${clock.hz}:slotB_complete`);
   const noSave=path.join(dir,`${clock.hz}-${mode}-no-save.eep`);
   const log=run(probe,[...common,'--soft31-encoder',prefix[0],f.file,
    ...prefix.slice(2),noSave],{
     ...env,PERPOMPA_SOFT31_SCENARIO:mode==='hold'?'hold_to_pulse_idle':'pulse_to_hold_idle',
     PERPOMPA_SOFT31_SKIP_SAVE:'1'});
   const v=fields(log,'SOFT31_ENCODER_RESULT');
   const q=fields(log,'SOFT32_MENU_FAULT_RESULT');
    check(v.events==='88/88'&&Number(v.mode_changed)===1&&
    Number(v.save_seen)===0&&Number(v.eeprom_changed)===0&&
    Number(q.fault_timeout)===1&&Number(q.rollover_seen)===1,
    `NO_SAVE_NEGATIVE_NOT_CAUGHT ${clock.hz}/${mode}`);
   negatives++;
  }
 }
 check(positive===12&&denied===4&&reboots===12&&negatives===4,
  'MATRIX_COUNT_MISMATCH');
 console.log(`SOFT32_MATRIX=${positive}/12 AVR_GPIO_SIM_PASS LOCKED=${denied} `+
  `REBOOT=${reboots}/12 TWI_TIMEOUT=${positive}/12 TWI_WAIT_TOTAL=${waits} `+
  `TIMER0_WRAP=${positive}/12 UART_RX_ISR=${uart} `+
  `PENDING_MAX_OBSERVED=${pendingPeak} MIN_MODEL_HEAP_GAP=${minGap} `+
  `NO_SAVE_NEGATIVES=${negatives}/4 CAUGHT`);
 console.log('SOFT32_MENU_FAULT_GATE=12/12 SIM_PASS PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error(`SOFT32_MENU_FAULT_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(dir)fs.rmSync(dir,{recursive:true,force:true});}

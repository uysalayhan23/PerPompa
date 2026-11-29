#!/usr/bin/env node
'use strict';
/* SOFT-34: D2/D3/D4 operator, then five independent physical-model D5 GPIO
 * LOW/HIGH contacts during LCD/Save navigation. A 20ms contact is the negative
 * debounce control. Do not claim actual backlog overflow if none is observed.
 * Genuine four-pending overflow is a separate blocked-main source-native case.
 * This is not a real PLC/TWI waveform, motor or power-cut qualification. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',start:1610},
 {hz:8000000,size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',start:3410}
];
const matrix=[
 {fixture:'slotB_complete',mode:'hold',scenario:'hold_to_pulse_idle',locked:false},
 {fixture:'slotB_first_ff',mode:'hold',scenario:'hold_to_pulse_idle',locked:false},
 {fixture:'slotB_complete',mode:'pulse',scenario:'pulse_to_hold_idle',locked:false},
 {fixture:'witness_damaged',mode:'pulse',scenario:'pulse_to_hold_idle',locked:true}
];
function check(ok,message){if(!ok)throw Error(message);}
function run(bin,args,env={}){
 const r=cp.spawnSync(bin,args,{encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAILED ${path.basename(bin)} ${r.status} `+
  `${String(r.stderr||'').slice(-800)} ${String(r.stdout||'').slice(-800)}`);
 return r.stdout;
}
function fields(log,key){
 const line=log.split(/\r?\n/).find(s=>s.startsWith(key+' '));
 check(line,`RESULT_MISSING_${key}`);
 return Object.fromEntries(line.slice(key.length+1).split(' ').map(p=>p.split('=')));
}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
let temp;
try{
 check(process.argv.length===4,'USAGE: gate current16.elf current8.elf');
 for(const [f,expected] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  check(blob(fs.readFileSync(f))===expected,`SOURCE_CHANGED_${path.basename(f)}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()==='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','SIMAVR_UNPINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft34-'));
 const maker=path.join(temp,'fixtures'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_CLASSIFIER');
 const fixtures={};
 for(const [mode,extra] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const dst=path.join(temp,mode);fs.mkdirSync(dst);
  const log=run(maker,[dst,...extra]);
  check(log.includes(extra.length?'SOFT28_PULSE_SOURCE_FIXTURES=38/38 MODEL_PASS':
   'SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),`BAD_SOURCE_FIXTURE_${mode}`);
  fixtures[mode]=new Map(log.split(/\r?\n/).filter(x=>x.startsWith('SOFT24_FIXTURE '))
   .map(s=>{const f=fields(s,'SOFT24_FIXTURE');return[`${f.hz}:${f.name}`,f];}));
 }
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 let accepted=0,negative=0,noStall=0,noSave=0,reboots=0,stalls=0;
 let qualified=0,uart=0,minGap=Infinity;
 let maxPending=0,observedOverflow=0;
 for(let i=0;i<2;i++){
  const clock=clocks[i],elf=path.resolve(process.argv[i+2]);
  const image=path.join(temp,`${clock.hz}.bin`);
  run(objcopy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const flash=fs.readFileSync(image);
  check(flash.length===clock.size&&sha(flash)===clock.sha,`FLASH_UNPINNED_${clock.hz}`);
  const nm=run(nmTool,['--defined-only',elf]);
  const a=s=>{
   const line=nm.split(/\r?\n/).find(x=>x.trim().endsWith(` ${s}`));
   check(line,`MISSING_${s}`);
   return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&65535).toString(16)}`;
  };
  const base=[image,String(clock.hz),'110000000',
   ...[13,16,18,19,24].map(n=>a(`__vector_${n}`)),a('__brkval'),a('__heap_start')];
  const ui=[a('lcd_init_ok'),null,a('menu_number_1'),a('in_menu'),a('in_action'),a('migrationBoot')];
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
   PERPOMPA_SOFT32_TIMER0_WRAP:'1',
   PERPOMPA_SOFT34_START_MS:String(clock.start),
   PERPOMPA_SOFT34_COUNT:'5',
   PERPOMPA_SOFT34_PERIOD_MS:'95',
   PERPOMPA_SOFT34_WIDTH_MS:'40',
   PERPOMPA_SOFT34_STABLE_ADDR:a('remote_pulse_irq_stable'),
   PERPOMPA_SOFT34_OVERFLOW_ADDR:a('remote_pulse_irq_overflow'),
   PERPOMPA_SOFT34_LCD_PC:a('_Z10update_lcdv'),
   PERPOMPA_SOFT34_STOP_PC:a('twi_stop'),
   PERPOMPA_SOFT34_TIMEOUT_PC:a('twi_handleTimeout'),
   ...(clock.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  const walk=(item,{short=false,noStall=false,skipSave=false}={})=>{
   const f=fixtures[item.mode].get(`${clock.hz}:${item.fixture}`);
   check(f&&f.boot===(item.locked?'2':'0'),`FIXTURE_${clock.hz}_${item.fixture}`);
   const out=path.join(temp,`${clock.hz}-${item.fixture}-${short?'short':noStall?'no-stall':skipSave?'no-save':'valid'}.eep`);
   const log=run(probe,[...base,'--soft31-encoder',ui[0],f.file,
    ...ui.slice(2),out],{...env,PERPOMPA_SOFT31_SCENARIO:item.scenario,
    ...(short?{PERPOMPA_SOFT34_WIDTH_MS:'20'}:{}),
    ...(noStall?{PERPOMPA_SOFT34_FAULT_LIMIT:'0'}:{}),
    ...(skipSave?{PERPOMPA_SOFT31_SKIP_SAVE:'1'}:{})});
   return{v:fields(log,'SOFT31_ENCODER_RESULT'),q:fields(log,'SOFT34_PIN_RESULT'),
    w:fields(log,'SOFT32_MENU_FAULT_RESULT'),s:fields(log,'SOFT06_RESULT'),out};
  };
  for(const item of matrix){
   const tag=`${clock.hz}/${item.mode}/${item.fixture}`;
   const {v,q,w,s,out}=walk(item),n=k=>Number(v[k]),t=k=>Number(q[k]);
   const saved=item.mode==='hold'?1:0;
   check(v.events==='90/90'&&n('mode_changed')===1&&n('save_seen')===1&&
    n('final_mode')===saved&&n('mode_seen')===saved&&n('in_menu')===0&&
    n('started')===0&&n('rng')===0&&n('in_action')===0&&n('steps')===0&&
    n('pending')===0&&n('uart_sent')===12&&n('uart_rx')>=12&&
    (item.locked?n('eeprom_changed')===0:n('eeprom_changed')>0)&&
    Number(s.invalid_sp)===0&&Number(s.heap_collision)===0&&
    Number(s.min_sim_heap_gap)>0,`MENU_UNSAFE ${tag} ${JSON.stringify(v)} ${JSON.stringify(q)}`);
   check(t('low')===5&&t('high')===5&&t('qualified_low')===5&&
    t('started_seen')===0&&t('pending_final')===0&&t('overflow_final')===0&&
    t('lcd_entries')>0&&t('timeouts')===t('stalls')&&
    t('timeouts')>0&&t('max_pending')<=3,
    `REAL_PIN_BURST_MISSING ${tag} ${JSON.stringify(q)}`);
   check(w.wrap==='1'&&w.rollover_seen==='1'&&w.replay==='0',
    `ROLLOVER_REPLAY ${tag} ${JSON.stringify(w)}`);
   const reboot=path.join(temp,`${clock.hz}-${item.fixture}-reboot.eep`);
   const b=fields(run(probe,[...base,'--soft31-reboot',ui[0],out,
    ...ui.slice(2),reboot],env),'SOFT31_REBOOT_RESULT');
   check(Number(b.ready)===1&&Number(b.boot)===(item.locked?2:0)&&
    Number(b.saved_mode)===(item.locked?1:saved)&&Number(b.started)===0&&
    Number(b.rng)===0&&Number(b.in_action)===0&&Number(b.eeprom_changed)===0&&
    fs.readFileSync(out).equals(fs.readFileSync(reboot)),`REBOOT_${tag}`);
   accepted++;reboots++;stalls+=t('timeouts');qualified+=t('qualified_low');
   uart+=n('uart_rx');maxPending=Math.max(maxPending,t('max_pending'));
   observedOverflow+=t('overflow_seen');minGap=Math.min(minGap,Number(s.min_sim_heap_gap));
   console.log(`SOFT34_PASS ${tag} D5=${t('low')}/${t('high')} ISR_QUALIFIED=${t('qualified_low')} `+
    `MAX_PENDING=${t('max_pending')} OVERFLOW=${t('overflow_seen')} `+
    `TWI_TIMEOUTS=${t('timeouts')} SAVE=PASS REBOOT=PASS`);
  }
  for(const item of [matrix[0],matrix[2]]){
   const {v,q}=walk(item,{short:true}),tag=`${clock.hz}/${item.mode}/short`;
   check(q.low==='5'&&q.high==='5'&&q.qualified_low==='0'&&
    Number(q.overflow_seen)===0&&Number(q.pending_final)===0&&
    Number(q.started_seen)===0&&v.events==='90/90'&&
    Number(v.started)===0&&Number(v.eeprom_changed)>0,
    `SHORT_DEBOUNCE_NEGATIVE ${tag} ${JSON.stringify(q)}`);
   negative++;
  }
  const unstalled=walk(matrix[0],{noStall:true});
  check(unstalled.v.events==='90/90'&&Number(unstalled.v.save_seen)===1&&
   Number(unstalled.v.started)===0&&Number(unstalled.v.steps)===0&&
   Number(unstalled.q.low)===5&&Number(unstalled.q.qualified_low)===5&&
   Number(unstalled.q.stalls)===0&&Number(unstalled.q.timeouts)===0&&
   Number(unstalled.q.overflow_seen)===0,
   `NO_STALL_NEGATIVE_${clock.hz}`);
  noStall++;
  for(const item of [matrix[0],matrix[2]]){
   const {v,q}=walk(item,{skipSave:true});
   check(v.events==='88/88'&&Number(v.save_seen)===0&&
    Number(v.eeprom_changed)===0&&Number(v.started)===0&&
    Number(v.steps)===0&&q.low==='5'&&q.qualified_low==='5'&&
    Number(q.overflow_seen)===0,`NO_SAVE_NEGATIVE_${clock.hz}/${item.mode}`);
   noSave++;
  }
 }
 check(accepted===8&&reboots===8&&negative===4&&noStall===2&&
  noSave===4&&qualified===40&&stalls>0,
  'MATRIX_COUNTS');
 console.log(`SOFT34_GPIO_MATRIX=${accepted}/8 SIM_PASS REBOOT=${reboots}/8 `+
  `QUALIFIED_D5=${qualified}/40 SHORT_DEBOUNCE_NEGATIVES=${negative}/4 `+
  `NO_STALL_NEGATIVES=${noStall}/2 NO_SAVE_NEGATIVES=${noSave}/4 `+
  `UART_RX_ISR=${uart} BOUNDED_TWI_TIMEOUTS=${stalls} `+
  `MAX_OBSERVED_PENDING=${maxPending} OBSERVED_OVERFLOW=${observedOverflow} `+
  `MIN_MODEL_HEAP_GAP=${minGap}`);
 console.log('SOFT34_4PLUS_SINGLE_LCD_OVERFLOW=NOT_OBSERVED_IN_BOUNDED_TWI_MODEL; '+
  'PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error(`SOFT34_MULTI_CONTACT_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

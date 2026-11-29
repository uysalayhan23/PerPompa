#!/usr/bin/env node
'use strict';
/* SOFT-33: unlike SOFT-30's seeded SRAM backlog, produce a stale Remote
 * IRQ using genuine AVR D5 pin contact during D2/D3/D4 menu/Edit/Save.
 * Bounded repeated TWSTO stalls lengthen the blocked LCD refresh. Electrical
 * I2C/contact/EEPROM power-cut/real motor acceptance remains NOT_RUN. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,size:27700,sha:'118287e91549bcf935f500b63cfb30daf78cd14112db08987a84e622b02986b3',low:1300,late:1310},
 {hz:8000000,size:27696,sha:'f307f00db307405023c3e1a23f55d36c9829e68ad30022f73e815740839ee83e',low:3100,late:3110}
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
  `${String(r.stderr||'').slice(-600)} ${String(r.stdout||'').slice(-600)}`);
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
 check(blob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))==='e2a41352093d7b8e15a2db1c83f8cbdd511be16a','ACTIVE_SOURCE_CHANGED');
 check(blob(fs.readFileSync(path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino')))==='957f963c1d4f59a04f18a896e9f6c92890061a49','V106_FROZEN_CHANGED');
 check(blob(fs.readFileSync(path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino')))==='b737292fdf33eec5aa62dac662d698f0dc705c01','V105_FROZEN_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()==='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','SIMAVR_UNPINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft33-'));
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
 let positive=0,lockedCount=0,reboots=0,controls=0,negatives=0;
 let uart=0,stalls=0,minGap=Infinity;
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
   PERPOMPA_SOFT33_LOW_MS:String(clock.low),
   PERPOMPA_SOFT33_WIDTH_MS:'100',
   PERPOMPA_SOFT33_LCD_PC:a('_Z10update_lcdv'),
   PERPOMPA_SOFT33_STALL_STOP:'1',
   PERPOMPA_SOFT33_TWI_STOP_PC:a('twi_stop'),
   PERPOMPA_SOFT33_TWI_TIMEOUT_PC:a('twi_handleTimeout'),
   PERPOMPA_SOFT33_STALL_COUNT:'100',
   PERPOMPA_SOFT32_MILLIS_ADDR:a('timer0_millis'),
   PERPOMPA_SOFT32_TIMER0_WRAP:'1',
   ...(clock.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  function walk(f,options={}){
   const out=path.join(temp,`${clock.hz}-${f.fixture}-${f.scenario}-${options.tag||'stale'}.eep`);
   const e={...env,PERPOMPA_SOFT31_SCENARIO:f.scenario,...options.env};
   if(options.noStall){
    delete e.PERPOMPA_SOFT33_STALL_STOP;
    delete e.PERPOMPA_SOFT33_STALL_COUNT;
   }
   const log=run(probe,[...base,'--soft31-encoder',ui[0],f.path,
    ...ui.slice(2),out],e);
   return{v:fields(log,'SOFT31_ENCODER_RESULT'),
    s:fields(log,'SOFT33_CONTACT_RESULT'),
    w:fields(log,'SOFT32_MENU_FAULT_RESULT'),
    sp:fields(log,'SOFT06_RESULT'),out};
  }
  for(const item of matrix){
   const f=fixtures[item.mode].get(`${clock.hz}:${item.fixture}`);
   check(f&&f.boot===(item.locked?'2':'0'),`FIXTURE_${clock.hz}_${item.fixture}`);
   const tag=`${clock.hz}/${item.fixture}/${item.scenario}`;
   const {v,s,w,sp,out}=walk({...item,path:f.file});
   const n=k=>Number(v[k]),q=k=>Number(s[k]);
   const finalMode=item.mode==='hold'?1:0;
   check(v.events==='90/90'&&n('pre_mode')===(item.mode==='hold'?0:1)&&
    n('pre_pending')===0&&n('pre_in_menu')===1&&
    n('mode_changed')===1&&n('changed_in_menu')===1&&n('save_seen')===1&&
    n('final_mode')===finalMode&&n('mode_seen')===finalMode&&n('in_menu')===0&&
    n('started')===0&&n('rng')===0&&n('in_action')===0&&n('steps')===0&&
    n('pending')===0&&n('uart_sent')===12&&n('uart_rx')>=12&&
    n('timer1')>0&&n('twi')>0&&
    (item.locked?n('eeprom_changed')===0:n('eeprom_changed')>0)&&
    Number(sp.invalid_sp)===0&&Number(sp.heap_collision)===0&&
    Number(sp.min_sim_heap_gap)>0,`OPERATOR_MISMATCH ${tag} ${JSON.stringify(v)}`);
   check(q('pin_low')===1&&q('pin_high')===1&&q('epoch_seen')===1&&
    q('pending_at_change')===0&&q('pending_before_epoch_max')===1&&
    q('pending_at_epoch')===1&&q('first_pending_ms')>=q('mode_change_ms')&&
    q('first_pending_ms')<q('epoch_ms')&&q('gap_us')>=10000&&
    q('lcd_entries')>=1&&q('twi_between')>0&&
    q('stalls')>=8&&q('timeouts')===q('stalls')&&q('started')===0&&
    q('final_pending')===0&&q('saved_mode')===finalMode,
    `REAL_PIN_STALE_QUEUE_MISSING ${tag} ${JSON.stringify(s)}`);
   check(w.wrap==='1'&&w.rollover_seen==='1'&&w.replay==='0',
    `ROLLOVER_REPLAY ${tag} ${JSON.stringify(w)}`);
   const reboot=path.join(temp,`${clock.hz}-${item.fixture}-${item.scenario}-reboot.eep`);
   const b=fields(run(probe,[...base,'--soft31-reboot',ui[0],out,
    ...ui.slice(2),reboot],env),'SOFT31_REBOOT_RESULT');
   check(Number(b.ready)===1&&Number(b.boot)===(item.locked?2:0)&&
    Number(b.saved_mode)===(item.locked?1:finalMode)&&
    Number(b.started)===0&&Number(b.rng)===0&&Number(b.in_action)===0&&
    Number(b.eeprom_changed)===0&&
    fs.readFileSync(out).equals(fs.readFileSync(reboot)),`REBOOT_${tag}`);
   positive++;reboots++;if(item.locked)lockedCount++;
   uart+=n('uart_rx');stalls+=q('stalls');
   minGap=Math.min(minGap,Number(sp.min_sim_heap_gap));
   console.log(`SOFT33_PASS ${tag} PENDING_BEFORE_EPOCH=1 `+
    `D5_QUALIFIED_MS=${q('first_pending_ms')} LCD_BLOCK_US=${q('gap_us')} `+
    `TWI_TIMEOUTS=${q('timeouts')} SAVE=${n('eeprom_changed')} REBOOT=PASS`);
  }
  const hold=fixtures.hold.get(`${clock.hz}:slotB_complete`);
  const f={fixture:'slotB_complete',mode:'hold',scenario:'hold_to_pulse_idle',path:hold.file};
  /* Negative controls: remove the *hardware stall* or move D5 too late.
   * Both must cease to produce the stale pre-epoch IRQ; no SRAM write. */
  for(const control of [{tag:'no-stall',noStall:true},
    {tag:'late-pin',env:{PERPOMPA_SOFT33_LOW_MS:String(clock.late)}}]){
   const {v,s}=walk(f,control);
   check(v.events==='90/90'&&Number(v.started)===0&&
    Number(v.eeprom_changed)>0&&Number(s.pending_before_epoch_max)===0&&
    Number(s.pending_at_epoch)===0&&Number(s.epoch_seen)===1&&
    Number(s.pin_low)===1&&Number(s.pin_high)===1&&
    (control.noStall?Number(s.stalls)===0:Number(s.timeouts)>=8),
    `NEGATIVE_PHASE_NOT_CAUGHT ${clock.hz}/${control.tag} ${JSON.stringify(s)}`);
   controls++;
  }
  /* Deliberately omit Save Clicked: UI edit must NOT imply persistence. */
  for(const mode of ['hold','pulse']){
   const source=fixtures[mode].get(`${clock.hz}:slotB_complete`);
   const item={fixture:'slotB_complete',mode,
    scenario:mode==='hold'?'hold_to_pulse_idle':'pulse_to_hold_idle',path:source.file};
   const {v,s}=walk(item,{tag:'skip-save',env:{PERPOMPA_SOFT31_SKIP_SAVE:'1'}});
   check(v.events==='88/88'&&Number(v.mode_changed)===1&&
    Number(v.save_seen)===0&&Number(v.eeprom_changed)===0&&
    Number(s.pending_before_epoch_max)===1&&Number(s.pending_at_epoch)===1&&
    Number(s.pin_low)===1&&Number(s.pin_high)===1&&
    Number(s.final_pending)===0,
    `NO_SAVE_MUTANT_NOT_CAUGHT ${clock.hz}/${mode}`);
   negatives++;
  }
 }
 check(positive===8&&lockedCount===2&&reboots===8&&controls===4&&negatives===4,
  'MATRIX_COUNTS');
 console.log(`SOFT33_MATRIX=${positive}/8 AVR_REAL_GPIO_SIM_PASS `+
  `LOCKED=${lockedCount} REBOOT=${reboots}/8 STALE_ISR_BACKLOG=${positive}/8 `+
  `TIMEOUT_TOTAL=${stalls} TIMER0_WRAP=${positive}/8 UART_RX_ISR=${uart} `+
  `MIN_MODEL_HEAP_GAP=${minGap} NO_BACKLOG_CONTROLS=${controls}/4 `+
  `NO_SAVE_NEGATIVES=${negatives}/4 CAUGHT`);
 console.log('SOFT33_STALE_CONTACT_GATE=8/8 AVR_SIM_PASS PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error(`SOFT33_STALE_CONTACT_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

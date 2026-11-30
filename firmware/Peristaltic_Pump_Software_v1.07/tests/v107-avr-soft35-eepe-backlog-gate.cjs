#!/usr/bin/env node
'use strict';
/* SOFT-35 test-first real-pin ISR backlog. The 600ms EECR.EEPE hold is an
 * explicit test-only hardware-busy fault, NOT a credible ATmega328P per-byte
 * write time (nominal maximum ~3.4ms) or physical acceptance evidence.
 * Neither the ISR pending byte nor production FLASH is patched or seeded. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const cases=[
 {fixture:'slotB_complete',mode:'hold',scenario:'hold_to_pulse_idle',locked:false},
 {fixture:'slotB_first_ff',mode:'hold',scenario:'hold_to_pulse_idle',locked:false},
 {fixture:'slotB_complete',mode:'pulse',scenario:'pulse_to_hold_idle',locked:false},
 {fixture:'witness_damaged',mode:'pulse',scenario:'pulse_to_hold_idle',locked:true}
];
function check(ok,message){if(!ok)throw Error(message);}
function run(cmd,args,env={}){
 const p=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 check(!p.error&&p.status===0,`EXEC_FAILED_${path.basename(cmd)}: ${p.status} `+
  `${String(p.stderr||'').slice(-500)} ${String(p.stdout||'').slice(-500)}`);
 return p.stdout;
}
function fields(log,key){
 const line=log.split(/\r?\n/).find(s=>s.startsWith(`${key} `));
 check(line,`MISSING_${key}`);
 return Object.fromEntries(line.slice(key.length+1).split(' ').map(x=>x.split('=')));
}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
let temp;
try{
 check(process.argv.length===4,'USAGE: gate firmware16.elf firmware8.elf');
 for(const [f,id] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  check(blob(fs.readFileSync(f))===id,`UNPINNED_SOURCE_${path.basename(f)}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===
  '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','UNPINNED_SIMAVR');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'MISSING_SIMAVR_LIB');
 const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft35-eepe-'));
 const probe=path.join(temp,'probe'),maker=path.join(temp,'maker');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'SP_SELF_TEST');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtures={};
 for(const [mode,extra] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const dir=path.join(temp,mode);fs.mkdirSync(dir);
  const log=run(maker,[dir,...extra]);
  check(log.includes('SOURCE_FIXTURES=38/38 MODEL_PASS'),'BAD_FIXTURES');
  fixtures[mode]=new Map(log.split(/\r?\n/).filter(x=>x.startsWith('SOFT24_FIXTURE '))
   .map(s=>{const f=fields(s,'SOFT24_FIXTURE');return[`${f.hz}:${f.name}`,f];}));
 }
 let positive=0,negative=0,natural=0,naturalOverflow=0,freshCount=0;
 let reboots=0,qualified=0,uartRx=0;
 let maxPending=0,minHeap=Infinity;
 for(let i=0;i<clocks.length;i++){
  const c=clocks[i],elf=path.resolve(process.argv[i+2]);
  const flash=path.join(temp,`${c.hz}.bin`);
  run(objcopy,['-O','binary','-j','.text','-j','.data',elf,flash]);
  const data=fs.readFileSync(flash);
  check(data.length===c.size&&sha(data)===c.sha,`UNPINNED_FLASH_${c.hz}`);
  const symbols=run(nmTool,['--defined-only',elf]).split(/\r?\n/);
  const addr=name=>{
   const s=symbols.find(x=>x.trim().endsWith(` ${name}`));
   check(s,`MISSING_SYMBOL_${name}`);
   return '0x'+(parseInt(s.trim().split(/\s+/)[0],16)&65535).toString(16);
  };
  const base=[flash,String(c.hz),'140000000',
   ...[13,16,18,19,24].map(n=>addr(`__vector_${n}`)),addr('__brkval'),addr('__heap_start')];
  const ui=[addr('lcd_init_ok'),null,addr('menu_number_1'),addr('in_menu'),
   addr('in_action'),addr('migrationBoot')];
  const env={
   PERPOMPA_SOFT31_PENDING_ADDR:addr('remote_pulse_irq_pending'),
   PERPOMPA_SOFT31_STARTED_ADDR:addr('remote_started'),
   PERPOMPA_SOFT31_RNG_ADDR:addr('rng_running'),
   PERPOMPA_SOFT31_MODE_ADDR:addr('remote_mode_seen'),
   PERPOMPA_SOFT31_MENU_TABLE_ADDR:addr('menu'),
   PERPOMPA_SOFT24_RNG_ADDR:addr('rng_running'),
   PERPOMPA_SOFT24_USB_ADDR:addr('usb_start'),
   PERPOMPA_SOFT24_REMOTE_ADDR:addr('remote_armed'),
   PERPOMPA_SOFT32_MILLIS_ADDR:addr('timer0_millis'),
   PERPOMPA_SOFT32_TIMER0_WRAP:'1',
   PERPOMPA_SOFT34_START_MS:'100',
   PERPOMPA_SOFT34_COUNT:'5',PERPOMPA_SOFT34_PERIOD_MS:'95',
   PERPOMPA_SOFT34_WIDTH_MS:'40',
   PERPOMPA_SOFT34_STABLE_ADDR:addr('remote_pulse_irq_stable'),
   PERPOMPA_SOFT34_OVERFLOW_ADDR:addr('remote_pulse_irq_overflow'),
   PERPOMPA_SOFT34_LCD_PC:addr('_Z10update_lcdv'),
   PERPOMPA_SOFT34_STOP_PC:addr('twi_stop'),
   PERPOMPA_SOFT34_TIMEOUT_PC:addr('twi_handleTimeout'),
   PERPOMPA_SOFT35_EEPE_US:'600000',
   PERPOMPA_SOFT35_EEREAD_PC:addr('eeprom_read_byte'),
   PERPOMPA_SOFT35_EEWRITE_PC:addr('eeprom_write_r18'),
   ...(c.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  function walk(item,{busy='600000',width='40',fresh=false}={}){
   const fixture=fixtures[item.mode].get(`${c.hz}:${item.fixture}`);
   check(fixture&&fixture.boot===(item.locked?'2':'0'),'INVALID_FIXTURE');
   const slug=`${c.hz}-${item.mode}-${item.fixture}-${busy}-${width}-${fresh}`;
   const out=path.join(temp,slug+'.eep');
   const log=run(probe,[...base,'--soft31-encoder',ui[0],fixture.file,
    ...ui.slice(2),out],{...env,PERPOMPA_SOFT31_SCENARIO:item.scenario,
    PERPOMPA_SOFT35_EEPE_US:busy,PERPOMPA_SOFT34_WIDTH_MS:width,
    ...(fresh?{PERPOMPA_SOFT35_FRESH:'1',PERPOMPA_SOFT35_RETURN_HOME:'1'}:{})});
   return {v:fields(log,'SOFT31_ENCODER_RESULT'),
    q:fields(log,'SOFT34_PIN_RESULT'),e:fields(log,'SOFT35_EEPE_RESULT'),
    t:fields(log,'SOFT32_MENU_FAULT_RESULT'),s:fields(log,'SOFT06_RESULT'),out};
  }
  for(const item of cases){
   const result=walk(item),{v,q,e,t,s,out}=result;
   const tag=`${c.hz}/${item.mode}/${item.fixture}`;
   const saved=item.mode==='hold'?1:0;
   check(v.events==='90/90'&&v.save_seen==='1'&&v.mode_changed==='1'&&
    Number(v.final_mode)===saved&&Number(v.mode_seen)===saved&&
    Number(v.in_action)===0&&Number(v.in_menu)===0&&Number(v.started)===0&&
    Number(v.rng)===0&&Number(v.steps)===0&&Number(v.pending)===0&&
    Number(v.uart_sent)===12&&Number(v.uart_rx)>=12&&
    (item.locked?Number(v.eeprom_changed)===0:Number(v.eeprom_changed)>0)&&
    Number(s.invalid_sp)===0&&Number(s.heap_collision)===0&&
    Number(s.min_sim_heap_gap)>0,`FAIL_CLOSED_OR_SAVE_${tag} ${JSON.stringify(v)}`);
   check(q.low==='5'&&q.high==='5'&&q.qualified_low==='5'&&
    q.overflow_final==='0'&&q.pending_final==='0'&&
    q.started_seen==='0'&&e.save_seen==='1'&&
    Number(e.busy_instructions)>100000&&e.busy_released==='1'&&
    e.busy_uart_sent==='12'&&Number(e.busy_uart_rx)>=12&&
    e.stale_started==='0',`GENUINE_GPIO_${tag} ${JSON.stringify(q)} ${JSON.stringify(e)}`);
   if(item.locked){
    /* A migration-locked Save never enters the EEPROM busy-wait. Its IRQ
     * backlog must therefore stay drained, with no false forced overflow. */
    check(Number(q.max_pending)<=1&&q.overflow_seen==='0'&&
     e.overflow_during_busy==='0'&&e.eepe_wait_hits==='0',
     `LOCKED_NOT_BLOCKED_${tag} ${JSON.stringify(q)}`);
    negative++;
   }else{
    check(q.max_pending==='3'&&q.overflow_seen==='1'&&
     e.overflow_during_busy==='1'&&Number(e.eepe_wait_hits)>10000,
     `REAL_GPIO_QUEUE_OVERFLOW_${tag} ${JSON.stringify(q)} ${JSON.stringify(e)}`);
    positive++;
   }
   check(t.wrap==='1'&&t.rollover_seen==='1'&&t.replay==='0',`TIMER0_REPLAY_${tag}`);
   const reboot=path.join(temp,`${tag.replaceAll('/','-')}-reboot.eep`);
   const b=fields(run(probe,[...base,'--soft31-reboot',ui[0],out,
    ...ui.slice(2),reboot],env),'SOFT31_REBOOT_RESULT');
   check(b.ready==='1'&&Number(b.boot)===(item.locked?2:0)&&
    Number(b.saved_mode)===(item.locked?1:saved)&&b.started==='0'&&
    b.rng==='0'&&b.in_action==='0'&&b.eeprom_changed==='0'&&
    fs.readFileSync(out).equals(fs.readFileSync(reboot)),`EEPROM_REBOOT_${tag}`);
   reboots++;qualified+=Number(q.qualified_low);uartRx+=Number(v.uart_rx);
   maxPending=Math.max(maxPending,Number(q.max_pending));
   minHeap=Math.min(minHeap,Number(s.min_sim_heap_gap));
   console.log(`SOFT35_PASS ${tag} GENUINE_D5=${q.low}/${q.high} `+
    `QUALIFIED=${q.qualified_low} MAX_PENDING=${q.max_pending} OVERFLOW=${q.overflow_seen} `+
    `EEPE_STRESS_US=${e.busy_us} STOP_IDLE=PASS REBOOT=PASS`);
  }
  const item=cases[0];
  for(const [busy,width,label] of [['0','40','no-injected-EEPE'],
   ['600000','20','short-contact']]){
   const {v,q,e}=walk(item,{busy,width});
   check(v.events==='90/90'&&q.low==='5'&&q.high==='5'&&
    q.started_seen==='0'&&q.pending_final==='0'&&q.overflow_final==='0'&&
    (label==='no-injected-EEPE'?q.qualified_low==='5'&&
     e.busy_instructions==='0'&&
     (q.overflow_seen==='1'?q.max_pending==='3':Number(q.max_pending)<=3):
     q.qualified_low==='0'&&q.max_pending==='0'&&q.overflow_seen==='0'&&
     Number(e.busy_instructions)>0&&e.busy_uart_sent==='12'&&
     Number(e.busy_uart_rx)>=12),
    `CONTROL_${label}_${c.hz} ${JSON.stringify(q)} ${JSON.stringify(e)}`);
   if(label==='no-injected-EEPE'){
    natural++;naturalOverflow+=Number(q.overflow_seen);
    console.log(`SOFT35_NO_INJECTED_BUSY_OBSERVED ${c.hz} MAX_PENDING=${q.max_pending} `+
     `OVERFLOW=${q.overflow_seen} NO_STALE_REPLAY=PASS`);
   }else{
    negative++;
    console.log(`SOFT35_NEGATIVE_PASS ${c.hz}/${label} D5=${q.low}/${q.high} `+
     `QUALIFIED=${q.qualified_low} OVERFLOW=${q.overflow_seen}`);
   }
  }
  const fresh=walk(item,{fresh:true});
  check(fresh.v.events==='122/122'&&fresh.v.menu==='0'&&
   fresh.e.stale_started==='0'&&fresh.e.fresh_low==='1'&&
   fresh.e.fresh_high==='1'&&fresh.e.fresh_started==='1'&&
   fresh.q.overflow_seen==='1',`FRESH_REARM_${c.hz} ${JSON.stringify(fresh.e)}`);
  freshCount++;
  console.log(`SOFT35_FRESH_PASS ${c.hz} STALE_REPLAY=0 FRESH_D5=1/1 START=1`);
 }
  check(positive===6&&negative===4&&natural===2&&freshCount===2&&
  reboots===8&&qualified===40&&
  maxPending===3&&uartRx>=96&&minHeap>0,'INCOMPLETE_MATRIX');
 console.log(`SOFT35_EEPE_BACKLOG_GATE=PASS POSITIVE=${positive}/6 `+
  `NEGATIVE=${negative}/4 NO_INJECTED_BUSY=${natural}/2 `+
  `NO_INJECTED_OVERFLOW=${naturalOverflow}/2 FRESH=${freshCount}/2 `+
  `EEPROM_REBOOT=${reboots}/8 `+
  `QUALIFIED_REAL_D5=${qualified} UART_RX=${uartRx} MAX_PENDING=${maxPending} `+
  `MIN_MODEL_HEAP_GAP=${minHeap} RELEASE_BLOCKED=YES PHYSICAL_NOT_RUN`);
}catch(e){console.error('SOFT35_EEPE_BACKLOG_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

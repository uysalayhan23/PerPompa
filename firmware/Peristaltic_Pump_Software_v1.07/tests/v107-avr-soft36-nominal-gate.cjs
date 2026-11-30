#!/usr/bin/env node
'use strict';
/* SOFT-36: differential real-AVR GPIO test of nominal 3400us/byte EEPROM
 * deferred commit vs stock simavr immediate-write behavior. Both libraries
 * derive from the same pinned simulator commit. This remains a *software*
 * model, not actual EEPROM timing, PLC contacts, STOP latency or power cut. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const matrix=[
 {name:'slotB_complete',mode:'hold',scenario:'hold_to_pulse_idle',locked:false},
 {name:'slotB_first_ff',mode:'hold',scenario:'hold_to_pulse_idle',locked:false},
 {name:'slotB_complete',mode:'pulse',scenario:'pulse_to_hold_idle',locked:false},
 {name:'witness_damaged',mode:'pulse',scenario:'pulse_to_hold_idle',locked:true}
];
function must(ok,message){if(!ok)throw Error(message);}
function run(cmd,args,env={}){
 const p=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:360000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 must(!p.error&&p.status===0,`EXEC_${path.basename(cmd)} status=${p.status} `+
  `${String(p.stderr||'').slice(-700)} ${String(p.stdout||'').slice(-700)}`);
 return p.stdout;
}
function fields(out,tag){
 const line=out.split(/\r?\n/).find(s=>s.startsWith(tag+' '));
 must(line,`NO_${tag}`);
 return Object.fromEntries(line.slice(tag.length+1).split(' ').map(x=>x.split('=')));
}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
let temp;
try{
 must(process.argv.length===4,'USAGE: nominal-gate current16.elf current8.elf');
 for(const [file,id] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  must(blob(fs.readFileSync(file))===id,`SOURCE_UNPINNED_${path.basename(file)}`);
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 const nominal=process.env.PERPOMPA_SOFT36_NOMINAL_SIMAVR_DIR;
 must(sim&&nominal&&sim!==nominal,'TWO_SIMAVR_BUILDS_REQUIRED');
 for(const dir of [sim,nominal])must(run('git',['-C',dir,'rev-parse','HEAD']).trim()===
  '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','UNPINNED_SIMAVR');
 const eep=path.join(nominal,'simavr','sim','avr_eeprom.c');
 const eeh=path.join(nominal,'simavr','sim','avr_eeprom.h');
 must(sha(fs.readFileSync(eep))==='c999debe70f2383d322173520c581b13f2fad09970977ff3caff5112880711b5'&&
  sha(fs.readFileSync(eeh))==='f68494b3b8603cb5ef1ab31f4195e7a58afa0b8afffe175e05ab7b3935c65dc0',
  'NOMINAL_OVERLAY_UNPINNED');
 must(!fs.readFileSync(path.join(sim,'simavr','sim','avr_eeprom.c'),'utf8')
  .includes('P004_QA_NOMINAL_EEPROM_DRIVER_V1'),'STOCK_DRIVER_PATCHED');
 const gccMachine=run('gcc',['-dumpmachine']).trim();
 const lib=dir=>path.join(dir,'simavr',`obj-${gccMachine}`,'libsimavr.a');
 for(const dir of [sim,nominal])must(fs.statSync(lib(dir)).size>100000,'MISSING_LIBSIMAVR');
 const objcopy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft36-nominal-'));
 const probe={};
 for(const [id,dir] of [['stock',sim],['nominal',nominal]]){
  probe[id]=path.join(temp,'probe-'+id);
  run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(dir,'simavr','sim'),
   path.join(__dirname,'v107-avr-stack-probe.c'),lib(dir),'-lm','-o',probe[id]]);
  must(run(probe[id],['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'PROBE_SELF_TEST');
 }
 const maker=path.join(temp,'fixture-maker');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtures={};
 for(const [mode,opts] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const dir=path.join(temp,mode);fs.mkdirSync(dir);
  const out=run(maker,[dir,...opts]);
  must(out.includes('SOURCE_FIXTURES=38/38 MODEL_PASS'),'FIXTURE_NOT_SOURCE_PINNED');
  fixtures[mode]=new Map(out.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE '))
   .map(s=>{const f=fields(s,'SOFT24_FIXTURE');return[`${f.hz}:${f.name}`,f];}));
 }
 let passing=0,locked=0,reboots=0,shortCount=0,freshCount=0;
 let stockChecks=0,nominalWaits=0,qualified=0,uart=0,overflowCount=0;
 let duringEeprom=0,uartDuringEeprom=0,twiFaults=0;
 let minHeap=Infinity;
 for(let i=0;i<2;i++){
  const c=clocks[i],elf=path.resolve(process.argv[i+2]);
  const flash=path.join(temp,`${c.hz}.bin`);
  run(objcopy,['-O','binary','-j','.text','-j','.data',elf,flash]);
  const b=fs.readFileSync(flash);
  must(b.length===c.size&&sha(b)===c.sha,`FLASH_UNPINNED_${c.hz}`);
  const symbols=run(nmTool,['--defined-only',elf]).split(/\r?\n/);
  const a=name=>{
   const x=symbols.find(s=>s.trim().endsWith(` ${name}`));
   must(x,`SYMBOL_MISSING_${name}`);
   return '0x'+(parseInt(x.trim().split(/\s+/)[0],16)&65535).toString(16);
  };
  const base=[flash,String(c.hz),'140000000',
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
   PERPOMPA_SOFT34_START_MS:'100',
   PERPOMPA_SOFT34_COUNT:'5',PERPOMPA_SOFT34_PERIOD_MS:'95',
   PERPOMPA_SOFT34_WIDTH_MS:'40',
   PERPOMPA_SOFT34_STABLE_ADDR:a('remote_pulse_irq_stable'),
   PERPOMPA_SOFT34_OVERFLOW_ADDR:a('remote_pulse_irq_overflow'),
   PERPOMPA_SOFT34_LCD_PC:a('_Z10update_lcdv'),
   PERPOMPA_SOFT34_STOP_PC:a('twi_stop'),
   PERPOMPA_SOFT34_TIMEOUT_PC:a('twi_handleTimeout'),
   PERPOMPA_SOFT35_EEPE_US:'0',
   PERPOMPA_SOFT35_EEREAD_PC:a('eeprom_read_byte'),
   PERPOMPA_SOFT35_EEWRITE_PC:a('eeprom_write_r18'),
   PERPOMPA_SOFT36_NOMINAL:'1',
   ...(c.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  function walk(item,{driver='nominal',width='40',fresh=false,noFault=false}={}){
   const fixture=fixtures[item.mode].get(`${c.hz}:${item.name}`);
   must(fixture&&fixture.boot===(item.locked?'2':'0'),'FIXTURE_BOOT');
   const out=path.join(temp,`${c.hz}-${driver}-${item.mode}-${item.name}-${width}-${fresh}-${noFault}.eep`);
   const log=run(probe[driver],[...base,'--soft31-encoder',ui[0],fixture.file,
    ...ui.slice(2),out],{...env,PERPOMPA_SOFT31_SCENARIO:item.scenario,
    PERPOMPA_SOFT34_WIDTH_MS:width,
    ...(noFault?{PERPOMPA_SOFT34_FAULT_LIMIT:'0'}:{}),
    ...(fresh?{PERPOMPA_SOFT35_FRESH:'1',PERPOMPA_SOFT35_RETURN_HOME:'1'}:{})});
   return {v:fields(log,'SOFT31_ENCODER_RESULT'),
    q:fields(log,'SOFT34_PIN_RESULT'),n:fields(log,'SOFT36_NOMINAL_RESULT'),
    e:fields(log,'SOFT35_EEPE_RESULT'),
    t:fields(log,'SOFT32_MENU_FAULT_RESULT'),s:fields(log,'SOFT06_RESULT'),out};
  }
  for(const item of matrix){
   const result=walk(item),{v,q,n,e,t,s,out}=result;
   const tag=`${c.hz}/${item.mode}/${item.name}`;
   const expectedMode=item.mode==='hold'?1:0;
   must(v.events==='90/90'&&v.save_seen==='1'&&
    Number(v.final_mode)===expectedMode&&Number(v.mode_seen)===expectedMode&&
    v.in_menu==='0'&&v.in_action==='0'&&v.started==='0'&&v.rng==='0'&&
    v.steps==='0'&&v.pending==='0'&&v.uart_sent==='12'&&
    Number(v.uart_rx)>=24&&q.low==='5'&&q.high==='5'&&
    q.qualified_low==='5'&&q.started_seen==='0'&&q.pending_final==='0'&&
    q.overflow_final==='0'&&e.stale_started==='0'&&
    t.wrap==='1'&&t.rollover_seen==='1'&&
    t.replay==='0'&&Number(s.invalid_sp)===0&&Number(s.heap_collision)===0&&
    Number(s.min_sim_heap_gap)>0&&n.uart_sent==='12'&&
    (item.locked?Number(v.eeprom_changed)===0:Number(v.eeprom_changed)>0),
    `NOMINAL_SAVE_IDLE_${tag} ${JSON.stringify(v)} ${JSON.stringify(q)} ${JSON.stringify(n)}`);
   if(item.locked){
    must(n.windows==='0'&&n.wait_hits==='0'&&q.overflow_seen==='0',
     `LOCKED_NEGATIVE_${tag} ${JSON.stringify(n)} ${JSON.stringify(q)}`);
    locked++;
   }else{
    const expectedWindows=item.name==='slotB_first_ff'?31:7;
    must(Number(n.windows)===expectedWindows&&Number(n.wait_hits)>0&&
     Number(n.min_us)>=3300&&Number(n.max_us)<=3500&&n.pending_eepe==='0',
     `NOMINAL_BUSY_3_4_MS_${tag} ${JSON.stringify(n)}`);
    /* Every overflow in this matrix occurs AFTER the per-byte 3.4ms
     * programming windows, not while the EEPROM hardware bit is busy. */
    must(q.max_pending==='3'&&q.overflow_seen==='1'&&
     n.overflow_during_eepe==='0'&&
     Number(n.uart_rx_during_eepe)===(expectedWindows===31?12:0),
     `NOMINAL_EEPE_VS_LCD_PHASE_${tag} ${JSON.stringify(n)} ${JSON.stringify(q)}`);
    nominalWaits+=Number(n.wait_hits);
    passing++;
   }
   const reboot=path.join(temp,`${tag.replaceAll('/','-')}-reboot.eep`);
   const b=fields(run(probe.nominal,[...base,'--soft31-reboot',ui[0],out,
    ...ui.slice(2),reboot],env),'SOFT31_REBOOT_RESULT');
   must(b.ready==='1'&&Number(b.boot)===(item.locked?2:0)&&
    Number(b.saved_mode)===(item.locked?1:expectedMode)&&
    b.started==='0'&&b.rng==='0'&&b.in_action==='0'&&b.eeprom_changed==='0'&&
    fs.readFileSync(out).equals(fs.readFileSync(reboot)),`EEPROM_REBOOT_${tag}`);
   reboots++;qualified+=Number(q.qualified_low);uart+=Number(v.uart_rx);
   overflowCount+=Number(q.overflow_seen);
   duringEeprom+=Number(n.overflow_during_eepe);
   uartDuringEeprom+=Number(n.uart_rx_during_eepe);
   twiFaults+=Number(q.timeouts);
   minHeap=Math.min(minHeap,Number(s.min_sim_heap_gap));
   console.log(`SOFT36_NOMINAL_PASS ${tag} EEPE_WINDOWS=${n.windows} `+
    `WINDOW_US=${n.min_us}-${n.max_us} WAIT_HITS=${n.wait_hits} `+
    `GPIO_OVERFLOW=${q.overflow_seen} OVERFLOW_WHILE_EEPE=${n.overflow_during_eepe} `+
    `FIRST_OVERFLOW_MS=${n.first_overflow_ms} UART_RX_WHILE_EEPE=${n.uart_rx_during_eepe} `+
    `TWI_TIMEOUTS=${q.timeouts} REBOOT=PASS`);
  }
  const stock=walk(matrix[0],{driver:'stock'});
  const nominal=walk(matrix[0],{driver:'nominal',noFault:true});
  must(stock.n.windows==='0'&&stock.n.wait_hits==='0'&&
   nominal.n.windows!=='0'&&
   fs.readFileSync(stock.out).equals(fs.readFileSync(nominal.out))&&
   stock.v.eeprom_changed===nominal.v.eeprom_changed&&
   stock.q.qualified_low==='5'&&nominal.q.qualified_low==='5'&&
   nominal.q.started_seen==='0',
   `IMMEDIATE_VS_NOMINAL_${c.hz} ${JSON.stringify(stock.n)} ${JSON.stringify(nominal.n)}`);
  stockChecks++;
  console.log(`SOFT36_DIFFERENTIAL_PASS ${c.hz} SAME_1024B=YES `+
   `STOCK_EEPE_WINDOWS=${stock.n.windows} NOMINAL_EEPE_WINDOWS=${nominal.n.windows}`);
  const short=walk(matrix[0],{width:'20'});
  must(short.q.low==='5'&&short.q.high==='5'&&
   short.q.qualified_low==='0'&&short.q.overflow_seen==='0'&&
   short.q.started_seen==='0'&&short.v.events==='90/90',
   `SHORT_CONTACT_NEGATIVE_${c.hz} ${JSON.stringify(short.q)}`);
  shortCount++;
  const fresh=walk(matrix[0],{fresh:true});
  must(fresh.v.events==='122/122'&&fresh.v.menu==='0'&&
   fresh.q.overflow_seen==='1'&&fresh.n.uart_sent==='12'&&
   fresh.e.stale_started==='0'&&fresh.e.fresh_low==='1'&&
   fresh.e.fresh_high==='1'&&fresh.e.fresh_started==='1'&&
   fresh.v.started==='1'&&fresh.v.rng==='1'&&
   fresh.q.pending_final==='0'&&
   fresh.v.in_menu==='0',`FRESH_D5_REARM_${c.hz} ${JSON.stringify(fresh.v)} `+
   `${JSON.stringify(fresh.q)} ${JSON.stringify(fresh.n)}`);
  freshCount++;
 }
 must(passing===6&&locked===2&&reboots===8&&stockChecks===2&&
  shortCount===2&&freshCount===2&&qualified===40&&
  nominalWaits>0&&uart>=192&&minHeap>0,'MATRIX_INCOMPLETE');
 console.log(`SOFT36_NOMINAL_GATE=PASS POSITIVE=${passing}/6 LOCKED=${locked}/2 `+
  `SHORT=${shortCount}/2 FRESH=${freshCount}/2 REBOOT=${reboots}/8 `+
  `DIFFERENTIAL=${stockChecks}/2 OVERFLOW_OBSERVED=${overflowCount}/8 `+
  `REAL_D5_QUALIFIED=${qualified} UART_RX=${uart} `+
  `EEPE_WAIT_HITS=${nominalWaits} OVERFLOW_DURING_EEPE=${duringEeprom}/8 `+
  `UART_RX_DURING_EEPE=${uartDuringEeprom} NOMINAL_TWI_TIMEOUTS=${twiFaults} `+
  `MIN_MODEL_HEAP_GAP=${minHeap} `+
  `PHYSICAL_NOT_RUN RELEASE_BLOCKED`);
}catch(e){console.error(`SOFT36_NOMINAL_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

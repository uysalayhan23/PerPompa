#!/usr/bin/env node
'use strict';
/* SOFT-37: true compiled AVR encoder/D5 Save + nominal per-byte EEPE with
 * phase-swept stuck TWSTO and baud-spaced UART. 80-byte instantaneous DOR
 * control is deliberately out-of-band, NOT a physical 9600-baud waveform. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const clocks=[
 {hz:16000000,size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const cases=[
 {fixture:'slotB_complete',mode:'hold',scenario:'hold_to_pulse_idle',locked:false,writes:7},
 {fixture:'slotB_first_ff',mode:'hold',scenario:'hold_to_pulse_idle',locked:false,writes:31},
 {fixture:'slotB_complete',mode:'pulse',scenario:'pulse_to_hold_idle',locked:false,writes:7},
 {fixture:'witness_damaged',mode:'pulse',scenario:'pulse_to_hold_idle',locked:true,writes:0}
];
const phases=[0,1000,5000,25000,175000];
function must(x,msg){if(!x)throw Error(msg);}
function run(bin,args,env={}){
 const r=cp.spawnSync(bin,args,{encoding:'utf8',timeout:360000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 must(!r.error&&r.status===0, 'EXEC_'+path.basename(bin)+' '+r.status+' '+
  String(r.stderr||'').slice(-400)+' '+String(r.stdout||'').slice(-450));
 return r.stdout;
}
function fields(out,tag){
 const line=out.split(/\r?\n/).find(x=>x.startsWith(tag+' '));
 must(line,'MISSING_'+tag);
 return Object.fromEntries(line.slice(tag.length+1).split(' ').map(x=>x.split('=')));
}
function blob(data){return crypto.createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');}
function sha(data){return crypto.createHash('sha256').update(data).digest('hex');}
let temp;
try{
 must(process.argv.length===4,'USAGE: phase-gate pinned16.elf pinned8.elf');
 for(const [name,id] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  must(blob(fs.readFileSync(name))===id,'SOURCE_UNPINNED_'+name);
 const sim=process.env.PERPOMPA_SOFT36_NOMINAL_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===
  '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0','SIMAVR_UNPINNED');
 must(sha(fs.readFileSync(path.join(sim,'simavr','sim','avr_eeprom.c')))===
  'c999debe70f2383d322173520c581b13f2fad09970977ff3caff5112880711b5','EEPROM_OVERLAY_UNPINNED');
 const lib=path.join(sim,'simavr','obj-'+run('gcc',['-dumpmachine']).trim(),'libsimavr.a');
 must(fs.statSync(lib).size>100000,'SIMAVR_LIB_MISSING');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft37-'));
 const probe=path.join(temp,'probe'),maker=path.join(temp,'maker');
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 must(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),'PROBE_SELF_TEST');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const fixtures={};
 for(const [mode,extra] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const dir=path.join(temp,mode);fs.mkdirSync(dir);
  const out=run(maker,[dir,...extra]);
  must(out.includes('SOURCE_FIXTURES=38/38 MODEL_PASS'),'FIXTURE_MAKER');
  fixtures[mode]=new Map(out.split(/\r?\n/).filter(s=>s.startsWith('SOFT24_FIXTURE ')).
   map(s=>{const f=fields(s,'SOFT24_FIXTURE');return[`${f.hz}:${f.name}`,f];}));
 }
 let pass=0,locked=0,lockedPhases=0,negShort=0,negFresh=0,negNoFault=0,negDor=0,reboot=0;
 let qualified=0,overflows=0,eepeOverlap=0,twiOverlap=0,twiTimeouts=0,uartBusy=0;
 let txWhileStalled=0,rxWhileStalled=0;
 let minHeap=Infinity;
 for(let ci=0;ci<clocks.length;ci++){
  const c=clocks[ci],elf=path.resolve(process.argv[ci+2]);
  const flash=path.join(temp,c.hz+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',elf,flash]);
  const bytes=fs.readFileSync(flash);
  must(bytes.length===c.size&&sha(bytes)===c.sha,'FLASH_UNPINNED_'+c.hz);
  const symbols=run(process.env.PERPOMPA_AVR_NM||'avr-nm',['--defined-only',elf]).split(/\r?\n/);
  const a=name=>{
   const line=symbols.find(s=>s.trim().endsWith(' '+name));
   must(line,'NO_SYMBOL_'+name);
   return '0x'+(parseInt(line.trim().split(/\s+/)[0],16)&65535).toString(16);
  };
  const args=[flash,String(c.hz),'140000000',
   ...[13,16,18,19,24].map(n=>a('__vector_'+n)),a('__brkval'),a('__heap_start')];
  const ui=[a('lcd_init_ok'),null,a('menu_number_1'),a('in_menu'),a('in_action'),a('migrationBoot')];
  const env={
   PERPOMPA_SOFT31_PENDING_ADDR:a('remote_pulse_irq_pending'),
   PERPOMPA_SOFT31_STARTED_ADDR:a('remote_started'),PERPOMPA_SOFT31_RNG_ADDR:a('rng_running'),
   PERPOMPA_SOFT31_MODE_ADDR:a('remote_mode_seen'),PERPOMPA_SOFT31_MENU_TABLE_ADDR:a('menu'),
   PERPOMPA_SOFT24_RNG_ADDR:a('rng_running'),PERPOMPA_SOFT24_USB_ADDR:a('usb_start'),
   PERPOMPA_SOFT24_REMOTE_ADDR:a('remote_armed'),
   PERPOMPA_SOFT32_MILLIS_ADDR:a('timer0_millis'),PERPOMPA_SOFT32_TIMER0_WRAP:'1',
   PERPOMPA_SOFT34_START_MS:'100',PERPOMPA_SOFT34_COUNT:'5',
   PERPOMPA_SOFT34_PERIOD_MS:'95',PERPOMPA_SOFT34_WIDTH_MS:'40',
   PERPOMPA_SOFT34_STABLE_ADDR:a('remote_pulse_irq_stable'),
   PERPOMPA_SOFT34_OVERFLOW_ADDR:a('remote_pulse_irq_overflow'),
   PERPOMPA_SOFT34_LCD_PC:a('_Z10update_lcdv'),PERPOMPA_SOFT34_STOP_PC:a('twi_stop'),
   PERPOMPA_SOFT34_TIMEOUT_PC:a('twi_handleTimeout'),
   PERPOMPA_SOFT35_EEPE_US:'0',PERPOMPA_SOFT35_EEREAD_PC:a('eeprom_read_byte'),
   PERPOMPA_SOFT35_EEWRITE_PC:a('eeprom_write_r18'),PERPOMPA_SOFT36_NOMINAL:'1',
   ...(ci?{PERPOMPA_SOFT31_SLOW:'1'}:{})
  };
  function walk(item,{phase=0,uart=25000,span=500000,width=40,fault=true,
       fresh=false,dor=false,skipSave=false}={}){
   const fixture=fixtures[item.mode].get(c.hz+':'+item.fixture);
   must(fixture&&fixture.boot===(item.locked?'2':'0'),'FIXTURE_MISMATCH');
   const name=[c.hz,item.mode,item.fixture,phase,uart,width,fault,fresh,dor,skipSave].join('-');
   const out=path.join(temp,name+'.eep');
   const log=run(probe,[...args,'--soft31-encoder',ui[0],fixture.file,
     ...ui.slice(2),out],{...env,PERPOMPA_SOFT31_SCENARIO:item.scenario,
    PERPOMPA_SOFT37_PHASE_US:String(phase),PERPOMPA_SOFT37_SPAN_US:String(span),
    PERPOMPA_SOFT37_UART_US:String(uart),
    ...(fault?{}:{PERPOMPA_SOFT34_FAULT_LIMIT:'0'}),
    ...(fresh?{PERPOMPA_SOFT35_FRESH:'1',PERPOMPA_SOFT35_RETURN_HOME:'1'}:{}),
    ...(dor?{PERPOMPA_SOFT37_DOR_BURST:'1'}:{}),
    ...(skipSave?{PERPOMPA_SOFT31_SKIP_SAVE:'1'}:{}),
    PERPOMPA_SOFT34_WIDTH_MS:String(width)});
   return{v:fields(log,'SOFT31_ENCODER_RESULT'),q:fields(log,'SOFT34_PIN_RESULT'),
    e:fields(log,'SOFT35_EEPE_RESULT'),n:fields(log,'SOFT36_NOMINAL_RESULT'),
    p:fields(log,'SOFT37_PHASE_RESULT'),t:fields(log,'SOFT32_MENU_FAULT_RESULT'),
    s:fields(log,'SOFT06_RESULT'),out};
  }
  for(const item of cases){
   for(const phase of phases){
    const uart=phase===0?500:phase===1000?1500:
     phase===5000?5500:phase===25000?25000:85000;
    const x=walk(item,{phase,uart,span:500000-phase});
    const tag=`${c.hz}/${item.mode}/${item.fixture}/${phase}`;
    must(x.v.events==='90/90'&&x.v.save_seen==='1'&&
     x.v.started==='0'&&x.v.steps==='0'&&x.v.rng==='0'&&
     x.v.pending==='0'&&x.v.in_menu==='0'&&x.v.in_action==='0'&&
     x.q.low==='5'&&x.q.high==='5'&&x.q.qualified_low==='5'&&
     x.q.pending_final==='0'&&x.q.overflow_final==='0'&&
     x.q.started_seen==='0'&&x.e.stale_started==='0'&&
     x.t.wrap==='1'&&x.t.rollover_seen==='1'&&x.t.replay==='0'&&
     x.s.invalid_sp==='0'&&x.s.heap_collision==='0'&&
     Number(x.s.min_sim_heap_gap)>0,'UNSAFE_'+tag+' '+JSON.stringify(x));
    must(Number(x.n.windows)===item.writes&&
     (item.locked?x.n.wait_hits==='0':
      Number(x.n.wait_hits)>0&&Number(x.n.min_us)>=3300&&Number(x.n.max_us)<=3500)&&
     x.n.overflow_during_eepe==='0'&&x.p.overflow_eepe==='0',
     'EEPROM_WINDOW_'+tag+' '+JSON.stringify(x));
    if(!item.locked)must(Number(x.p.first_stop_us)>0&&
     Number(x.p.first_eepe_us)>Number(x.p.first_stop_us)&&
     Number(x.p.last_eepe_end_us)>=Number(x.p.first_eepe_us)&&
     Number(x.p.first_overflow_us)>Number(x.p.last_eepe_end_us),
     'PHASE_CAUSAL_ORDER_'+tag+' '+JSON.stringify(x.p));
    must(x.p.dor_seen==='0'&&x.p.dor_sent==='0'&&x.p.timeouts===x.q.timeouts&&
     (!Number(x.p.timeouts)||Number(x.p.timeout_min_us)>=1000&&
      Number(x.p.timeout_max_us)<=3000),
     'BAUD_OR_TWI_'+tag+' '+JSON.stringify(x));
    if(item.locked){
     must(x.q.overflow_seen==='0'&&x.v.eeprom_changed==='0','LOCKED_'+tag);
     lockedPhases++;
    }
    else must(x.q.overflow_seen==='1'&&x.q.max_pending==='3'&&
      Number(x.v.eeprom_changed)>0,'OVERFLOW_'+tag+' '+JSON.stringify(x));
    if(!phase){
     const rebootImage=path.join(temp,nameFor(tag)+'.reboot');
     const b=fields(run(probe,[...args,'--soft31-reboot',ui[0],
      x.out,...ui.slice(2),rebootImage],env),'SOFT31_REBOOT_RESULT');
     const expectedMode=item.locked?1:item.mode==='hold'?1:0;
     must(b.ready==='1'&&Number(b.boot)===(item.locked?2:0)&&
      Number(b.saved_mode)===expectedMode&&b.started==='0'&&b.rng==='0'&&
      b.in_action==='0'&&b.eeprom_changed==='0'&&
      fs.readFileSync(x.out).equals(fs.readFileSync(rebootImage)),
      'REBOOT_'+tag+' '+JSON.stringify(b));reboot++;
    }
    pass++;qualified+=Number(x.q.qualified_low);
    overflows+=Number(x.q.overflow_seen);
    twiTimeouts+=Number(x.p.timeouts);twiOverlap+=Number(x.p.eepe_stop_wait);
    eepeOverlap+=Number(x.p.eepe_twi_isr);uartBusy+=Number(x.p.uart_rx_eepe);
    txWhileStalled+=Number(x.p.uart_sent_while_fault);
    rxWhileStalled+=Number(x.p.rx_irq_while_fault);
    minHeap=Math.min(minHeap,Number(x.s.min_sim_heap_gap));
    console.log(`SOFT37_PHASE_PASS ${tag} WINDOWS=${x.n.windows} D5_OVERFLOW=${x.q.overflow_seen} `+
     `STOP_WAIT=${x.p.stop_wait} FIRST_STOP_US=${x.p.first_stop_us} `+
     `EEPE_BEGIN_US=${x.p.first_eepe_us} EEPE_END_US=${x.p.last_eepe_end_us} `+
     `OVERFLOW_US=${x.p.first_overflow_us} `+
     `FAULT_WAIT=${x.p.fault_wait} TWI_TIMEOUTS=${x.p.timeouts} `+
     `MIN_TIMEOUT_US=${x.p.timeout_min_us} `+
     `EEPE_TWI_STOP=${x.p.eepe_stop_wait} EEPE_TWI_ISR=${x.p.eepe_twi_isr} `+
     `RXC_EEPE=${x.p.uart_rx_eepe} UART_INPUT_IN_TWI=${x.p.uart_sent_while_fault} `+
     `RXC_IN_TWI=${x.p.rx_irq_while_fault} DOR=${x.p.dor_seen}`);
   }
   if(item.locked)locked++;
  }
  const item=cases[0];
  for(const [kind,opts] of [
   ['no-fault',{fault:false}],
   ['short',{width:20}],
   ['fresh',{fresh:true}],
   ['dor',{dor:true,uart:500}]]) {
   const x=walk(item,opts),tag=c.hz+'/'+kind;
   must(x.v.started==='0'||kind==='fresh','NEGATIVE_STARTED_'+tag);
   if(kind==='no-fault'){must(x.p.timeouts==='0'&&x.p.fault_wait==='0'&&
    x.q.overflow_seen==='1','NO_FAULT_'+tag);negNoFault++;}
   if(kind==='short'){must(x.q.qualified_low==='0'&&x.q.overflow_seen==='0',
    'SHORT_CONTACT_'+tag);negShort++;}
   if(kind==='fresh'){must(x.v.events==='122/122'&&x.v.menu==='0'&&
    x.e.stale_started==='0'&&x.e.fresh_low==='1'&&x.e.fresh_high==='1'&&
    x.e.fresh_started==='1'&&x.v.started==='1'&&x.v.rng==='1',
    'FRESH_REARM_'+tag);negFresh++;}
   if(kind==='dor'){must(x.p.dor_sent==='80'&&x.p.dor_seen==='1'&&
    x.v.steps==='0'&&x.q.pending_final==='0','DOR_STRESS_'+tag);negDor++;}
  }
 }
 must(pass===40&&locked===2&&lockedPhases===10&&reboot===8&&qualified===200&&
  negShort===2&&negFresh===2&&negNoFault===2&&negDor===2&&
  overflows===30&&twiTimeouts>0&&txWhileStalled>0&&minHeap>0,'MATRIX_INCOMPLETE');
 console.log(`SOFT37_PHASE_GATE=PASS MATRIX=${pass}/40 QUALIFIED_D5=${qualified} `+
  `LOCKED=${locked}/2 LOCKED_PHASES=${lockedPhases}/10 `+
  `REBOOT=${reboot}/8 SHORT=${negShort}/2 `+
  `FRESH=${negFresh}/2 NO_FAULT=${negNoFault}/2 DOR_NEGATIVE=${negDor}/2 `+
  `OVERFLOW=${overflows}/40 TWI_TIMEOUTS=${twiTimeouts} `+
  `TWI_STOP_WHILE_EEPE=${twiOverlap} TWI_ISR_WHILE_EEPE=${eepeOverlap} `+
  `UART_RX_WHILE_EEPE=${uartBusy} UART_INPUT_WHILE_TWI=${txWhileStalled} `+
  `RX_ISR_WHILE_TWI=${rxWhileStalled} MIN_MODEL_HEAP_GAP=${minHeap} `+
  'DOR_BURST_NOT_PHYSICAL_9600 PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT37_PHASE_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}
function nameFor(tag){return tag.replaceAll('/','-');}

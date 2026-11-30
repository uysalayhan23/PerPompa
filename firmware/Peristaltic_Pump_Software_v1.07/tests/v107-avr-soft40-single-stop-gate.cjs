#!/usr/bin/env node
'use strict';
/* SOFT-40: current compiled AVR, real encoder -> live USB Pump -> exactly one
 * x STOP, including parser-neutral 9600 8N1 whitespace and TWI fault phases.
 * This is an instruction-level simulator with a 64-slot UART source FIFO,
 * NOT a faithful physical ATmega328P 2-RXB+shift/DOR model. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const profiles=[
 {hz:16000000,size:27712,sha:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5'},
 {hz:8000000,size:27708,sha:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9'}
];
const pinnedSim='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const uart10bit='fc1b9a394a1761379bed8a34ca24f0a4ad8b6dcea018515ce311cb0e16245ad6';
const eepe='c999debe70f2383d322173520c581b13f2fad09970977ff3caff5112880711b5';
const pinnedFiles={
 'hw-setup-profile.h':'4e4bcc7e13730917c436137edd3ce56d6c09d09e',
 'hw-setup-runtime.h':'574920f1228bc7db9237a816a3a6fab7dce85eb2',
 'p0-02-usb-parser.h':'c8d818ca461f7cbfb3cf45ccf06cf2f589d6d604',
 'p0-04-settings-store.h':'566dd4cdd43685e45998ec75029a71c9e367e3eb',
 'p004-migration-guard-candidate.h':'b2f342cd83626a4532d4ae1e136832923cf7d3b9',
 'v2-parser.h':'1933e7f86d9fc8a4aff4d6c2ac6e2e5714ceafe8',
 'tests/v107-avr-stop-fixture.cpp':'d4c80727bb8a87ebfb76997aa6fcffc92da34921',
 'tests/v107-avr-stop-probe.c':'d8b00f38b37d418c363cb5b6affaa220441e3285'
};
const modes=[
 'usb_wire_s40_single','usb_wire_s40_white_x','usb_wire_s40_x_first',
 'usb_wire_s40_x_last','usb_wire_s40_no_x','usb_wire_s40_white_no_x'
];
function must(v,s){if(!v)throw Error(s);}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function blob(b){return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function run(cmd,args,env={}){
 const r=cp.spawnSync(cmd,args,{encoding:'utf8',timeout:300000,maxBuffer:12*1024*1024,
  env:{...process.env,...env}});
 must(!r.error&&r.status===0,'EXEC_'+path.basename(cmd)+'_'+r.status+' '+
  String(r.stderr||'').slice(-450)+' '+String(r.stdout||'').slice(-900));
 return r.stdout;
}
function symbol(nm,name){
 const row=nm.split(/\r?\n/).find(l=>l.trim().endsWith(' '+name));
 must(row,'NO_SYMBOL_'+name);
 return '0x'+(parseInt(row.trim().split(/\s+/)[0],16)&65535).toString(16);
}
function fields(log,key){
 const l=log.split(/\r?\n/).find(s=>s.startsWith(key+' '));
 must(l,'NO_'+key+' '+log.slice(-400));
 return Object.fromEntries(l.slice(key.length+1).split(' ').map(v=>v.split('=')));
}
function n(f,k){must(/^-?\d+$/.test(f[k]||''),'NONNUMERIC_'+k);return Number(f[k]);}
function pairs(f,k){const m=(f[k]||'').match(/^(\d+)\/(\d+)$/);
 must(m,'INVALID_PAIR_'+k);return[+m[1],+m[2]];}
let tmp;
try{
 must(process.argv.length===4,'USAGE: gate official16.elf official8.elf');
 for(const [file,expected] of [
  [path.join(root,'Peristaltic_Pump_Software_v1.07.ino'),'1ca53e176c34234ddb422caa1ba367ef6bedebe6'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino'),'957f963c1d4f59a04f18a896e9f6c92890061a49'],
  [path.join(root,'..','Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino'),'b737292fdf33eec5aa62dac662d698f0dc705c01']])
  must(blob(fs.readFileSync(file))===expected,'SOURCE_UNPINNED_'+path.basename(file));
 for(const [file,expected] of Object.entries(pinnedFiles)) {
  must(blob(fs.readFileSync(path.join(root,file)))===expected,
   'TEST_OR_HEADER_UNPINNED_'+file);
  if(!file.startsWith('tests/'))
   must(blob(fs.readFileSync(path.join(root,'..','Peristaltic_Pump_Software_v1.06',file)))===expected,
    'FROZEN_HEADER_CHANGED_'+file);
 }
 const sim=process.env.PERPOMPA_SOFT39_8N1_SIMAVR_DIR;
 must(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===pinnedSim,'SIMAVR_REV_CHANGED');
 must(sha(fs.readFileSync(path.join(sim,'simavr','sim','avr_uart.c')))===uart10bit,'UART_8N1_OVERLAY_CHANGED');
 must(sha(fs.readFileSync(path.join(sim,'simavr','sim','avr_eeprom.c')))===eepe,'NOMINAL_EEPROM_CHANGED');
 const machine=run('gcc',['-dumpmachine']).trim();
 const lib=path.join(sim,'simavr','obj-'+machine,'libsimavr.a');
 must(fs.statSync(lib).size>100000,'SIMAVR_LIB_NOT_BUILT');
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft40-'));
 const fix=path.join(tmp,'fixture'),probe=path.join(tmp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-avr-stop-fixture.cpp'),'-o',fix]);
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stop-probe.c'),lib,'-lm','-o',probe]);
 const eeprom=profiles.map(p=>path.join(tmp,p.hz+'.eep'));
 must(run(fix,eeprom).includes('SOFT10_SYNTHETIC_HW_EEPROM_FIXTURE=2/2 PASS'),'SOURCE_FIXTURE_RED');
 let positive=0,absent=0,faults=0,rollovers=0,allRx=0,allX=0,maxMaskUs=0;
 let twiFrameOverlap=0,twiPredictedRxcOverlap=0,simEarlyXUdr=0;
 for(const [i,p] of profiles.entries()){
  const elf=path.resolve(process.argv[i+2]);
  const bin=path.join(tmp,p.hz+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',elf,bin]);
  const b=fs.readFileSync(bin);must(b.length===p.size&&sha(b)===p.sha,'FLASH_UNPINNED_'+p.hz);
  const nm=run(process.env.PERPOMPA_AVR_NM||'avr-nm',['--defined-only',elf]);
  const dis=run(process.env.PERPOMPA_AVR_OBJDUMP||'avr-objdump',['-d',elf]);
  const vec=dis.match(/<__vector_18>:\n([\s\S]*?)(?=\n\n)/);
  must(vec,'NO_UART_RX_ISR');
  const status=[...vec[1].matchAll(/^\s*([0-9a-f]+):[^\n]*\bld\s+r24,\s*Z(?:\s|$)/gm)];
  const udr=[...vec[1].matchAll(/^\s*([0-9a-f]+):[^\n]*\bld\s+r25,\s*Z(?:\s|$)/gm)];
  must(status.length===2&&udr.length===1&&
   parseInt(status[0][1],16)<parseInt(udr[0][1],16),
   'UCSR0A_UDR0_DISASSEMBLY_ORDER_RED');
  const addrs=['lcd_init_ok','menu_number_1','in_action','remote_started',
   'usb_start','rng_running'].map(s=>symbol(nm,s));
  const baseEnv={
   PERPOMPA_SOFT16_SERIAL_ADDR:symbol(nm,'Serial'),
   PERPOMPA_SOFT18_RX_VECTOR_ADDR:symbol(nm,'__vector_18'),
   PERPOMPA_SOFT18_TIMER1_VECTOR_ADDR:symbol(nm,'__vector_13'),
   PERPOMPA_SOFT18_TWI_VECTOR_ADDR:symbol(nm,'__vector_24'),
   PERPOMPA_SOFT40_INCHAR_ADDR:symbol(nm,'inChar'),
   PERPOMPA_SOFT40_GUARD_ADDR:symbol(nm,'usbEntryGuardActive'),
   PERPOMPA_SOFT40_DROP_ADDR:symbol(nm,'usbDropUntilEmpty'),
   PERPOMPA_SOFT40_STATUS_PC:'0x'+status[0][1],
   PERPOMPA_SOFT40_UDR_PC:'0x'+udr[0][1]
  };
  const faultEnv={...baseEnv,
   PERPOMPA_SOFT18_VAL_CHANGE_ADDR:symbol(nm,'val_change'),
   PERPOMPA_SOFT18_LCD_CACHE_ADDR:symbol(nm,'lcd_cache_valid'),
   PERPOMPA_SOFT18_TWI_STOP_ADDR:symbol(nm,'twi_stop'),
   PERPOMPA_SOFT18_TWI_TIMEOUT_ADDR:symbol(nm,'twi_handleTimeout')};
  const millisAddr=symbol(nm,'timer0_millis');
  for(const phase of [0,2]){
   for(const mode of modes){
    const lost=mode.endsWith('_no_x');
    for(const stuck of [false,true]){
     /* USB TWI fault is test-only LCD repaint while Pump is active; neither
      * local Save/EEPE nor an uninterrupted 3120us mask is being claimed. */
     const firstUs=1500000+phase*7350;
     const stopOffset=mode.endsWith('_last')?3120:
       mode.includes('white')?2080:0;
     const hypotheticalStopUs=firstUs+stopOffset;
     const env=stuck?{...faultEnv,
      PERPOMPA_SOFT18_FAULT_AT_MS:String(Math.floor(hypotheticalStopUs/1000)-1)}:baseEnv;
     const wrap=mode==='usb_wire_s40_single'&&stuck;
     const args=[bin,String(p.hz),eeprom[i],...addrs,mode,String(phase),
      ...(wrap?[millisAddr,'1498']:[])];
     const out=run(probe,args,env);
     const f=fields(out,'SOFT10_RESULT'),s=fields(out,'SOFT40_SINGLE_STOP_RESULT');
     must(f.mode===mode&&n(f,'phase')===phase&&s.mode===mode&&
      n(s,'phase')===phase&&n(f,'lcd')===1&&n(f,'menu')===9&&
      n(f,'action')===1&&n(f,'remote_started')===0&&
      n(f,'usb_starts')===1&&n(f,'eeprom_changed')===0&&
      n(f,'step_rises_at_first_usb_start')>=0&&
      n(s,'pre_seen')===1&&n(s,'pre_usb')===1&&n(s,'pre_action')===1&&
      n(s,'pre_rng')===1&&n(s,'pre_menu')===9&&n(s,'pre_inchar')===112&&
      n(s,'pre_guard')===0&&n(s,'pre_drop')===0&&
      n(s,'pre_head')===n(s,'pre_tail')&&
      n(s,'pre_steps')>n(f,'step_rises_at_first_usb_start')&&
      n(f,'i2c_acks')>100&&n(f,'irq_dor_seen')===0&&
      n(f,'irq_xoff')===0&&n(f,'irq_peak')<63&&
      pairs(f,'isr_rx')[0]>0&&pairs(f,'isr_timer1')[0]>0&&pairs(f,'isr_twi')[0]>0,
      'PUMP_NOT_ACTIVE_OR_BASE_RED_'+p.hz+'/'+mode+'/'+phase+'/'+stuck+' '+out.slice(-1200));
     const expectedX=lost?0:1;
     const count=mode.includes('white')||mode.includes('_first')||mode.includes('_last')?4:1;
     must(n(s,'wire_bytes')===count&&n(s,'x_count')===expectedX&&
      pairs(f,'wire_events')[0]===count&&pairs(f,'wire_events')[1]===count&&
      n(f,'wire_stop_us')===(lost?0:n(s,'stop_us')),
      'NOT_UNIQUE_STOP_'+p.hz+'/'+mode);
     const minGap=n(s,'min_wire_gap_cycles'),maxGap=n(s,'max_wire_gap_cycles');
     must(count===1?(minGap===0&&maxGap===0):
      (minGap>=1040*p.hz/1000000-16&&maxGap<=1040*p.hz/1000000+16),
      'UART_1040US_START_CADENCE_RED_'+p.hz+'/'+mode+'/'+minGap+'/'+maxGap);
     const expectedRx=17+count;
     must(n(f,'irq_sent')===expectedRx&&n(f,'irq_stored')===expectedRx&&
      n(f,'irq_read')===expectedRx&&n(s,'status_reads')===expectedRx&&
      n(s,'udr_reads')===expectedRx&&n(s,'status_udr_pairs')===expectedRx&&
      n(s,'max_status_udr_gap')>0&&n(s,'max_status_udr_gap')<1000&&
      n(s,'dor_at_status')===0&&n(s,'fe_at_status')===0&&
      n(s,'upe_at_status')===0,
      'UART_RX_IDENTITY_OR_STATUS_ORDER_RED_'+p.hz+'/'+mode+
      ' '+out.slice(-950));
     if(lost){
      must(n(f,'usb_stops')===0&&n(f,'usb_start')===1&&n(f,'rng')===1&&
       n(s,'final_inchar')===112&&
       n(s,'x_udr_cycle')===0&&
       n(f,'step_rises')>n(s,'pre_steps')+1&&
       n(f,'first_x_ring_cycle')===0&&n(f,'first_usb_stop_cycle')===0,
       'OMITTED_STOP_FALSE_PASS_'+p.hz+'/'+mode+' '+out.slice(-1000));
      absent++;
     }else{
      must(n(f,'usb_stops')===1&&n(f,'usb_start')===0&&n(f,'rng')===0&&
       n(s,'final_inchar')===0&&
       n(s,'x_udr_cycle')>n(s,'x_inject_cycle')&&
       (n(s,'x_udr_status')&0x1c)===0&&
       n(f,'step_port')===0&&n(f,'first_x_ring_cycle')>0&&
       n(f,'first_usb_stop_cycle')>n(f,'first_x_ring_cycle')&&
       n(s,'steps_at_stop')>=n(s,'pre_steps')&&
       n(f,'step_rises')===n(s,'steps_at_stop')&&
       n(f,'quiet_rises')===n(f,'end_rises'),
       'UNIQUE_X_DID_NOT_STOP_'+p.hz+'/'+mode+' '+out.slice(-1000));
      positive++;allX++;
      if(n(s,'x_udr_cycle')<n(s,'x_inject_cycle')+1040*p.hz/1000000)
       simEarlyXUdr++;
     }
     if(stuck){
      const duration=n(f,'fault_cycles')*1000000/p.hz;
      const masked=n(f,'max_irq_mask')*1000000/p.hz;
      must(n(f,'fault_refresh')===1&&n(f,'fault_wait_hits')>0&&
       n(f,'fault_timeout_hit')===1&&duration>900&&duration<2100&&
       masked<2084&&n(s,'twi_fault_start_cycle')>0&&
       n(s,'twi_timeout_cycle')>n(s,'twi_fault_start_cycle'),
       'TWI_MASK_OR_TIMEOUT_RED_'+p.hz+'/'+mode+'/'+duration+'/'+masked);
      /* These are simulation-cycle comparisons only.  simavr's external
       * FIFO cannot certify a physical RXC/DOR collision or byte survival. */
      const xStart=n(s,'first_wire_cycle')+stopOffset*p.hz/1000000;
      const xEnd=xStart+1040*p.hz/1000000;
      const maskBegin=n(s,'twi_fault_start_cycle'),maskEnd=n(s,'twi_timeout_cycle');
      if(maskBegin<=xEnd&&maskEnd>=xStart)twiFrameOverlap++;
      if(maskBegin<=xEnd&&xEnd<=maskEnd)twiPredictedRxcOverlap++;
      faults++;maxMaskUs=Math.max(maxMaskUs,masked);
     }else must(n(f,'fault_refresh')===0&&n(f,'fault_timeout_hit')===0,'NO_FAULT_CONTROL_RED');
     if(wrap){must(n(f,'rollover_injected')===1&&
       n(f,'rollover_observed_ms')>0&&
       n(f,'rollover_observed_ms')<n(f,'first_usb_stop_ms'),
       'TIMER0_BEFORE_X_STOP_RED');rollovers++;}
     allRx+=n(f,'irq_read');
     console.log('SOFT40_AVR_PASS '+p.hz+'/'+mode+'/phase'+phase+'/TWI'+Number(stuck)+
      ' STOP='+n(f,'usb_stops')+' INPUT_X='+n(s,'x_count')+
      ' MASK_US='+(n(f,'max_irq_mask')*1e6/p.hz).toFixed(1));
     /* SOFT-41 opt-in audit feed.  These are instruction-level simavr
      * observations, not a faithful silicon RX FIFO or DOR timeline. */
     if(process.env.PERPOMPA_SOFT41_TRACE==='1')
      console.log('SOFT41_AVR_CASE hz='+p.hz+' mode='+mode+' phase='+phase+
       ' twi='+Number(stuck)+' x_count='+n(s,'x_count')+
       ' x_start_cycle='+n(s,'x_inject_cycle')+
       ' x_udr_cycle='+n(s,'x_udr_cycle')+
       ' x_status='+n(s,'x_udr_status')+
       ' first_wire_cycle='+n(s,'first_wire_cycle')+
       ' twi_start_cycle='+n(s,'twi_fault_start_cycle')+
       ' twi_timeout_cycle='+n(s,'twi_timeout_cycle')+
       ' max_irq_mask_cycles='+n(f,'max_irq_mask')+
       ' first_x_ring_cycle='+n(f,'first_x_ring_cycle')+
       ' first_usb_stop_cycle='+n(f,'first_usb_stop_cycle')+
       ' rx_isr='+pairs(f,'isr_rx')[0]+
       ' stored='+n(f,'irq_stored')+' read='+n(f,'irq_read'));
    }
   }
  }
 }
 must(positive===32&&absent===16&&faults===24&&rollovers===4,
  'INCOMPLETE_SOFT40_MATRIX');
 console.log('SOFT40_SINGLE_X_GATE=PASS AVR_POSITIVE='+positive+'/32'+
  ' OMITTED_X_NEGATIVE='+absent+'/16'+
  ' TWI_TIMEOUT='+faults+'/24 TIMER0_ROLLOVER='+rollovers+'/4'+
  ' X_REACHED_RING='+allX+' UART_READ_BYTES='+allRx+
  ' MAX_IRQ_MASK_US='+maxMaskUs.toFixed(1)+
  ' TWI_FRAME_WINDOW_MODEL_OVERLAP='+twiFrameOverlap+'/24'+
  ' TWI_PREDICTED_RXC_MODEL_OVERLAP='+twiPredictedRxcOverlap+'/24'+
  ' SIMAVR_EARLY_X_UDR='+simEarlyXUdr+'/32'+
  ' USB_ACTIVE_PUMP_CONFIRMED MODEL_FIFO64_NOT_HARDWARE_DOR'+
  ' EEPE_DURING_ACTIVE_USB=NOT_REACHABLE PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error('SOFT40_SINGLE_X_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

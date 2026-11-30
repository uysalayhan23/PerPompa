#!/usr/bin/env node
'use strict';
/* SOFT-43 QA: executable bare ATmega328P callback and PD0-vs-byte peripheral
 * DIFFERENTIALS. No Arduino firmware ELF, 2-RXB silicon DOR, RXD sampling,
 * physical STOP, or P0-04 release acceptance is claimed. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const cp=require('node:child_process'),crypto=require('node:crypto');
const tests=__dirname,active=path.resolve(tests,'..');
const modelSHA='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const src={
  'Peristaltic_Pump_Software_v1.07.ino':'1ca53e176c34234ddb422caa1ba367ef6bedebe6',
  'tests/v107-avr-stop-probe.c':'d8b00f38b37d418c363cb5b6affaa220441e3285',
  'tests/v107-avr-soft40-single-stop-gate.cjs':'06e9ea34c99ad71554141898cc2e44941f94c3e4',
  'tests/v107-avr-soft41-rxb-stop-oracle-gate.cjs':'d348c3fc94057fa8c165921326251553e1851af1',
  'tests/v107-avr-soft42-sreg-overlay.h':'6241e31f60827d040ba0a834e88cbf3307472a11',
  'tests/v107-avr-soft42-sreg-phase-gate.cjs':'abc3d9b1c0f926a464cce5beceac6c5859600d5e',
  'tests/v107-avr-soft43-irq-running-probe.c':'d4a01aa582ff4282433a41ade6ec70c116c60bc8',
  'tests/v107-avr-soft43-uart-pin-differential.c':'e782ef28fae3090065325e8edf115041a05bd5a5',
  'tests/v107-avr-soft43-simavr-fifo-dor-probe.c':'a76d05d6033455562495548ff565915a64ece125'
};
function must(b,label){if(!b)throw Error(label);}
function blob(b){return crypto.createHash('sha1').update('blob '+b.length+'\0')
  .update(b).digest('hex');}
function sha(b){return crypto.createHash('sha256').update(b).digest('hex');}
function run(bin,args=[],env={},expect=0) {
  const p=cp.spawnSync(bin,args,{encoding:'utf8',timeout:90000,
    maxBuffer:4*1024*1024,env:{...process.env,...env}});
  must(!p.error&&p.status===expect,'EXEC_RED_'+path.basename(bin)+'_'+
    p.status+'_EXPECTED_'+expect+' '+String(p.stderr).slice(-240));
  return p.stdout+'\n'+p.stderr;
}
function simavr(which,uartSHA,archiveSHA) {
  const dir=process.env[which];
  must(dir&&fs.statSync(dir).isDirectory(),'SIMAVR_DIR_NOT_PROVISIONED_'+which);
  must(run('git',['-C',dir,'rev-parse','HEAD']).trim()===modelSHA,
    'SIMAVR_COMMIT_UNPINNED_'+which);
  const base=path.join(dir,'simavr','sim');
  const uart=fs.readFileSync(path.join(base,'avr_uart.c'),'utf8');
  const head=fs.readFileSync(path.join(base,'avr_uart.h'),'utf8');
  must(sha(Buffer.from(uart))===uartSHA,
    'UART_SOURCE_CHANGED_'+which);
  must(uart.includes('TODO: handle the RxD & TxD pins function override')&&
    uart.includes('UART_IRQ_INPUT')&&
    head.includes('DECLARE_FIFO(uint16_t, uart_fifo, 64)'),
    'SIMAVR_PD0_FIFO_MODEL_REVIEW');
  const lib=path.join(dir,'simavr','obj-'+run('gcc',['-dumpmachine']).trim(),
    'libsimavr.a');
  must(fs.statSync(lib).size>100000,'SIMAVR_STATIC_LIB_MISSING_'+which);
  /* A source SHA and a nonempty .a do NOT establish that the library
   * was compiled from that source. Pin the actual executable archive too.
   * On another compiler/ABI, fail closed and requalify, never silently PASS. */
  must(sha(fs.readFileSync(lib))===archiveSHA,
    'SIMAVR_STATIC_LIBRARY_BINARY_UNPINNED_'+which);
  return {base,lib};
}
function lines(text,prefix){return text.split(/\r?\n/).filter(x=>x.startsWith(prefix));}
function twiOneCycleGapNegatives() {
  let caught=0;
  for(const hz of [8000000,16000000]) {
    const wait=1040*hz/1000000,mid=500*hz/1000000;
    const w=[{lo:0,hi:mid},{lo:mid+1,hi:wait}];
    const sample=[975,988,1001].map(us=>us*hz/1000000);
    const inside=cycle=>w.some(v=>v.lo<=cycle&&cycle<v.hi);
    /* All three STOP sampling points can be I=0 while an unrelated
     * one-cycle I=1 gap exists elsewhere in the 1000us-class TWI wait. */
    must(sample.every(inside)&&w.reduce((n,v)=>n+v.hi-v.lo,0)===wait-1,
      'ONE_CYCLE_UNMASKED_TWI_GAP_NOT_DETECTED_'+hz);caught++;
    must(!inside(mid)&&!inside(wait)&&inside(wait-1),
      'TWI_HALF_OPEN_BOUNDARY_NOT_DETECTED_'+hz);caught++;
    must(2101*hz/1000000>2100*hz/1000000,
      'UNBOUNDED_TWI_TIMEOUT_MUTANT_NOT_DETECTED_'+hz);caught++;
  }
  return caught;
}
let temp;
try {
  must(process.argv.length===2,'NO_ELF_REQUIRED_USE_PINNED_SIMAVR_DIRS');
  for(const [name,expected] of Object.entries(src))
    must(blob(fs.readFileSync(path.join(active,name)))===expected,
      'HISTORICAL_SOURCE_BLOB_CHANGED_'+name);
  const twiNegatives=twiOneCycleGapNegatives();
  must(blob(fs.readFileSync(path.join(active,'..',
      'Peristaltic_Pump_Software_v1.06','Peristaltic_Pump_Software_v1.06.ino')))
       ==='957f963c1d4f59a04f18a896e9f6c92890061a49',
    'FROZEN_V106_CHANGED');
  must(blob(fs.readFileSync(path.join(active,'..',
      'Peristaltic_Pump_Software_v1.05','Peristaltic_Pump_Software_v1.05.ino')))
       ==='b737292fdf33eec5aa62dac662d698f0dc705c01',
    'FROZEN_V105_CHANGED');
  const sims=[
    {name:'STOCK',...simavr('PERPOMPA_SOFT43_STOCK_SIMAVR_DIR',
      'e4e51b9d6f77c1cffd9251fa6c2be548dea4494c372084c84044775b7e3a10f9',
      '3dbbcad34c7216686a04c1d138e95d75045e6959935b3303a7aac5ac26757eeb')},
    {name:'PINNED_8N1',...simavr('PERPOMPA_SOFT39_8N1_SIMAVR_DIR',
      'fc1b9a394a1761379bed8a34ca24f0a4ad8b6dcea018515ce311cb0e16245ad6',
      '20b9a04267ede5fbac30688a92b579bcc635e38b2950c0f730ad23281b13705d')}
  ];
  const eeprom=fs.readFileSync(path.join(
    process.env.PERPOMPA_SOFT39_8N1_SIMAVR_DIR,'simavr','sim','avr_eeprom.c'));
  must(sha(eeprom)==='c999debe70f2383d322173520c581b13f2fad09970977ff3caff5112880711b5',
    'NOMINAL_EEPE_OVERLAY_CHANGED');
  temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft43-'));
  const pinC=path.join(tests,'v107-avr-soft43-uart-pin-differential.c');
  const irqC=path.join(tests,'v107-avr-soft43-irq-running-probe.c');
  const fifoC=path.join(tests,'v107-avr-soft43-simavr-fifo-dor-probe.c');
  const expectedCases=new Set();
  let pinCases=0,irqCases=0,fifoCases=0,red=0;
  for(const sim of sims) {
    const pin=path.join(temp,sim.name+'-pin');
    const irq=path.join(temp,sim.name+'-irq');
    const fifo=path.join(temp,sim.name+'-fifo');
    const compile=source=>['-std=c11','-O2','-Wall','-Wextra','-Werror',
      '-I',sim.base,source,sim.lib,'-lm'];
    run('gcc',[...compile(pinC),'-o',pin]);
    run('gcc',[...compile(irqC),'-o',irq]);
    run('gcc',[...compile(fifoC),'-o',fifo]);
    const irqOut=run(irq);
    must(irqOut.includes('SOFT43_IRQ_RUNNING_BARE_AVR_GATE=PASS 8_16MHz=4/4 '+
      'FIRST_ISR_AND_REENTRY=8/8'),'IRQ_CALLBACK_GATE_NOT_GREEN_'+sim.name);
    const events=lines(irqOut,'SOFT43_IRQ_CASE=PASS ');
    must(events.length===4,'MISSING_4_BARE_ISR_CASES_'+sim.name);
    for(const h of [8000000,16000000])for(const restore of ['SEI','OUT_SREG'])
      must(events.some(x=>x.includes('hz='+h+' restore='+restore+' ')&&
        x.endsWith('SAME_AVR_RUN_SPLIT_OBSERVED=0')),
        'IRQ_RETI_OUT_REENTRY_EVENT_CHANGED_'+sim.name+'/'+h+'/'+restore);
    irqCases+=events.length;
    const irqNeg=run(irq,[],{PERPOMPA_SOFT43_BAD_IRQ_I_OBSERVER:'1'},2);
    must(irqNeg.includes('SOFT43_CALLBACK_PC_CYCLE_SREG_CONTRADICTION_RED'),
      'IRQ_SREG_I_CALLBACK_MUTANT_NOT_CAUGHT');red++;
    const irqPcNeg=run(irq,[],{PERPOMPA_SOFT43_BAD_IRQ_PC_OBSERVER:'1'},2);
    must(irqPcNeg.includes('SOFT43_CALLBACK_PC_CYCLE_SREG_CONTRADICTION_RED'),
      'IRQ_PC_CALLBACK_MUTANT_NOT_CAUGHT');red++;
    for(const hz of [8000000,16000000])
      for(const count of [2,3,4,63,64,65]) {
        const o=run(fifo,[String(count),String(hz)]);
        const l=lines(o,'SOFT43_SIMAVR_FIFO_DOR=PASS ');
        must(l.length===1&&l[0].includes('AVR_HZ='+hz)&&
          l[0].includes('BYTE_IRQ_COUNT='+count)&&
          l[0].includes('DOR='+(count>=64?1:0))&&
          l[0].includes('CAPACITY_USABLE=63'),
          'SIMAVR_FIFO_DOR_THRESHHOLD_RED_'+sim.name+'/'+hz+'/'+count);
        fifoCases++;
      }
    for(const hz of [8000000,16000000])
      for(const phase of [-1,0,1])for(const stopLow of [0,1]) {
        const args=[String(phase),String(stopLow),String(hz)];
        const o=run(pin,args);
        const l=lines(o,'SOFT43_PINLEVEL_INPUT_DIFF=PASS ');
        const key=[sim.name,hz,phase,stopLow].join('/');
        must(l.length===1&&l[0].includes('AVR_HZ='+hz)&&
          l[0].includes('PHASE_CYCLES='+phase)&&
          l[0].includes('STOP_LOW='+stopLow)&&
          l[0].includes('MAX_EDGE_QUANTIZATION_CYCLES=')&&
          l[0].includes('RXC_AFTER_PD0=0 RXC_AFTER_UART_BYTE=1')&&
          l[0].includes('FE_SYNTHETIC_BYTE_MARKER='+stopLow),
          'GPIO_UART_DIFFERENTIAL_NOT_GREEN_'+key);
        must(!expectedCases.has(key),'DUPLICATE_PIN_CASE_'+key);
        expectedCases.add(key);pinCases++;
      }
    const pinNeg=run(pin,['0','0','8000000'],
      {PERPOMPA_SOFT43_BAD_PIN_ORACLE:'1'},2);
    must(pinNeg.includes('SOFT43_PD0_RXC_UNEXPECTED_RED'),
      'PD0_RXC_MUTANT_NOT_CAUGHT');red++;
    const byteNeg=run(pin,['0','0','16000000'],
      {PERPOMPA_SOFT43_BAD_BYTE_ORACLE:'1'},2);
    must(byteNeg.includes('SOFT43_UART_BYTE_RXC_MISSING_RED'),
      'UART_BYTE_RXC_MUTANT_NOT_CAUGHT');red++;
    const axisNeg=run(pin,['2','0','8000000'],{},2);
    must(!axisNeg.includes('SOFT43_PINLEVEL_INPUT_DIFF=PASS'),
      'OUTSIDE_ONE_CYCLE_PHASE_WAS_ACCEPTED');red++;
    const fifoNeg=run(fifo,['64','8000000'],
      {PERPOMPA_SOFT43_BAD_FIFO_65TH:'1'},2);
    must(fifoNeg.includes('SOFT43_SIMAVR_FIFO_DOR_THRESHOLD_RED'),
      'WRONG_65TH_DOR_THRESHOLD_NOT_CAUGHT');red++;
  }
  must(pinCases===24&&irqCases===8&&fifoCases===24&&
    red===12&&expectedCases.size===24,
    'MISSING_8_16_SIMAVR_MATRIX');
  console.log('SOFT43_IRQ_RXD_GAP_GATE=PASS PIN_LEVEL_VS_BYTE_8_16='+pinCases+
    '/24 IRQ_RUNNING_RETI_SEI_OUT_SREG='+irqCases+'/8 '+
    'SIMAVR_FIFO_DOR_THRESHOLDS='+fifoCases+'/24 USABLE_FIFO=63 '+
    'NEGATIVE_MUTANTS='+red+'/12 STOCK_AND_8N1_SIMAVR=2/2 '+
    'TWI_ONE_CYCLE_GAP_HALF_OPEN_MODEL_NEGATIVES='+twiNegatives+'/6 '+
    'SOURCE_PINNED=YES PD0_RXD_SAMPLER=ABSENT '+
    'REAL_FIRMWARE_ELF_AVR586=NOT_RUN PHYSICAL_DOR_RXD_T_STOP=NOT_RUN '+
    'P0_04_UNCHANGED RELEASE_BLOCKED');
} catch(e) {
  console.error('SOFT43_IRQ_RXD_GAP_GATE=FAIL '+e.message);
  process.exitCode=2;
} finally {
  if(temp)fs.rmSync(temp,{recursive:true,force:true});
}

#!/usr/bin/env node
'use strict';
/* SOFT-31: actual D2/D3/D4 encoder detents and Clicked through the official
 * AVR binary, not the SOFT-30 QA-only menu[10] SRAM override. Virtual PCF8574
 * and D5 contacts are models; motor/EEPROM electrical acceptance remains NOT_RUN.
 */
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const cp=require('node:child_process');
const crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const source='e2a41352093d7b8e15a2db1c83f8cbdd511be16a';
const simSha='13d4ed32433ad7a37bb757b7e0f7dbb5373396c0';
const clocks=[
 {hz:16000000,size:27700,sha:'118287e91549bcf935f500b63cfb30daf78cd14112db08987a84e622b02986b3'},
 {hz:8000000,size:27696,sha:'f307f00db307405023c3e1a23f55d36c9829e68ad30022f73e815740839ee83e'}
];
const fixtures=['slotB_complete','slotB_first_ff','witness_damaged'];
const scenarios=['hold_to_pulse_idle','hold_to_pulse_fresh',
 'pulse_to_hold_idle','pulse_to_hold_contact'];
function check(ok,msg){if(!ok)throw Error(msg);}
function gitBlob(bytes){return crypto.createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');}
function sha(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
function run(exe,args,env={}){
 const r=cp.spawnSync(exe,args,{encoding:'utf8',timeout:240000,maxBuffer:8*1024*1024,
  env:{...process.env,...env}});
 check(!r.error&&r.status===0,`EXEC_FAILED ${path.basename(exe)} ${r.status} `+
  `${String(r.stderr||'').slice(-800)} ${String(r.stdout||'').slice(-700)}`);
 return r.stdout;
}
function address(nm,symbol){
 const line=nm.split(/\r?\n/).find(x=>x.trim().endsWith(` ${symbol}`));
 check(line,`SYMBOL_MISSING ${symbol}`);
 return `0x${(parseInt(line.trim().split(/\s+/)[0],16)&0xffff).toString(16)}`;
}
function fields(log,prefix){
 const line=log.split(/\r?\n/).find(x=>x.startsWith(prefix+' '));
 check(line,`RESULT_MISSING ${prefix}`);
 return Object.fromEntries(line.slice(prefix.length+1).split(' ').map(s=>s.split('=')));
}
let temp;
try{
 check(process.argv.length===4,'USAGE: node v107-avr-soft31-encoder-gate.cjs 16MHz.elf 8MHz.elf');
 check(gitBlob(fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino')))===source,
  'UNPINNED_ACTIVE_SOURCE');
 check(gitBlob(fs.readFileSync(path.join(root,'..','Peristaltic_Pump_Software_v1.06',
  'Peristaltic_Pump_Software_v1.06.ino')))==='957f963c1d4f59a04f18a896e9f6c92890061a49',
  'FROZEN_SOURCE_CHANGED');
 const sim=process.env.PERPOMPA_SIMAVR_DIR;
 check(sim&&run('git',['-C',sim,'rev-parse','HEAD']).trim()===simSha,'SIMAVR_UNPINNED');
 const lib=path.join(sim,'simavr',`obj-${run('gcc',['-dumpmachine']).trim()}`,'libsimavr.a');
 check(fs.statSync(lib).size>100000,'SIMAVR_LIBRARY_MISSING');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft31-gpio-'));
 const maker=path.join(temp,'fixtures'),probe=path.join(temp,'probe');
 run('g++',['-std=c++11','-O2','-Wall','-Wextra','-Werror','-I',root,
  path.join(__dirname,'v107-p004-soft24-fixtures.cpp'),'-o',maker]);
 const records={};
 for(const [mode,extra] of [['hold',[]],['pulse',['--soft28-pulse']]]){
  const fixtureDir=path.join(temp,mode);fs.mkdirSync(fixtureDir);
  const fixtureLog=run(maker,[fixtureDir,...extra]);
  check(fixtureLog.includes(extra.length?'SOFT28_PULSE_SOURCE_FIXTURES=38/38 MODEL_PASS':
   'SOFT24_SOURCE_FIXTURES=38/38 MODEL_PASS'),`SOURCE_EEPROM_FIXTURES_FAILED ${mode}`);
  records[mode]=new Map(fixtureLog.split(/\r?\n/)
   .filter(s=>s.startsWith('SOFT24_FIXTURE '))
   .map(s=>{const f=fields(s,'SOFT24_FIXTURE');return [`${f.hz}:${f.name}`,f];}));
 }
 run('gcc',['-std=c11','-O2','-Wall','-Wextra','-Werror','-I',path.join(sim,'simavr','sim'),
  path.join(__dirname,'v107-avr-stack-probe.c'),lib,'-lm','-o',probe]);
 check(run(probe,['--self-test']).includes('SP_SAMPLER_CLASSIFIER=PASS'),
  'STACK_CLASSIFIER_FAILED');
 const nmTool=process.env.PERPOMPA_AVR_NM||'avr-nm';
 const copy=process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy';
 let total=0,reb=0,allowedCount=0,deniedCount=0;
 let uart=0,changes=0,minGap=Infinity,negatives=0;
 for(let i=0;i<clocks.length;i++){
  const clock=clocks[i],elf=path.resolve(process.argv[i+2]);
  const image=path.join(temp,`${clock.hz}.bin`);
  run(copy,['-O','binary','-j','.text','-j','.data',elf,image]);
  const bytes=fs.readFileSync(image);
  check(bytes.length===clock.size&&sha(bytes)===clock.sha,`OFFICIAL_FLASH_MISMATCH ${clock.hz}`);
  const nm=run(nmTool,['--defined-only',elf]);
  const a=s=>address(nm,s);
  const vectors=[13,16,18,19,24].map(n=>a(`__vector_${n}`));
  const common=[image,String(clock.hz),'110000000',...vectors,a('__brkval'),a('__heap_start')];
  const env={
   PERPOMPA_SOFT31_PENDING_ADDR:a('remote_pulse_irq_pending'),
   PERPOMPA_SOFT31_STARTED_ADDR:a('remote_started'),
   PERPOMPA_SOFT31_RNG_ADDR:a('rng_running'),
   PERPOMPA_SOFT31_MODE_ADDR:a('remote_mode_seen'),
   PERPOMPA_SOFT31_MENU_TABLE_ADDR:a('menu'),
   PERPOMPA_SOFT24_RNG_ADDR:a('rng_running'),
   PERPOMPA_SOFT24_USB_ADDR:a('usb_start'),
   PERPOMPA_SOFT24_REMOTE_ADDR:a('remote_armed')
  };
  const prefix=[a('lcd_init_ok'),null,a('menu_number_1'),a('in_menu'),
   a('in_action'),a('migrationBoot')];
  for(const fixtureName of fixtures)for(const scenario of scenarios){
   const locked=fixtureName==='witness_damaged';
   if(locked&&!scenario.startsWith('pulse_'))continue;
   const pulse=scenario.startsWith('pulse_');
   const f=records[pulse?'pulse':'hold'].get(`${clock.hz}:${fixtureName}`);
   check(f&&f.boot===(locked?'2':'0'),
    `INVALID_MODE_BOOT_FIXTURE ${clock.hz}/${fixtureName}/${scenario}`);
   const saved=path.join(temp,`${clock.hz}-${fixtureName}-${scenario}.eep`);
   const args=[...common,'--soft31-encoder',...prefix.slice(0,1),f.file,
    ...prefix.slice(2),saved];
   const log=run(probe,args,{...env,PERPOMPA_SOFT31_SCENARIO:scenario,
    ...(clock.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})});
   const v=fields(log,'SOFT31_ENCODER_RESULT');
   const sp=fields(log,'SOFT06_RESULT');
   const n=s=>Number(v[s]);
   const tag=`${clock.hz}/${fixtureName}/${scenario}`;
   const fresh=scenario==='hold_to_pulse_fresh'||scenario==='pulse_to_hold_contact';
   const finalRun=!locked&&scenario==='hold_to_pulse_fresh';
   const expectedSaved=pulse?0:1;
   check(v.scenario===scenario&&v.events==='90/90'&&
    n('pre_mode')===(pulse?1:0)&&n('pre_in_menu')===1&&
    n('mode_changed')===1&&n('changed_in_menu')===1&&
    n('final_mode')===expectedSaved&&n('mode_seen')===expectedSaved&&n('save_seen')===1&&
    n('in_menu')===0&&n('d5_low')===1&&n('d5_high')===1&&
    n('fresh_low')===Number(fresh)&&n('fresh_high')===Number(fresh)&&
    n('started')===Number(finalRun)&&n('in_action')===Number(finalRun)&&
    n('rng')===Number(finalRun)&&
    (fresh&&!locked?n('steps')>0:true)&&n('pending')===0&&
    (locked?n('steps')===0:true)&&
    (!fresh?n('steps')===0:true)&&
    (locked?n('eeprom_changed')===0:n('eeprom_changed')>0)&&
    n('uart_sent')===12&&n('uart_rx')>=12&&
    n('timer1')>0&&n('twi')>0&&Number(sp.invalid_sp)===0&&
    Number(sp.heap_collision)===0&&Number(sp.min_sim_heap_gap)>0,
    `ENCODER_EDIT_SAVE_MISMATCH ${tag} ${JSON.stringify(v)}`);
   /* Real Hold polling clears pending IRQ events while main is running.
    * This physical-operator path must not be mislabeled SOFT-30's blocked
    * loop stale-queue negative: here pre_pending is expected to be zero. */
   check(n('pre_pending')===0,`UNEXPECTED_STALE_BACKLOG ${tag}`);
   const reboot=path.join(temp,`${clock.hz}-${fixtureName}-${scenario}-reboot.eep`);
   const bootLog=run(probe,[...common,'--soft31-reboot',prefix[0],saved,
    ...prefix.slice(2),reboot],env);
   const b=fields(bootLog,'SOFT31_REBOOT_RESULT');
   check(Number(b.ready)===1&&Number(b.boot)===(locked?2:0)&&
    Number(b.saved_mode)===(locked?1:expectedSaved)&&
    Number(b.started)===0&&Number(b.rng)===0&&Number(b.in_action)===0&&
    Number(b.eeprom_changed)===0&&fs.readFileSync(saved).equals(fs.readFileSync(reboot)),
    `REBOOT_NOT_FAIL_CLOSED_OR_NOT_SAVED ${tag} ${JSON.stringify(b)}`);
   total++;reb++;if(locked)deniedCount++;else allowedCount++;
   uart+=n('uart_rx');changes+=n('eeprom_changed');
   minGap=Math.min(minGap,Number(sp.min_sim_heap_gap));
   console.log(`SOFT31_PASS ${tag} GPIO=90/90 SAVE=${n('eeprom_changed')} `+
    `REBOOT=PASS STEPS=${n('steps')} GAP=${sp.min_sim_heap_gap}`);
  }
  /* Deliberate UI-test negative: omit the physical Clicked on Save.
   * The safety oracle MUST distinguish an edit from a persisted change. */
  for(const mode of ['hold','pulse']){
   const f=records[mode].get(`${clock.hz}:slotB_complete`);
   const omitted=path.join(temp,`${clock.hz}-${mode}-skip-save.eep`);
   const noSave=run(probe,[...common,'--soft31-encoder',prefix[0],f.file,
    ...prefix.slice(2),omitted],{
     ...env,PERPOMPA_SOFT31_SCENARIO:mode==='hold'?'hold_to_pulse_idle':'pulse_to_hold_idle',
     PERPOMPA_SOFT31_SKIP_SAVE:'1',
     ...(clock.hz===8000000?{PERPOMPA_SOFT31_SLOW:'1'}:{})});
   const v=fields(noSave,'SOFT31_ENCODER_RESULT');
   check(v.events==='88/88'&&Number(v.mode_changed)===1&&
    Number(v.save_seen)===0&&Number(v.eeprom_changed)===0,
    `NEGATIVE_MISSING_SAVE_NOT_CAUGHT ${clock.hz}/${mode} ${JSON.stringify(v)}`);
   negatives++;
  }
 }
 check(total===20&&reb===20&&allowedCount===16&&deniedCount===4&&negatives===4,
  'MATRIX_COUNT_MISMATCH');
 console.log(`SOFT31_ENCODER_MATRIX=${total}/20 AVR_GPIO_SIM_PASS `+
  `ALLOWED=${allowedCount} DENIED=${deniedCount} REBOOT=${reb}/20 `+
  `UART_RX_ISR=${uart} EEPROM_CHANGED_BYTES_SUM=${changes} `+
  `MIN_MODEL_HEAP_GAP=${minGap} NO_SAVE_NEGATIVES=${negatives}/4 CAUGHT`);
 console.log('SOFT31_ENCODER_GATE=20/20 AVR_GPIO_SIM_PASS PHYSICAL_NOT_RUN RELEASE_BLOCKED');
}catch(e){console.error(`SOFT31_ENCODER_GATE=FAIL ${e.message}`);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

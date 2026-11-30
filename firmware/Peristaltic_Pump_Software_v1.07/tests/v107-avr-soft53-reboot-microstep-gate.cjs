#!/usr/bin/env node
'use strict';
/* QA-only SHA-pinned SOFT47 short reboot fixture microstep observer.
 * It measures the distinct 100ms reboot path; source800 remains NOT_RUN here,
 * even while SOFT51's 18 operator return traces reach source800. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const prior=path.join(__dirname,'v107-avr-soft47-atomic-path-gate.cjs');
const oldHeader=path.join(__dirname,'v107-avr-soft47-atomic-overlay.h');
const header=path.join(__dirname,'v107-avr-soft53-reboot-microstep.h');
const pins={prior:'80ae211817a3fec6a880f4b71475d63fe828b908',
 oldHeader:'a216b2689d285915fd666c50c9724bf7092f5a50',
 header:'40595ea0dd6676ab5af4628d272bc4ea99b60858'};
const must=(b,s)=>{if(!b)throw Error(s);};
function blob(f){const b=fs.readFileSync(f);
 return crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');}
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const file=path.resolve(process.argv[1]),code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,file,...process.argv.slice(2)];
const mod=new Module(file);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));
mod._compile(code,file);
`;
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT53_REBOOT '));
 must(rows.length===8,'REBOOT_TRACE_COUNT_RED_'+rows.length);
 const sums={runs:8,entries:0,exits:0,any:0,end:0,begin:0,inside:0,
  multi:0,exitEntry:0,maskEvents:0,paths:[0,0,0,0],
  restored:[0,0,0,0],tail:0};
 for(const row of rows){
  const f=Object.fromEntries(row.slice('SOFT53_REBOOT '.length).split(' ').map(x=>x.split('=')));
  const n=k=>{must(/^\d+$/.test(f[k]||''),'FIELD_RED_'+k);return Number(f[k]);};
  const tuple=(k,n,delim='/')=>{
   const a=(f[k]||'').split(delim).map(Number);
   must(a.length===n&&a.every(Number.isSafeInteger),'TUPLE_RED_'+k);return a;};
  must(n('hz')===16000000||n('hz')===8000000,'CPU_PROFILE_RED');
  const [e,x,a]=tuple('callback',3),[end,begin,inside]=tuple('endpoints',3);
  must(e===x&&a===e+x&&e>0,'REBOOT_GLOBAL_PER_VECTOR_RED');
  must(end===e&&begin===x&&inside===0,'REBOOT_AVR_RUN_ENDPOINT_RED');
  const [pcEntry,cycleEntry,pcExit,cycleExit]=tuple('samples',4);
  const [iEntry,iExit]=tuple('si',2);
  must(pcEntry>0&&pcEntry<30720&&pcExit>0&&pcExit<30720&&
   cycleEntry>0&&cycleExit>0&&iEntry===0&&iExit===1,
   'REBOOT_CALLBACK_PC_CYCLE_I_RED');
  const op=tuple('opcode',5);
  must(op[0]>=x&&op[1]>0&&op[2]>0&&op[3]>0&&op[4]>0,
   'REBOOT_ACTUAL_OPCODE_RED');
  const paths=tuple('paths',4,','),restored=tuple('restored',4,',');
  must(paths[1]===0&&restored[1]===0,'REBOOT_800_NOT_RUN_RED');
  must(paths.every((v,k)=>v>=restored[k]),'ATOMIC_RESTORE_COUNT_RED');
  must(n('bad')===0&&n('multi')===0&&n('exit_entry')===0,
   'REBOOT_CALLBACK_REVIEW_RED');
  for(let k=0;k<4;k++){sums.paths[k]+=paths[k];sums.restored[k]+=restored[k];}
  sums.entries+=e;sums.exits+=x;sums.any+=a;
  sums.end+=end;sums.begin+=begin;sums.inside+=inside;
  sums.multi+=n('multi');sums.exitEntry+=n('exit_entry');
  sums.maskEvents+=n('mask_events');sums.tail+=n('tail');
 }
 must(sums.paths[0]===20250&&sums.paths[1]===0&&
  sums.paths[2]===16050&&sums.paths[3]===4194,
  'REBOOT_FOUR_ATOMIC_PATHS_RED');
 must(sums.restored[0]===20248&&sums.restored[1]===0&&
  sums.restored[2]===16050&&sums.restored[3]===4194&&
  sums.tail===2,'REBOOT_336_RIGHT_CENSOR_REVIEW_RED');
 return sums;
}
let tmp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 for(const [f,sha]of [[prior,pins.prior],[oldHeader,pins.oldHeader],
  [header,pins.header]])must(blob(f)===sha,'PIN_RED_'+path.basename(f));
 let code=fs.readFileSync(prior,'utf8');
 const marker=" const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);";
 must(code.split(marker).length===2,'REBOOT_INJECTION_ANCHOR_RED');
 const at=code.indexOf(marker);
 code=code.slice(0,at)+String.raw`
 instr=replaceOnce(instr,'#include '+JSON.stringify(overlay),
  '#include '+JSON.stringify(overlay)+'\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT53_REBOOT_HEADER),
  'S53R_INCLUDE');
 instr=replaceOnce(instr,'S47 s47={0};s47_init(&s47,avr);',
  'S47 s47={0};s47_init(&s47,avr);S53R s53r={0};s53r_init(&s53r,avr);',
  'S53R_INIT');
 instr=replaceOnce(instr,'s47_before(&s47,avr);avr_run(avr);s47_after(&s47,avr);',
  's53r_before(&s53r,avr);s47_before(&s47,avr);avr_run(avr);'+
  's47_after(&s47,avr);s53r_after(&s53r,&s47,avr);','S53R_STEP');
 if(!instr.includes('s47_emit(&s47);avr_terminate(avr);'))throw Error('S53R_EMIT_ANCHOR');
 instr=instr.replaceAll('s47_emit(&s47);avr_terminate(avr);',
  's53r_emit(&s53r,&s47);s47_emit(&s47);avr_terminate(avr);');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);`+
  code.slice(at+marker.length);
 tmp=fs.mkdtempSync(path.join(os.tmpdir(),'perpompa-soft53-reboot-'));
 const log=path.join(tmp,'reboot.log');
 const result=cp.spawnSync(process.execPath,['-e',bootstrap,prior,...process.argv.slice(2)],{
  input:code,encoding:'utf8',timeout:900000,maxBuffer:10*1024*1024,
  env:{...process.env,PERPOMPA_SOFT53_REBOOT_HEADER:header,
   PERPOMPA_SOFT53_REBOOT_LOG:log}});
 must(!result.error&&result.status===0,'HISTORICAL_REBOOT_FIXTURE_RED '+
  result.status+' '+String(result.stderr).slice(-1900));
 must(result.stdout.includes('SOFT47_REAL_ATOMIC_TRACE '),
  'SHA_PINNED_SHORT_REBOOT_BASELINE_RED');
 const original=fs.readFileSync(log,'utf8'),summary=parse(original);
 const mutants=[
  original.replace(/^SOFT53_REBOOT[^\n]*\n/m,''),
  original.replace(/callback=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'callback='+b+'/'+(Number(c)+1)+'/'+d),
  original.replace(/endpoints=\d+\/\d+\/\d+/,'endpoints=0/0/0'),
  original.replace(/endpoints=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'endpoints='+(Number(b)-1)+'/'+c+'/'+d),
  original.replace(/endpoints=(\d+)\/(\d+)\/(\d+)/,
   (_a,b,c,d)=>'endpoints='+b+'/'+(Number(c)-1)+'/'+d),
  original.replace(/samples=\d+\/\d+\/\d+\/\d+/,'samples=0/0/0/0'),
  original.replace(/si=\d+\/\d+/,'si=1/0'),
  original.replace(/paths=(\d+),(\d+),(\d+),(\d+)/,
   (_a,b,c,d,e)=>'paths='+b+',1,'+d+','+e),
  original.replace(/restored=(\d+),(\d+),(\d+),(\d+)/,
   (_a,b,c,d,e)=>'restored='+(Number(b)+1)+','+c+','+d+','+e),
  original.replace(/opcode=\d+\/\d+\/\d+\/\d+\/\d+/,'opcode=0/0/0/0/0'),
  original.replace(/multi=\d+/,'multi=1'),
  original.replace(/exit_entry=\d+/,'exit_entry=1'),
  original.replace(/bad=\d+/,'bad=1'),
  original.replace(/tail=\d+/,'tail=999')
 ];
 for(const [i,bad]of mutants.entries()){
  let caught=false;try{parse(bad);}catch{caught=true;}
  must(caught,'REBOOT_MUTANT_NOT_CAUGHT_'+i);
 }
 console.log('SOFT53_REAL_REBOOT_MICRO '+JSON.stringify(summary));
 console.log('SOFT53_REBOOT_NEGATIVES='+mutants.length+'/'+mutants.length+
  ' EXPECTED_RED; ORIGINAL_336_TWO_RIGHT_CENSORED_REVIEW; REBOOT_800_NOT_RUN');
 console.log('SOFT53_REBOOT_MASK_HIDDEN_TRANSITIONS_NOT_PROVEN; PHYSICAL_NOT_RUN; RELEASE_BLOCKED');
}catch(e){console.error('SOFT53_REBOOT_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(tmp)fs.rmSync(tmp,{recursive:true,force:true});}

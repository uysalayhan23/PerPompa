#!/usr/bin/env node
'use strict';
/* SHA-pinned disposable read-only refinement of S49. Counts ALL mode-byte
 * changes, including setup vs startup, without touching old fixture bytes. */
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const cp=require('node:child_process'),crypto=require('node:crypto');
const prior=path.join(__dirname,'v107-avr-soft49-epoch-timeline-gate.cjs');
const header=path.join(__dirname,'v107-avr-soft50-epoch-reach.h');
const pins={prior:'a529c2a0343057d09ee49f553fade3acdbcc4f0c',
 header:'fd48ae2d065141ba3622962704de2cbb84788e82'};
const must=(x,msg)=>{if(!x)throw Error(msg);};
function blob(file){const b=fs.readFileSync(file);return crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');}
function replaceOnce(s,a,b,label){must(s.split(a).length===2,'ANCHOR_RED_'+label);return s.replace(a,b);}
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]);const code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
function parse(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT50_REACH '));
 must(rows.length===8,'ROW_COUNT_RED');
 const total={startup:0,other:0,after_edit:0,guard_edit:0,guard_edit_mismatch:0,
  guard_in_menu:0,after_edit_steps:0};
 let grace_seen=0,grace_completed=0;
 const examples=[];
 for(const row of rows){
  const f=Object.fromEntries(row.slice(13).split(' ').map(x=>x.split('=')));
  for(const k of Object.keys(total)){must(/^\d+$/.test(f[k]),'FIELD_RED_'+k);total[k]+=Number(f[k]);}
  const grace=(f.tail_grace||'').split('/').map(Number);
  must(grace.length===3&&grace.every(Number.isInteger)&&grace[2]===0&&
   grace[1]<=grace[0],'GRACE_CLASSIFIER_RED');
  grace_seen+=grace[0];grace_completed+=grace[1];
  if(grace[0])must(grace[1]===1&&Number(f.tail_grace_cycles)>0&&
    Number(f.tail_atomic_cycles)>Number(f.tail_grace_cycles),'GRACE_HALF_OPEN_RED');
  must(Number(f.after_edit)<=Number(f.other),'AFTER_EDIT_RED');
  must(Number(f.guard_edit_mismatch)<=Number(f.guard_edit),'GUARD_EDIT_RED');
  must(Number(f.events.split('/')[0])<=Number(f.events.split('/')[1]),'EVENT_PROGRESS_RED');
  must(Number(f.terminal_ms)>=Number(f.last_guard_ms),'GUARD_TIME_RED');
  must(Number(f.terminal_ms)>=Number(f.first_edit_ms),'EDIT_TIME_RED');
  if(Number(f.guard_edit)>0)must(Number(f.first_guard_edit_ms)>=Number(f.first_edit_ms),'EDIT_GUARD_ORDER_RED');
  if(Number(f.other)>0){
   const ex={pre:Number(f.other_pre_pc),post:Number(f.other_post_pc),cycles:Number(f.other_cycles),
    i_pre:Number(f.other_i_pre),i_post:Number(f.other_i_post),
    menu:Number(f.other_menu),seen:Number(f.other_seen),edit_seen:Number(f.other_edit_seen)};
   must(ex.cycles>0&&[ex.i_pre,ex.i_post].every(v=>v===0||v===1),'INTERVAL_RED');
   examples.push({...ex,terminal_ms:Number(f.terminal_ms),first_edit_ms:Number(f.first_edit_ms),
    last_guard_ms:Number(f.last_guard_ms),terminal_pc:Number(f.terminal_pc),
    terminal_menu:Number(f.terminal_menu),terminal_seen:Number(f.terminal_seen),
    events:f.events,twi:Number(f.twi)});
  }
 }
 must(grace_seen===2&&grace_completed===2,'REBOOT_TAIL_GRACE_RED');
 return{...total,grace_seen,grace_completed,examples};
}
function parseOperators(log){
 const rows=log.trim().split(/\r?\n/).filter(x=>x.startsWith('SOFT50_OPERATOR '));
 must(rows.length===18,'OPERATOR_REACH_RED_'+rows.length);
 const summary={runs:rows.length,validated:0,no_save:0,with_d5:0,
  mismatch:0,guard:0,guard_mismatch:0,guard_edit:0,guard_edit_mismatch:0,
  steps_after_edit:0,atomic336:[0,0,0,0],atomic800:[0,0,0,0],
  vector_in:0,vector_out:0,any:0,same:0,tail336:0,opcode800:[0,0,0,0],
  op_mask_cycles:0,op_bad:0,multi_callback_step:0,exit_entry_same_run:0};
 const examples=[];
 for(const [index,row] of rows.entries()){
  const f=Object.fromEntries(row.slice('SOFT50_OPERATOR '.length).split(' ').map(x=>x.split('=')));
  const n=k=>{must(/^\d+$/.test(f[k]||''),'OPERATOR_FIELD_RED_'+k);return Number(f[k]);};
  const pair=k=>{const v=(f[k]||'').split('/').map(Number);must(v.length===2&&v.every(Number.isInteger),'OPERATOR_PAIR_RED_'+k);return v;};
  const atom=k=>{const v=(f[k]||'').split('/').map(Number);must(v.length===4&&v.every(Number.isInteger)&&
   v.every(x=>x>=0)&&v[3]<=v[2]&&v[2]<=v[0]&&v[1]<=v[0],'OPERATOR_ATOMIC_RED_'+k);return v;};
  const [done,total]=pair('events');must(done===total&&(done===90||done===88),'OPERATOR_EVENTS_RED');
  if(total===88)summary.no_save++;else summary.validated++;
  must(n('changed')===1,'OPERATOR_CHANGE_RED');
  const ctx=pair('edit_ctx'),storePc=pair('store_pc'),storeI=pair('store_i');
  const expectedStore=n('hz')===16000000?0x4964:0x4960;
  must(ctx.every(x=>x===0||x===1)&&n('after_edit_transitions')===1&&
   n('mode_transitions')>=1&&storePc[0]===expectedStore&&
   storePc[1]===expectedStore+4&&n('store_span')===2&&
   storeI.every(x=>x===1),'OPERATOR_NATURAL_EPOCH_STORE_RED');
  const [low,high]=pair('d5');must(low===5&&high===5,'OPERATOR_D5_RED');summary.with_d5++;
  const v=pair('irq');must(v[0]===v[1]&&n('any')===v[0]+v[1]&&n('same')<=v[0],'OPERATOR_IRQ_RED');
  must(n('exit_entry_same_run')<=n('multi_callback_step')&&
   n('multi_callback_step')<=n('step'),'SAME_AVR_RUN_CLASSIFIER_RED');
  must(n('guard_mismatch')<=n('guard')&&n('guard_edit_mismatch')<=n('guard_edit')&&
   n('guard_edit')<=n('guard'),'OPERATOR_GUARD_RED');
  must(n('terminal_ms')>=n('first_edit_ms')&&n('terminal_ms')>=n('last_guard_ms'),'OPERATOR_TIME_RED');
  if(n('guard_edit'))must(n('first_guard_edit_ms')>=n('first_edit_ms')&&
   n('first_guard_edit_ms')>0,'OPERATOR_HALF_OPEN_RED');
  const a336=atom('atomic336'),a800=atom('atomic800');
  for(let j=0;j<4;j++){summary.atomic336[j]+=a336[j];summary.atomic800[j]+=a800[j];}
  const op=atom('opcode800');
  must(op.every((value,j)=>value===a800[j])&&n('op_bad')===0&&
   n('op_incomplete')===0&&(!op[0]||n('op_mask_cycles')>0),'OPERATOR_800_OPCODE_RED');
  const pc=(f.op_pc||'').split('/').map(Number),cycles=(f.op_cycles||'').split('/').map(Number);
  const expectedPc=n('hz')===16000000?0x4968:0x4964;
  must(pc.length===3&&pc[0]===expectedPc&&pc[1]===expectedPc+2&&
   pc[2]===expectedPc+28,'OPERATOR_800_PC_RED');
  must(cycles.length===4&&cycles.every(Number.isInteger)&&
   (!op[0]||(cycles[0]<cycles[1]&&cycles[1]<=cycles[2]&&
     cycles[2]<cycles[3]&&cycles[3]-cycles[1]===n('op_mask_cycles'))),
   'OPERATOR_HALF_OPEN_CYCLE_RED');
  const ios=(f.op_i_ones||'').split('/').map(Number);
  must(ios.length===2&&ios.every(Number.isInteger)&&ios[0]===ios[1]&&
   ios[0]<=op[3],'OPERATOR_SREG_RESTORE_RED');
  for(let j=0;j<4;j++)summary.opcode800[j]+=op[j];
  summary.op_mask_cycles+=n('op_mask_cycles');summary.op_bad+=n('op_bad');
  summary.multi_callback_step+=n('multi_callback_step');
  summary.exit_entry_same_run+=n('exit_entry_same_run');
  for(const k of ['mismatch','guard','guard_mismatch','guard_edit','guard_edit_mismatch'])summary[k]+=n(k);
  summary.steps_after_edit+=n('after_edit_steps');summary.vector_in+=v[0];summary.vector_out+=v[1];
  summary.any+=n('any');summary.same+=n('same');summary.tail336+=n('active336');
  if(index<4||a800[0])examples.push({hz:n('hz'),scenario:f.scenario,events:f.events,
   edit_ms:n('first_edit_ms'),last_guard_ms:n('last_guard_ms'),terminal_ms:n('terminal_ms'),
   mode_seen:n('mode_seen'),menu:n('menu'),guard_edit:n('guard_edit'),atomic800:a800,opcode800:op,
   active336:n('active336'),pc:n('pc'),op_pc:pc,op_cycles:cycles,op_i_ones:ios,
   edit_ctx:ctx,store_pc:storePc});
 }
 must(summary.no_save===4&&summary.validated===14,'OPERATOR_MATRIX_RED');
 return{...summary,examples:examples.slice(0,10)};
}
let temp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 for(const [f,sha] of [[prior,pins.prior],[header,pins.header]])must(blob(f)===sha,'PIN_RED_'+path.basename(f));
 let code=fs.readFileSync(prior,'utf8');
 code=replaceOnce(code," const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);",String.raw`
 instr=replaceOnce(instr,'#include '+JSON.stringify(process.env.PERPOMPA_SOFT49_HEADER),
  '#include '+JSON.stringify(process.env.PERPOMPA_SOFT49_HEADER)+'\n#include '+JSON.stringify(process.env.PERPOMPA_SOFT50_HEADER),'S50_INCLUDE');
 instr=replaceOnce(instr,'S49 s49={0};s49_init(&s49);',
  'S49 s49={0};s49_init(&s49);S50 s50={0};','S50_INIT');
 instr=replaceOnce(instr,'s49_before(&s49,&s47,avr);s47_before(&s47,avr);avr_run(avr);s47_after(&s47,avr);s49_after(&s49,&s47,avr);',
  's50_before(&s50,&s49,&s47,avr,soft31_mode_changed,avr->data[in_menu_addr],avr->data[in_action_addr]);'+
  's49_before(&s49,&s47,avr);s47_before(&s47,avr);avr_run(avr);s47_after(&s47,avr);'+
  's49_after(&s49,&s47,avr);s50_after(&s50,&s49,&s47,avr,soft31_mode_changed,avr->data[in_menu_addr]);','S50_STEP');
 if(!instr.includes('s49_emit(&s49,&s47);s47_emit(&s47);avr_terminate(avr);'))throw Error('S50_TAIL_ANCHOR');
 instr=instr.replaceAll('s49_emit(&s49,&s47);s47_emit(&s47);avr_terminate(avr);',
  's50_emit(&s50,avr,soft08_start,soft08_event_index+1,event_count,avr->data[in_menu_addr],avr->data[in_action_addr],observed[4]);'+
  's49_emit(&s49,&s47);s47_emit(&s47);avr_terminate(avr);');
 instr=replaceOnce(instr,'            return 0;\n        }\n        if (lcd_ready != 1',
  '            s50_operator_emit(&s50,&s49,&s47,avr,soft08_start,soft31_name,'+
  'soft08_event_index+1,event_count,soft31_mode_changed,soft31_save_seen,'+
  'soft34_low,soft34_high,avr->data[in_menu_addr],avr->data[in_action_addr],observed[4]);'+
  '\n            return 0;\n        }\n        if (lcd_ready != 1','S50_REAL_OPERATOR_RETURN');
 instr=replaceOnce(instr,'if(avr->cycle>=soft08_start+(avr_cycle_count_t)(soft30?1700:soft28?1200:soft26?900:soft25?800:100)*clock/1000)break;',
  'if(avr->cycle>=soft08_start+(avr_cycle_count_t)(soft30?1700:soft28?1200:soft26?900:soft25?800:100)*clock/1000){'+
  'if(soft31_reboot&&s47.have_active&&s47.active==0u){s50_tail_hold(&s50,&s47,avr);}'+
  'else{if(soft31_reboot)s50_tail_release(&s50,&s47,avr);break;}}','S50_336_REBOOT_HALF_OPEN_GRACE');
 if(process.env.PERPOMPA_SOFT50_EXTEND==='1')instr=replaceOnce(instr,
  '(soft31_slow?9000:4400)','(soft31_slow?22000:12000)','S50_FIXTURE_END_EXTENSION');
 const tempC=path.join(tmp,'probe.c');fs.writeFileSync(tempC,instr);`,'S50_INJECTION');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'soft50-reach-'));
 const audit=path.join(temp,'trace.log');
 const operator=path.join(temp,'operator.log');
 const r=cp.spawnSync(process.execPath,['-e',bootstrap,prior,...process.argv.slice(2)],{
  input:code,encoding:'utf8',timeout:900000,maxBuffer:8*1024*1024,
  env:{...process.env,PERPOMPA_SOFT50_HEADER:header,PERPOMPA_SOFT50_AUDIT_LOG:audit,
   PERPOMPA_SOFT50_OPERATOR_AUDIT_LOG:operator}});
 must(!r.error&&r.status===0,'HISTORICAL_FIXTURE_RED '+r.status+' '+String(r.stderr).slice(-600));
 must(r.stdout.includes('SOFT49_TIMELINE '),'PRIOR_GATE_RED');
 const log=fs.readFileSync(audit,'utf8'),result=parse(log);
 const operatorLog=fs.readFileSync(operator,'utf8'),operators=parseOperators(operatorLog);
 const mutants=[log.replace(/startup=\d+/,'startup=-1'),
  log.replace(/after_edit=\d+/,'after_edit=9999999'),
  log.replace(/guard_edit_mismatch=\d+/,'guard_edit_mismatch=9999999'),
  log.replace(/^SOFT50_REACH[^\n]*\n/m,'')];
 for(let i=0;i<mutants.length;i++){let caught=false;try{parse(mutants[i]);}catch{caught=true;}
  must(caught,'MUTANT_NOT_CAUGHT_'+i);}
 const opMutants=[operatorLog.replace(/^SOFT50_OPERATOR[^\n]*\n/m,''),
  operatorLog.replace(/guard_edit_mismatch=\d+/,'guard_edit_mismatch=9999999'),
  operatorLog.replace(/atomic800=\d+\/\d+\/\d+\/\d+/,'atomic800=0/0/1/1'),
  operatorLog.replace(/events=90\/90/,'events=90/89'),
  operatorLog.replace(/irq=(\d+)\/(\d+)/,(_m,a,b)=>'irq='+a+'/'+(Number(b)+1)),
  operatorLog.replace(/op_bad=\d+/,'op_bad=1'),
  operatorLog.replace(/op_mask_cycles=\d+/,'op_mask_cycles=0'),
  operatorLog.replace(/op_pc=\d+\/\d+\/\d+/,'op_pc=0/2/28'),
  operatorLog.replace(/first_guard_edit_ms=\d+/,'first_guard_edit_ms=0'),
  operatorLog.replace(/exit_entry_same_run=\d+/,'exit_entry_same_run=999999'),
  operatorLog.replace(/op_cycles=\d+\/\d+\/\d+\/\d+/,'op_cycles=1/2/3/3'),
  operatorLog.replace(/store_pc=\d+\/\d+/,'store_pc=0/0'),
  operatorLog.replace(/edit_ctx=\d+\/\d+/,'edit_ctx=9/9')];
 for(let i=0;i<opMutants.length;i++){let caught=false;try{parseOperators(opMutants[i]);}catch{caught=true;}
  must(caught,'OPERATOR_MUTANT_NOT_CAUGHT_'+i);}
 console.log('SOFT50_EPOCH_REACH '+JSON.stringify(result));
 console.log('SOFT50_REAL_OPERATOR '+JSON.stringify(operators));
 console.log('SOFT50_EPOCH_REACH_NEGATIVES=4/4 EXPECTED_RED');
 console.log('SOFT50_REAL_OPERATOR_NEGATIVES=13/13 EXPECTED_RED');
 console.log('SOFT50_PHYSICAL_NOT_RUN; MISSING_SAME_AVR_RUN_EVENTS_REVIEW; RELEASE_BLOCKED');
}catch(e){console.error('SOFT50_EPOCH_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

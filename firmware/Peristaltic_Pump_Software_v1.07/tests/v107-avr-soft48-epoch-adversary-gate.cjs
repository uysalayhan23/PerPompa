#!/usr/bin/env node
'use strict';
/* SOFT-48 deliberately injected RAM epoch mismatch AFTER a real D2/D3/D4
 * menu mode change. This is a synthetic adversary, not physical acceptance.
 * Historical SOFT34/47 probe and gate source bytes are not modified. */
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const cp=require('node:child_process');
const prior=path.join(__dirname,'v107-avr-soft47-atomic-path-gate.cjs');
const expected='80ae211817a3fec6a880f4b71475d63fe828b908';
const b=fs.readFileSync(prior);
const actual=crypto.createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex');
if(actual!==expected){console.error('SOFT48_PRIOR_GATE_SHA_RED');process.exit(2);}
let code=b.toString();
function replaceOne(a,c){if(code.split(a).length!==2)throw Error('SOFT48_ANCHOR_RED');code=code.replace(a,c);}
replaceOne('const c=readPinned(oldC,pinned.c),gate=readPinned(oldGate,pinned.gate);',
 'let c=readPinned(oldC,pinned.c);const gate=readPinned(oldGate,pinned.gate);');
replaceOne(' let instr=replaceOnce(c,',String.raw`
 /* A real UI menu transition occurs first. Once the operator leaves Edit,
  * disturb the one-byte mode epoch exactly once to force the otherwise
  * unvisited 800 atomic path. Never label this a pure physical transition. */
 c=replaceOnce(c,'for (; step < limit && avr->state == cpu_Running; step++) {',
  'int soft48_injected=0;\nfor (; step < limit && avr->state == cpu_Running; step++) {\n'+
  'if(getenv("PERPOMPA_SOFT48_FORCE_EPOCH") && !soft48_injected && soft31 && soft31_mode_changed && '+
  '!avr->data[in_menu_addr] && !avr->data[in_action_addr]) {\n'+
  'uint8_t mode=(uint8_t)read_u16(avr,soft31_table+10u*20u+4u);\n'+
  'if(avr->data[soft31_mode]==mode){avr->data[soft31_mode]=(uint8_t)(mode?0:1);soft48_injected=1;'+
  'FILE *s48log=fopen(getenv("PERPOMPA_SOFT47_AUDIT_LOG"),"a");if(s48log){fputs("SOFT48_EPOCH_INJECT\\n",s48log);fclose(s48log);}}\n'+
  '}\n','SOFT48_EPOCH_HOOK');
 let instr=replaceOnce(c,`);
replaceOne(" const result=parse(fs.readFileSync(audit,'utf8'));",
 " const injected=(fs.readFileSync(audit,'utf8').match(/SOFT48_EPOCH_INJECT/g)||[]).length;\n console.log('SOFT48_EPOCH_INJECTED='+injected);\n const result=parse(fs.readFileSync(audit,'utf8'));\n must(result.seen[1]>0&&result.restored[1]>0,'SOFT48_EPOCH_PATH_NOT_OBSERVED');");
replaceOne(" console.log('SOFT47_REAL_ATOMIC_TRACE '+JSON.stringify(result));",
 " console.log('SOFT48_SYNTHETIC_EPOCH_AVR_TRACE '+JSON.stringify(result));");
const bootstrap=String.raw`
const fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const name=path.resolve(process.argv[1]);const code=fs.readFileSync(0,'utf8');
process.argv=[process.execPath,name,...process.argv.slice(2)];
const mod=new Module(name);mod.filename=name;mod.paths=Module._nodeModulePaths(path.dirname(name));
mod._compile(code,name);
`;
const result=cp.spawnSync(process.execPath,['-e',bootstrap,prior,...process.argv.slice(2)],{
 input:code,encoding:'utf8',env:{...process.env,PERPOMPA_SOFT48_FORCE_EPOCH:'1'},
 timeout:900000,maxBuffer:2*1024*1024
});
process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');
if(result.error||result.status!==0)process.exitCode=2;

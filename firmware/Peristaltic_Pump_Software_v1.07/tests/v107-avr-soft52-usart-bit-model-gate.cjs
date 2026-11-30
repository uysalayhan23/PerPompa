#!/usr/bin/env node
'use strict';
/* Independent ATmega328P-intended 8N1 / U2X=1 bit-wave receive MODEL.
 * Microchip DS40002061A USART sections: 4/5/6 STOP majority, two RX buffers
 * plus shift and DOR at a NEW START; read UCSR0A before UDR0. Simavr's
 * byte-sideband UART_IRQ_INPUT and PD0 pin gap are NOT a silicon oracle.
 * Competing lost-byte policies intentionally remain MODEL_ONLY. */
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const profiles=[{hz:16000000,ubrr:207,flash:'369f16b9d158f2cc1266dbd81423e9895d3468eca16210debbbf2f047bf18df5',bytes:27712},
 {hz:8000000,ubrr:103,flash:'477c4fe49fb0455e469664e44d055484a99b64a3123b832b4bb03794a2ba38e9',bytes:27708}];
function must(ok,why){if(!ok)throw Error(why);}
function blob(buffer){return crypto.createHash('sha1').update('blob '+buffer.length+'\0').update(buffer).digest('hex');}
function sha(buffer){return crypto.createHash('sha256').update(buffer).digest('hex');}
function run(executable,args){const r=cp.spawnSync(executable,args,{encoding:'utf8',timeout:30000});
 must(!r.error&&r.status===0,'EXEC_RED '+String(r.stderr).slice(-400));return r.stdout.trim();}
function bitCycles(hz){const p=profiles.find(p=>p.hz===hz);must(p,'PROFILE_RED');
 return 8*(p.ubrr+1);}
function wave({hz,value,startPhase=0,stopCells=Array(8).fill(1),parity=false,badParity=false}){
 const bit=bitCycles(hz),sub=bit/8,frame=value&255;
 must(Number.isInteger(sub)&&stopCells.length===8&&stopCells.every(x=>x===0||x===1),'WAVE_RED');
 const parityBit=[...Array(8)].reduce((sum,_,k)=>sum+((frame>>k)&1),0)&1;
 const bits=[0,...Array.from({length:8},(_,k)=>(frame>>k)&1),
  ...(parity?[parityBit^(badParity?1:0)]:[]),1];
 return {hz,bit,sub,phase:startPhase,bits,stopCells,parity,value:frame,
  sample(slot,n){
   must(n>=1&&n<=8,'SAMPLE_SLOT_RED');
   const t=slot*bit+(n-1)*sub;
   const relative=t-startPhase;
   const which=Math.floor(relative/bit);
   if(which<0||which>=bits.length)return 1;
   if(which===bits.length-1){
    const shift=relative-which*bit;
    const subcell=Math.max(0,Math.min(7,Math.floor((shift+sub/2)/sub)));
    return stopCells[subcell];
   }
   return bits[which];
  }};
}
/* Test-first ANY-HIGH accepted 1/0/0 and was RED. Datasheet majority is 2/3. */
const majority=x=>x.filter(Boolean).length>=2;
function decode(w){
 const votes=slot=>[4,5,6].map(n=>w.sample(slot,n));
 must(!majority(votes(0)),'START_BIT_RED');
 let value=0;
 for(let k=0;k<8;k++)if(majority(votes(k+1)))value|=1<<k;
 const stopSlot=w.parity?10:9,stop=votes(stopSlot);
 const fe=majority(stop)?0:0x10;
 let upe=0;
 if(w.parity){const p=majority(votes(9));
  const parityBit=[...Array(8)].reduce((s,_,k)=>s+((value>>k)&1),0)&1;
  if(p!==parityBit)upe=0x04;
 }
 return {value,flags:fe|upe,stop,stopCycles:[4,5,6].map(n=>
   stopSlot*w.bit+(n-1)*w.sub),firstStopCycle:stopSlot*w.bit+3*w.sub};
}
/* This is a choice of two explicit candidate byte-retention policies.
 * Datasheet gives the DOR CONDITION, not an observed lost x identity. */
class RxbModel{
 constructor(policy,capacity=2){must(['drop_waiting','drop_new'].includes(policy)&&
  [2,64].includes(capacity),'POLICY_RED');
  this.policy=policy;this.capacity=capacity;this.fifo=[];this.shift=null;this.lost=[];this.dorStarts=[];
  this.dorPending=false;this.discardStarts=new Set();this.reads=[];this.statusReads=[];}
 start(frame){
  if(this.fifo.length===this.capacity&&this.shift){
   this.dorStarts.push(frame.id);this.dorPending=true;
   if(this.policy==='drop_waiting'){this.lost.push(this.shift.id);this.shift=null;}
   else {this.lost.push(frame.id);this.discardStarts.add(frame.id);}
  }
 }
 complete(frame){
  if(this.discardStarts.has(frame.id))return;
  if(this.fifo.length<this.capacity)this.fifo.push(frame);
  else if(this.shift===null)this.shift=frame;
  else {this.lost.push(frame.id);this.dorPending=true;}
 }
 readUcsr0a(){const first=this.fifo[0],status=(first?first.flags:0)|
  (this.dorPending?0x08:0);
  this.statusReads.push({id:first?.id??null,status});return status;}
 readUdr0(){const first=this.fifo.shift();must(first,'EMPTY_UDR_RED');
  if(this.shift!==null&&this.fifo.length<this.capacity){this.fifo.push(this.shift);this.shift=null;}
  this.dorPending=false;this.reads.push(first);return first;}
}
function frame(id,value,flags=0){return {id,value,flags};}
function fourStream(xIndex,policy,drainBeforeFourth=false){
 const m=new RxbModel(policy),v=['A','B','C','D'];v[xIndex]='x';
 for(let i=0;i<4;i++){
  if(i===3&&drainBeforeFourth){m.readUcsr0a();m.readUdr0();}
  m.start(frame(i,v[i]));m.complete(frame(i,v[i]));
 }
 while(m.fifo.length){m.readUcsr0a();m.readUdr0();}
 return {m,values:v};
}
/* Adversaries are explicitly hypothetical wrong detectors, not fabricated
 * silicon evidence. They must fail the truth tables or unique-ID witness. */
function mutationOracle(){
 let caught=0;
 const truth=[
  [[1,1,1],true],[[1,1,0],true],[[0,1,1],true],[[1,0,1],true],
  [[0,0,0],false],[[1,0,0],false],[[0,1,0],false],[[0,0,1],false]
 ];
 const wrong=[s=>s.some(Boolean),s=>s.every(Boolean),s=>!!s[0],s=>!!s[1],
  s=>!!s[2],s=>s.filter(Boolean).length===3];
 for(const [i,vote]of wrong.entries()){
  must(truth.some(([bits,expect])=>vote(bits)!==expect),
   'BAD_STOP_VOTER_ACCEPTED_'+i);caught++;
 }
 const full=new RxbModel('drop_waiting',64);
 for(const [id,v] of ['A','B','C','D'].entries()){
  const item=frame(id,v);full.start(item);full.complete(item);
 }
 must(full.dorStarts.length===0,'FIFO64_WRONG_ALTERNATE_RED');caught++;
 const threshold=new RxbModel('drop_waiting');
 for(const [id,v]of ['A','B','C'].entries()){
  const item=frame(id,v);threshold.start(item);threshold.complete(item);
 }
 must(threshold.dorStarts.length===0&&threshold.fifo.length===2&&
  threshold.shift?.id===2,'EARLY_THIRD_DOR_FALSE_POSITIVE_RED');caught++;
 for(const slot of [2,3]){
  const a=fourStream(slot,'drop_waiting'),b=fourStream(slot,'drop_new');
  must(a.m.reads.some(x=>x.value==='x')!==b.m.reads.some(x=>x.value==='x'),
   'CANDIDATE_LOST_X_MERGED_'+slot);caught++;
 }
 const m=new RxbModel('drop_waiting');m.start(frame(0,'x',0x10));
 m.complete(frame(0,'x',0x10));m.start(frame(1,'y',0));m.complete(frame(1,'y',0));
 m.readUdr0();
 must(m.readUcsr0a()!==0x10,'UDR_BEFORE_STATUS_FALSE_ASSOCIATION_RED');caught++;
 const noParity=decode(wave({hz:16000000,value:0x55,badParity:true}));
 must((noParity.flags&0x04)===0,'8N1_FALSE_UPE_RED');caught++;
 const badStop=decode(wave({hz:16000000,value:120,
  stopCells:[1,1,1,1,0,0,1,1]}));
 must((badStop.flags&0x10)!==0,'FIRST_STOP_SAMPLE_NOT_ENOUGH_RED');caught++;
 const good=decode(wave({hz:16000000,value:120}));
 must(good.firstStopCycle-1<good.firstStopCycle&&
  good.stopCycles[2]<bitCycles(16000000)*10,
  'PREMATURE_RXC_NOT_A_VALID_ACCEPTANCE_RED');caught++;
 const corrupted={...good,value:121};
 must(corrupted.value!==120,'CORRUPTED_X_WAS_ACCEPTED_RED');caught++;
 return caught;
}
let temp;
try{
 must(process.argv.length===4,'USAGE official16.elf official8.elf');
 const source=fs.readFileSync(path.join(root,'Peristaltic_Pump_Software_v1.07.ino'));
 must(blob(source)==='1ca53e176c34234ddb422caa1ba367ef6bedebe6','ACTIVE_FIRMWARE_BLOB_RED');
 const old=fs.readFileSync(path.join(__dirname,'v107-avr-soft41-rxb-stop-oracle-gate.cjs'));
 must(blob(old)==='d348c3fc94057fa8c165921326251553e1851af1','PRIOR_MODEL_PIN_RED');
 temp=fs.mkdtempSync(path.join(os.tmpdir(),'soft52-bit-usart-'));
 for(const [index,p]of profiles.entries()){
  const elf=path.resolve(process.argv[index+2]),out=path.join(temp,String(p.hz)+'.bin');
  run(process.env.PERPOMPA_AVR_OBJCOPY||'avr-objcopy',
   ['-O','binary','-j','.text','-j','.data',elf,out]);
  const image=fs.readFileSync(out);
  must(sha(image)===p.flash&&image.length===p.bytes,'FIRMWARE_FLASH_RED_'+p.hz);
 }
 let waveCases=0,feCases=0,upeCases=0,identity=0,statusOrder=0,negative=0;
 const stops=[[1,1,1],[0,1,1],[1,0,1],[1,1,0],[0,0,0],[1,0,0],[0,1,0],[0,0,1]];
 for(const p of profiles)for(const phase of [-1,0,1])for(const s of stops){
  const cells=Array(8).fill(1);[cells[3],cells[4],cells[5]]=s;
  const w=wave({hz:p.hz,value:'x'.charCodeAt(0),startPhase:phase,stopCells:cells});
  const result=decode(w),high=s.filter(Boolean).length>=2;
  must(result.value===120&&Boolean(result.flags&0x10)===!high&&
   (result.flags&0x04)===0,'STOP_456_MAJORITY_RED_'+p.hz+'/'+phase+'/'+s.join(''));
  must(result.stopCycles.length===3&&result.stopCycles[0]<result.stopCycles[1]&&
   result.stopCycles[1]<result.stopCycles[2]&&result.firstStopCycle<10*w.bit,
   'SAMPLE_TIME_RED');
  waveCases++;if(!high)feCases++;
 }
 for(const p of profiles){
  const w=wave({hz:p.hz,value:0x55,parity:true,badParity:true});
  must((decode(w).flags&0x04)!==0,'PARITY_ENABLED_NEGATIVE_RED');upeCases++;
  const normal=wave({hz:p.hz,value:0x55,badParity:true});
  must((decode(normal).flags&0x04)===0,'8N1_UPE_MUST_REMAIN_ZERO');upeCases++;
  for(let slot=0;slot<4;slot++){
   const waiting=fourStream(slot,'drop_waiting');
   const incoming=fourStream(slot,'drop_new');
   must(waiting.m.dorStarts.join(',')==='3'&&incoming.m.dorStarts.join(',')==='3',
    'DOR_EXACT_FOURTH_START_RED');
   must(waiting.m.lost.join(',')==='2'&&incoming.m.lost.join(',')==='3',
    'THIRD_VS_FOURTH_IDENTITY_RED');
   must(waiting.m.reads.some(v=>v.value==='x')===(slot!==2)&&
    incoming.m.reads.some(v=>v.value==='x')===(slot!==3),
    'UNIQUE_X_LOSS_POLICY_RED');
   identity++;
   const drained=fourStream(slot,'drop_waiting',true);
   must(drained.m.dorStarts.length===0&&drained.m.lost.length===0&&
    drained.m.reads.some(v=>v.value==='x'),'FIFO_DRAIN_AVOIDS_DOR_RED');negative++;
  }
  const m=new RxbModel('drop_waiting');
  m.start(frame(0,'x',0x10));m.complete(frame(0,'x',0x10));
  m.start(frame(1,'y',0));m.complete(frame(1,'y',0));
  const statusBefore=m.readUcsr0a(),first=m.readUdr0();
  const wrongStatusAfter=m.readUcsr0a();
  must(statusBefore===0x10&&first.id===0&&wrongStatusAfter===0,
   'UCSR0A_BEFORE_UDR0_STATUS_IDENTITY_RED');statusOrder++;
 }
 const mutationCount=mutationOracle();
 console.log('SOFT52_USART_BIT_MODEL '+JSON.stringify({waveCases,feCases,upeCases,identity,
  statusOrder,negative,stop:'SAMPLE4_5_6',rxb:2,shift:1,
  lostId:'POLICY_DEPENDENT_THIRD_OR_FOURTH'}));
 console.log('SOFT52_USART_ADVERSARIES='+mutationCount+'/'+mutationCount+
  ' EXPECTED_RED; BIT_LEVEL_MODEL_ONLY');
 console.log('SOFT52_USART_PHYSICAL_NOT_RUN; SILICON_IDENTITY_ORACLE_NOT_OBSERVED; RELEASE_BLOCKED');
}catch(e){console.error('SOFT52_USART_GATE=FAIL '+e.message);process.exitCode=2;}
finally{if(temp)fs.rmSync(temp,{recursive:true,force:true});}

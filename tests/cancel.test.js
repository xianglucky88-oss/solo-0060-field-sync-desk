import test from 'node:test';
import assert from 'node:assert/strict';
import { demoTracks } from '../web/core/demo.js';
import { synchronize } from '../web/core/analysis.js';
import { sourceFromTrack } from '../web/core/source.js';
import { exportWavChunks } from '../web/core/exporter.js';

async function collect(options) {
  const parts=[];
  for await (const part of exportWavChunks(options)) parts.push(part);
  const total=parts.reduce((sum,part)=>sum+part.length,0);
  const out=new Uint8Array(total);
  let at=0;
  for(const part of parts) { out.set(part,at); at+=part.length; }
  return out;
}

test('abort mid-export stops the walk and never yields a complete document', async () => {
  const tracks=demoTracks();
  const result=synchronize(tracks.reference,tracks.recording,{first:1.35,last:5.75,radius:.24});
  const controller=new AbortController();
  let received=0;
  const expected=44+tracks.reference.samples.length*2;
  await assert.rejects(async()=>{
    for await (const part of exportWavChunks({recording:sourceFromTrack(tracks.recording),rate:tracks.reference.rate,clock:result.clock,masterFrames:tracks.reference.samples.length,chunkFrames:4000,signal:controller.signal})) {
      received+=part.length;
      if(received>expected/3) controller.abort();
    }
  },error=>error.name==='AbortError');
  assert.ok(received<expected,'aborted stream stops short of the full file');
});

test('a fresh measurement after swapping files shares no state with the previous take', async () => {
  const second={
    reference:{rate:16000,samples:Float32Array.from({length:16000*3},(_,i)=>Math.sin(i/16000*440)*.3)},
    recording:{rate:16000,samples:Float32Array.from({length:16000*3},(_,i)=>.32*Math.sin((i/16000-.05)*440))},
  };
  const first=demoTracks();
  const a=synchronize(first.reference,first.recording,{first:1.35,last:5.75,radius:.24});
  const b=synchronize(second.reference,second.recording,{first:1.0,last:2.0,radius:.2});
  assert.notDeepEqual(a.clock,b.clock);
  const wavA=await collect({recording:sourceFromTrack(first.recording),rate:first.reference.rate,clock:a.clock,masterFrames:first.reference.samples.length});
  const wavB=await collect({recording:sourceFromTrack(second.recording),rate:second.reference.rate,clock:b.clock,masterFrames:second.reference.samples.length});
  assert.equal((wavA.length-44)/2,first.reference.samples.length);
  assert.equal((wavB.length-44)/2,second.reference.samples.length);
  assert.notEqual(new DataView(wavB.buffer).getInt16(44,true),new DataView(wavA.buffer).getInt16(44,true));
});

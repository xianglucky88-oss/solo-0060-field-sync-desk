import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixtures, makeWav } from './helpers.js';
import { demoTracks } from '../web/core/demo.js';
import { synchronize } from '../web/core/analysis.js';
import { createMatcher } from '../web/core/anchor.js';
import { toRate } from '../web/core/rate-convert.js';
import { encodeWav } from '../web/core/encode.js';
import { openWav, sourceFromTrack } from '../web/core/source.js';
import { measureStreams } from '../web/core/measure.js';
import { readBudget } from '../web/core/budget.js';
import { collectWav } from '../web/core/exporter.js';
import { alignSamples } from '../web/core/warp.js';
import { readSourceFrames } from '../web/core/source.js';

const SETTINGS={first:1.35,last:5.75,radius:.24};

test('demo measurement and export PCM are unchanged', async () => {
  const tracks=demoTracks();
  const result=synchronize(tracks.reference,tracks.recording,SETTINGS);
  const hash=createHash('sha256').update(new Uint8Array(encodeWav(result.aligned))).digest('hex');
  assert.equal(hash,'cdebc8fb826ed597c858e74fc0b7737d846c6af761f76fe862fa91c9a3a1d90b');
  assert.equal(result.aligned.samples.length,112000);
  assert.equal(result.aligned.padded,1851);
});

test('windowed measurement matches the whole-array matcher on a short pair', async () => {
  const tracks=demoTracks();
  const normalized=toRate(tracks.recording,tracks.reference.rate);
  const matcher=createMatcher(tracks.reference.samples,normalized.samples,tracks.reference.rate);
  const expected=[matcher(SETTINGS.first,SETTINGS.radius),matcher(SETTINGS.last,SETTINGS.radius)];
  const measured=await measureStreams(sourceFromTrack(tracks.reference),sourceFromTrack(tracks.recording),SETTINGS);
  assert.deepEqual(measured.anchors,expected);
  assert.ok(measured.reads<=8*1024*1024);
});

test('streamed export reproduces the reference WAV byte for byte', async () => {
  const tracks=demoTracks();
  const result=synchronize(tracks.reference,tracks.recording,SETTINGS);
  const streamed=await collectWav({recording:sourceFromTrack(tracks.recording),rate:tracks.reference.rate,clock:result.clock,masterFrames:tracks.reference.samples.length,chunkFrames:1234});
  const reference=new Uint8Array(encodeWav(result.aligned));
  assert.equal(streamed.length,reference.length);
  assert.deepEqual(Buffer.from(streamed),Buffer.from(reference));
});

test('streamed export matches the reference at every chunk size for odd rates', async () => {
  const rate=48000;
  const source={rate:44100,samples:Float32Array.from({length:44100*6},(_,i)=>Math.sin(i*.01)*.5)};
  const track=toRate(source,rate);
  const aligned=Float32Array.from({length:rate*9},(_,i)=>{const p=i*(1+.0017)+.104*track.rate; return p<0||p>track.samples.length-1?0:track.samples[Math.floor(p)]*(1-(p-Math.floor(p)))+(track.samples[Math.floor(p)+1]??track.samples[Math.floor(p)])*(p-Math.floor(p));});
  const wav=await collectWav({recording:sourceFromTrack(source),rate,clock:{drift:.0017,offset:.104},masterFrames:rate*9,chunkFrames:777});
  const view=new DataView(wav.buffer);
  for(let i=0;i<aligned.length;i++) {
    const v=aligned[i], q=Math.round(Math.max(-1,Math.min(1,v))*(v<0?32768:32767))||0;
    assert.equal(view.getInt16(44+i*2,true),q,`frame ${i}`);
  }
});

test('long files: measurement reads stay within 8 MiB and export covers the whole master', async () => {
  const dir=mkdtempSync(join(tmpdir(),'sync-long-'));
  const files=fixtures(dir);
  const master=await openWav(files.master);
  const backup=await openWav(files.backup);
  assert.ok(master.frames>48000*6 && backup.channels===2);
  const budget=readBudget(8*1024*1024);
  const measured=await measureStreams(master,backup,{first:.8,last:5.75,radius:.3},{budget});
  assert.ok(budget.used<=8*1024*1024);
  assert.ok(measured.reads>0);
  const wav=await collectWav({recording:backup,rate:master.rate,clock:measured.clock,masterFrames:master.frames});
  assert.equal((wav.length-44)/2,master.frames);
});

test('backup ending early leaves exact silence and keeps continuous frame numbering', async () => {
  const source={rate:44100,samples:Float32Array.from({length:44100*3},(_,i)=>Math.sin(i*.02)*.4)};
  const rate=48000, masterFrames=rate*8, clock={drift:-2e-5,offset:.001};
  const reference=alignSamples(toRate(source,rate),masterFrames,clock);
  const wav=await collectWav({recording:sourceFromTrack(source),rate,clock,masterFrames,chunkFrames:4096});
  const view=new DataView(wav.buffer);
  for(let i=0;i<masterFrames;i++) {
    const v=reference.samples[i], q=Math.round(Math.max(-1,Math.min(1,v))*(v<0?32768:32767))||0;
    assert.equal(view.getInt16(44+i*2,true),q,`frame ${i}`);
  }
  const pcm=new Int16Array(masterFrames);
  for(let i=0;i<masterFrames;i++) pcm[i]=view.getInt16(44+i*2,true);
  const trailing=pcm.slice(Math.min(masterFrames,rate*4));
  assert.ok(trailing.every(value=>value===0));
  assert.ok(reference.padded>0);
});

test('backup starting after the master zero point is silent until it begins', async () => {
  const source={rate:48000,samples:Float32Array.from({length:48000*3},(_,i)=>.5)};
  const rate=48000, masterFrames=rate*5, clock={drift:0,offset:-.25};
  const wav=await collectWav({recording:sourceFromTrack(source),rate,clock,masterFrames,chunkFrames:1000});
  const view=new DataView(wav.buffer);
  const silenceFrames=Math.ceil(.25*rate);
  for(let i=0;i<silenceFrames;i++) assert.equal(view.getInt16(44+i*2,true),0,`frame ${i}`);
  assert.equal(view.getInt16(44+silenceFrames*2,true),16384);
  assert.equal(view.getInt16(44+(masterFrames-1)*2,true),0,'master tail past the backup is silent');
});

import { averageBlocks } from './downsample.js';
import { bestDelayWindow } from './search.js';
import { readResampled, normalizedLength } from './rate-convert.js';
import { syncSettings } from './settings.js';
import { readBudget } from './budget.js';
import { affineClock } from './drift.js';

const WINDOW_SECONDS=.13;
const PAD_SECONDS=.07;

/**
 * Windowed version of the original whole-array matcher (`createMatcher`). Every search
 * parameter — window size, coarse stride, coarse-then-±two-stride refinement, score cutoff —
 * is unchanged; only the arrays are cut around each anchor, so a long recording costs one
 * window per anchor instead of the entire track.
 *
 * Reads are charged to `budget` (8 MiB by default) and fail loudly when exhausted, so a long
 * file cannot quietly pull its whole payload into the measurement.
 */
export async function measureStreams(reference,recording,input,options={}) {
  const { first,last,radius }=syncSettings(input.first,input.last,input.radius);
  const budget=options.budget || readBudget(options.readLimit ?? 8*1024*1024);
  const startUsed=budget.used;
  const rate=reference.rate;
  const anchors=[];
  for(const time of [first,last]) anchors.push(await matchWindow(reference,recording,rate,time,radius,budget));
  const clock=affineClock(...anchors);
  return { rate,anchors,clock,budget, reads:budget.used-startUsed };
}

async function matchWindow(reference,recording,rate,time,radius,budget) {
  const stride=Math.max(4,Math.round(rate/2400));
  const span=Math.round(radius*rate);
  const size=Math.round(rate*WINDOW_SECONDS);
  const pad=Math.round(rate*PAD_SECONDS);
  const refLength=normalizedLength(reference,rate);
  const recLength=normalizedLength(recording,rate);
  const center=Math.round(time*rate), start=center-Math.floor(size/2);
  if(start<0 || start+size>refLength) throw new Error('锚点距主机轨边缘至少需要 0.07 秒。');

  // Coarse stage runs on stride blocks counted from each track's first sample, exactly like
  // averageBlocks over the whole tracks. Read windows are widened by one stride on both
  // sides so every block the search touches exists.
  const spanBlocks=Math.floor(span/stride), padBlocks=Math.ceil(pad/stride)+1;
  const refBlockStart=Math.max(0,Math.round(start/stride)-spanBlocks-padBlocks);
  const refBlockEnd=Math.min(Math.floor(refLength/stride),Math.round(start/stride)+Math.floor(size/stride)+spanBlocks+padBlocks);
  const recBlockStart=Math.max(0,Math.round(start/stride)-spanBlocks-padBlocks);
  const recBlockEnd=Math.min(Math.floor(recLength/stride),Math.round(start/stride)+Math.floor(size/stride)+spanBlocks+padBlocks);
  const refPiece=await readResampled(reference,rate,refBlockStart*stride,(refBlockEnd-refBlockStart)*stride,budget);
  const recPiece=await readResampled(recording,rate,recBlockStart*stride,(recBlockEnd-recBlockStart)*stride,budget);
  const refSmall=averageBlocks(refPiece,stride), recSmall=averageBlocks(recPiece,stride);
  const coarse=bestDelayWindow(refSmall,refBlockStart,recSmall,recBlockStart,Math.round(start/stride),Math.floor(size/stride),-spanBlocks,spanBlocks,Math.floor(refLength/stride),Math.floor(recLength/stride));
  const low=Math.max(-span,(coarse.delay-2)*stride), high=Math.min(span,(coarse.delay+2)*stride);

  // Fine stage at full rate: the reference window and the delay range the coarse stage allows.
  const fineFrom=Math.max(0,start+low-stride), fineTo=Math.min(recLength,start+high+size+1+stride);
  const fineRef=await readResampled(reference,rate,start,size,budget);
  const fineRec=await readResampled(recording,rate,fineFrom,fineTo-fineFrom,budget);
  const refined=bestDelayWindow(fineRef,start,fineRec,fineFrom,start,size,low,high,refLength,recLength);
  if(refined.score<.45) throw new Error('锚点匹配不足，请选择清楚的声音或扩大搜索范围。');
  return { time:center/rate, delay:refined.delay/rate, score:refined.score };
}

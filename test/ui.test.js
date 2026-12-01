import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FakeElement, createDocument, installGlobals, allText, settle } from './dom-shim.js';

const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');

function buildDocument() {
  const document = createDocument();
  // Register every element with an id; the app only looks elements up by id.
  for(const [, name, , id] of html.matchAll(/<(\w+)([^>]*\bid="([\w-]+)"[^>]*)>/g)) {
    document.register(Object.assign(new FakeElement(name), { id }));
  }
  return document;
}

function ui() {
  const document = buildDocument();
  installGlobals(document);
  return document;
}

function wavFile(name, buffer) {
  return { name, size: buffer.byteLength, arrayBuffer: async () => buffer };
}

// Build the three batch WAVs from the shared fixture scene so the UI test exercises
// real decode → describe → plan → deliver, not stubs.
const { makeTrack } = await import('./fixtures.js');
const { encodeWav } = await import('../web/core/encode.js');

function bextFor({ date, timeReference, description }) {
  return { description, originator: 'test', originatorReference: description, date, timeReference, version: 1 };
}

function makeBatchFiles() {
  const rate = 8000, H = 3600;
  const day = 20787;  // epoch day for 2026-11-30
  const primaryStart = day * 86400 + 23 * H + 59 * 60 + 50;  // 23:59:50 local
  const backupStart = (day + 1) * 86400 + 10;                 // 00:00:10 next day
  const primary = encodeWav({ rate, samples: makeTrack({ rate, start: primaryStart, duration: 30, seed: 3 }).samples,
    bext: bextFor({ date: '2026-11-30', timeReference: Math.round((23 * H + 59 * 60 + 50) * rate), description: '主机-跨夜' }) });
  const backup = encodeWav({ rate, samples: makeTrack({ rate, start: backupStart, duration: 20, seed: 3 }).samples,
    bext: bextFor({ date: '2026-12-01', timeReference: Math.round(10 * rate), description: '备机-跨夜' }) });
  const lookalike = encodeWav({ rate, samples: makeTrack({ rate, start: primaryStart - 86400, duration: 20, seed: 4 }).samples,
    bext: bextFor({ date: '2026-11-29', timeReference: Math.round((23 * H + 59 * 60 + 50) * rate), description: '备机-错配' }) });
  return { rate, primary, backup, lookalike };
}

test('UI: batch import confirms the overnight pair, holds the look-alike, and delivers a BWF', async () => {
  const document = ui();
  await import(`../web/main.js?ui=${Date.now()}`);
  const files = makeBatchFiles();
  const input = document.getElementById('batch');
  input.files = [
    wavFile('主机-跨夜.wav', files.primary),
    wavFile('备机-跨夜.wav', files.backup),
    wavFile('备机-错配.wav', files.lookalike)
  ];
  let delivered = 0;
  const originalCreate = URL.createObjectURL;
  URL.createObjectURL = () => { delivered++; return 'blob:test'; };
  input.dispatchEvent({ type: 'change', target: input });
  await settle(120);

  const results = allText(document.getElementById('results'));
  assert.match(results, /已确认 1 场/);
  assert.match(results, /最多可确认 1 场/);
  assert.match(results, /次日日内读数相同/);
  assert.match(results, /待核/);

  const deliverButton = document.getElementById('results').querySelectorAll('button')
    .find(button => allText(button) === '生成对齐备机 WAV');
  assert.ok(deliverButton, 'delivery button should exist for the confirmed session');
  deliverButton.click();
  assert.equal(delivered, 1);
  URL.createObjectURL = originalCreate;
});

test('UI: contested backup offers adopt/exclude and adopting resolves the dispute', async () => {
  const document = ui();
  await import(`../web/main.js?ui=${Date.now()}`);
  const rate = 8000, H = 3600, start = 20 * H;
  const { absoluteStart } = await import('./fixtures.js');
  const base = makeTrack({ rate, start: absoluteStart('2026-11-28', start), duration: 12, seed: 6 }).samples;
  const file = (name, description, date) => wavFile(name, encodeWav({ rate, samples: base,
    bext: bextFor({ date, timeReference: Math.round(start * rate), description }) }));
  const input = document.getElementById('batch');
  input.files = [
    file('主机甲.wav', '主机-争用甲', '2026-11-28'),
    file('主机乙.wav', '主机-争用乙', '2026-11-28'),
    file('备机.wav', '备机-争用', '2026-11-28')
  ];
  input.dispatchEvent({ type: 'change', target: input });
  await settle(120);

  let results = document.getElementById('results');
  assert.match(allText(results), /待决定 2 对/);
  assert.match(allText(results), /采用此配对/);
  const adopt = results.querySelectorAll('button').find(button => allText(button) === '采用此配对');
  assert.ok(adopt, 'adopt button should exist');
  adopt.click();
  await settle(120);
  results = document.getElementById('results');
  assert.match(allText(results), /已确认 1 场/);
  assert.match(allText(results), /声务指定/);
  assert.match(allText(results), /生成对齐备机 WAV/);
});

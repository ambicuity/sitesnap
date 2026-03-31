#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

function readJson(filePath) {
  const absolute = path.resolve(process.cwd(), filePath);
  return JSON.parse(fs.readFileSync(absolute, 'utf8'));
}

function pickBenchmark(json) {
  return json?.metrics?.benchmark || {};
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function pctDelta(base, target) {
  if (!base) return 0;
  return ((target - base) / base) * 100;
}

const [sitesnapPath, referencePath] = process.argv.slice(2);
if (!sitesnapPath || !referencePath) {
  console.error('Usage: node scripts/capture-benchmark-report.mjs <sitesnap-result.json> <reference-baseline.json>');
  process.exit(1);
}

const sitesnap = readJson(sitesnapPath);
const reference = readJson(referencePath);
const sBench = pickBenchmark(sitesnap);
const gBench = pickBenchmark(reference);

const sTotal = num(sBench.totalMs);
const gTotal = num(gBench.totalMs);
const sFrames = num(sBench.framesCaptured);
const gFrames = num(gBench.framesCaptured);

const report = {
  comparison: {
    sitesnapTotalMs: sTotal,
    referenceTotalMs: gTotal,
    totalMsDelta: sTotal - gTotal,
    totalPctDelta: pctDelta(gTotal, sTotal),
    sitesnapFrames: sFrames,
    referenceFrames: gFrames,
    frameDelta: sFrames - gFrames
  },
  sitesnap: {
    scrollMs: num(sBench.scrollMs),
    rateWaitMs: num(sBench.rateWaitMs),
    captureMs: num(sBench.captureMs),
    packMs: num(sBench.packMs),
    skippedFrames: num(sBench.skippedFrames),
    dedupedTailFrames: num(sBench.dedupedTailFrames),
    repeatedSignatureAbort: Boolean(sBench.repeatedSignatureAbort)
  },
  pass: {
    fasterOrEqualToGfp: sTotal > 0 && gTotal > 0 ? sTotal <= gTotal : null,
    frameCountNoHigherThanGfp: sFrames > 0 && gFrames > 0 ? sFrames <= gFrames : null
  }
};

console.log(JSON.stringify(report, null, 2));


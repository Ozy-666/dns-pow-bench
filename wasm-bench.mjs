// wasm-bench.mjs - per-probe cost of a compiled SHA-256 searcher.
//
// This is the harness the published SHA-256 per-probe figure came from. It needs a
// WebAssembly module that keeps the search loop inside wasm, exporting:
//
//   token_ptr() -> i32     offset of the token buffer in linear memory
//   set_tlen(i32)          length of the token written at that offset
//   solve(bits, from, n)   scan n nonces starting at `from`, return a winner or -1
//
// dnsdoh.art's challenge serves exactly such a module to every client it challenges;
// any module with the same three exports works. Run it as:
//
//   node wasm-bench.mjs ./pow.wasm
//
// The difference against sha-bench.mjs is the point of keeping both: this one crosses
// the JS/wasm boundary once per batch, sha-bench.mjs crosses it once per probe.
import { readFile } from 'fs/promises';

const med = a => { const s=[...a].sort((x,y)=>x-y); return s.length%2 ? s[(s.length-1)/2] : (s[s.length/2-1]+s[s.length/2])/2; };

const path = process.argv[2];
if (!path) { console.error('usage: node wasm-bench.mjs <module.wasm>'); process.exit(1); }

const { instance } = await WebAssembly.instantiate(await readFile(path), {});
const ex = instance.exports;
console.log('exports:', Object.keys(ex).join(', '));

const mem = new Uint8Array(ex.memory.buffer);
const tok = new TextEncoder().encode('example-token-value');
mem.set(tok, ex.token_ptr());
ex.set_tlen(tok.length);

// Time a fixed, known number of probes: at an unreachable difficulty the whole batch
// is scanned, so the probe count is exactly B and nothing short-circuits.
const B = 2_000_000, RUNS = 10, per = [];
for (let r = 0; r < RUNS; r++) {
  const s = process.hrtime.bigint();
  ex.solve(64, r * B, B);
  per.push(Number(process.hrtime.bigint() - s) / 1e6 / B * 1000);   // us/probe
}
const US = med(per);
console.log(`per probe   sha-256 (compiled searcher)  n=${RUNS} runs x ${B.toLocaleString()}  median ${US.toFixed(4)} us  min ${Math.min(...per).toFixed(4)}  max ${Math.max(...per).toFixed(4)}`);

// DERIVED: 2^bits x the per-probe cost above. Expectations, not timed runs, and they
// are means - a measured median lands near 0.69 of them. Printed beside the measured
// solves below so the difference between the two kinds of number is visible.
console.log('derived (2^bits x per-probe, expected value, NOT measured):');
for (const bits of [14, 16, 20, 26]) {
  const mean = 2 ** bits * US / 1e6;
  console.log(`  ${bits} bits -> ${(2 ** bits).toLocaleString()} probes = ${mean < 1 ? (mean * 1000).toFixed(0) + ' ms' : mean.toFixed(1) + ' s'}`);
}

// MEASURED: real searches with the same compiled searcher. Each run uses a different
// token, so these are independent searches rather than repeated timings of one.
const N = Number(process.env.N ?? 15);
const BATCH = 1 << 22;
function solve(bits, seed) {
  const t = new TextEncoder().encode(`bench-token-${seed}`);
  new Uint8Array(ex.memory.buffer).set(t, ex.token_ptr());
  ex.set_tlen(t.length);
  const s = process.hrtime.bigint();
  let from = 0, won = -1;
  while ((won = ex.solve(bits, from, BATCH)) < 0) from += BATCH;
  return { ms: Number(process.hrtime.bigint() - s) / 1e6, probes: from + won + 1 };
}

console.log(`measured full solves, n=${N} independent searches each:`);
for (const bits of (process.env.BITS ?? '14,16,20,26').split(',').map(Number)) {
  const ms = [], pr = [];
  for (let i = 0; i < N; i++) { const x = solve(bits, `${bits}-${i}`); ms.push(x.ms); pr.push(x.probes); }
  const f = v => v < 1000 ? `${v.toFixed(1)} ms` : `${(v / 1000).toFixed(2)} s`;
  console.log(`  ${bits} bits  median ${f(med(ms))}  min ${f(Math.min(...ms))}  max ${f(Math.max(...ms))}  | probes median ${med(pr).toLocaleString()} (mean expected ${(2 ** bits).toLocaleString()})  | derived mean ${f(2 ** bits * US / 1000)}`);
}

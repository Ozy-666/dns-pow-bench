// sha-bench.mjs - the compute-bound side, against a public library only.
//
// Question: what does a SHA-256 challenge charge, per probe and per solve?
// The per-probe cost is the number you compare against a memory-hard function.
// The full solves are MEASURED, not derived - print the max next to the median,
// because the search is geometric and the worst run is what a user experiences.
import { createSHA256 } from 'hash-wasm';

const med = a => { const s=[...a].sort((x,y)=>x-y); return s.length%2 ? s[(s.length-1)/2] : (s[s.length/2-1]+s[s.length/2])/2; };

// leading zero bits of a byte array
const lz = a => { let n = 0;
  for (const b of a) { if (b === 0) { n += 8; continue; }
    for (let j = 7; j >= 0; j--) { if (((b >> j) & 1) === 0) n++; else return n; } }
  return n; };

const h = await createSHA256();
const TOKEN = 'example-token-value';

// exactly `count` probes, difficulty unreachable so nothing short-circuits
function probe(count, from) {
  let acc = 0;
  for (let nonce = from; nonce < from + count; nonce++) {
    h.init(); h.update(`${TOKEN}:${nonce}`);
    acc += lz(h.digest('binary'));
  }
  return acc;
}

// Seeds are fixed so a run is reproducible. Change SEED between passes to draw a
// different sample of the search itself, not just of the timings.
const SEED = Number(process.env.SEED ?? 0);

const B = 1_000_000, RUNS = 10, per = [];
probe(50_000, 0);                                  // warm V8
const cpu0 = process.cpuUsage(), wall0 = process.hrtime.bigint();
for (let r = 0; r < RUNS; r++) {
  const s = process.hrtime.bigint();
  probe(B, r * B);
  per.push(Number(process.hrtime.bigint() - s) / 1e6 / B * 1000);   // us/probe
}
const cpu = process.cpuUsage(cpu0), wallMs = Number(process.hrtime.bigint() - wall0) / 1e6;
const cpuMs = (cpu.user + cpu.system) / 1000;
const US = med(per);
console.log(`per probe   sha-256 (hash-wasm)  n=${RUNS} runs x ${B.toLocaleString()}  median ${US.toFixed(4)} us  min ${Math.min(...per).toFixed(4)}  max ${Math.max(...per).toFixed(4)}`);
console.log(`cores used  ${cpuMs.toFixed(0)} ms CPU (user ${(cpu.user/1000).toFixed(0)}, sys ${(cpu.system/1000).toFixed(0)}) over ${wallMs.toFixed(0)} ms wall = ${(cpuMs/wallMs).toFixed(2)} cores`);

function solve(bits, seed) {
  const s = process.hrtime.bigint();
  let nonce = 0;
  for (;;) {
    h.init(); h.update(`t${seed}:${nonce}`);
    if (lz(h.digest('binary')) >= bits) break;
    nonce++;
  }
  return { ms: Number(process.hrtime.bigint() - s) / 1e6, probes: nonce + 1 };
}

const N = 15;
for (const bits of [14, 16, 20]) {
  const ms = [], pr = [];
  for (let i = 0; i < N; i++) { const x = solve(bits, SEED + i); ms.push(x.ms); pr.push(x.probes); }
  console.log(`full solve  ${bits} bits  n=${N}  median ${med(ms).toFixed(1)} ms  min ${Math.min(...ms).toFixed(1)}  max ${Math.max(...ms).toFixed(1)}  | probes median ${med(pr).toLocaleString()} (mean expected ${(2**bits).toLocaleString()})  | derived from per-probe: ${(2**bits * US / 1000).toFixed(1)} ms`);
}

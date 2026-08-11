// argon-bench.mjs - the memory-hard side, against the public hash-wasm package.
//
// Question: what does an Argon2id challenge charge, per probe and per solve?
// The per-probe figure does double duty: it is what a solver pays 2^bits times,
// and it is also what the server pays exactly once to verify a submitted nonce.
// The ratio between those two is the entire design.
import { argon2id } from 'hash-wasm';

const med = a => { const s=[...a].sort((x,y)=>x-y); return s.length%2 ? s[(s.length-1)/2] : (s[s.length/2-1]+s[s.length/2])/2; };

const lz = a => { let n = 0;
  for (const b of a) { if (b === 0) { n += 8; continue; }
    for (let j = 7; j >= 0; j--) { if (((b >> j) & 1) === 0) n++; else return n; } }
  return n; };

const SALT = new TextEncoder().encode('example-salt-value');
// Seeds are fixed so a run is reproducible. Change SEED between passes to draw a
// different sample of the search itself, not just of the timings.
const SEED = Number(process.env.SEED ?? 0);

const M = 32768, T = 3, P = 1, N = 15;
const opts = { salt: SALT, parallelism: P, iterations: T, memorySize: M, hashLength: 32, outputType: 'binary' };

// CPU time is taken across the whole probe loop as well as wall time. At p=1 one
// search is one thread: the ratio should sit at about 1.0, and anything near 2.0
// would mean the implementation is using lanes the parameters did not ask for.
const per = [];
const cpu0 = process.cpuUsage(), wall0 = process.hrtime.bigint();
for (let i = 0; i < N; i++) {
  const s = process.hrtime.bigint();
  await argon2id({ ...opts, password: `probe:${i}` });
  per.push(Number(process.hrtime.bigint() - s) / 1e6);
}
const cpu = process.cpuUsage(cpu0), wallMs = Number(process.hrtime.bigint() - wall0) / 1e6;
const cpuMs = (cpu.user + cpu.system) / 1000;
console.log(`per probe   argon2id ${M} KiB t=${T} p=${P}  n=${N}  median ${med(per).toFixed(1)} ms  min ${Math.min(...per).toFixed(1)}  max ${Math.max(...per).toFixed(1)}`);
console.log(`cores used  ${cpuMs.toFixed(0)} ms CPU (user ${(cpu.user/1000).toFixed(0)}, sys ${(cpu.system/1000).toFixed(0)}) over ${wallMs.toFixed(0)} ms wall = ${(cpuMs/wallMs).toFixed(2)} cores`);

async function solve(bits, seed) {
  const s = process.hrtime.bigint();
  let nonce = 0;
  for (;;) {
    const h = await argon2id({ ...opts, password: `t${seed}:${nonce}` });
    if (lz(h) >= bits) break;
    nonce++;
  }
  return { ms: Number(process.hrtime.bigint() - s) / 1e6, probes: nonce + 1 };
}

for (const bits of [4, 5, 6]) {
  const ms = [], pr = [];
  for (let i = 0; i < N; i++) { const x = await solve(bits, SEED + i); ms.push(x.ms); pr.push(x.probes); }
  console.log(`full solve  ${bits} bits  n=${N}  median ${med(ms).toFixed(0)} ms  min ${Math.min(...ms).toFixed(0)}  max ${Math.max(...ms).toFixed(0)}  | probes median ${med(pr)} (mean expected ${2**bits})`);
}

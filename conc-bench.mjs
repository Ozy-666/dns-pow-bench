// conc-bench.mjs - what several searches at once cost each other.
// Every worker does the SAME fixed number of probes, so no straggler in a shared
// queue can be billed as memory contention. Efficiency is throughput at K workers
// divided by K times the single-worker throughput.
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';
import { cpus } from 'os';

if (!isMainThread) {
  const { algo, probes, seed } = workerData;
  const lz = a => { let n = 0;
    for (const b of a) { if (b === 0) { n += 8; continue; }
      for (let j = 7; j >= 0; j--) { if (((b >> j) & 1) === 0) n++; else return n; } }
    return n; };
  const run = async () => {
    let acc = 0;
    if (algo === 'argon2id') {
      const { argon2id } = await import('hash-wasm');
      const SALT = new TextEncoder().encode('example-salt-value');
      parentPort.postMessage('ready');
      await new Promise(r => parentPort.once('message', r));
      const s = process.hrtime.bigint();
      for (let i = 0; i < probes; i++)
        acc += lz(await argon2id({ password: `w${seed}:${i}`, salt: SALT, parallelism: 1,
          iterations: 3, memorySize: 32768, hashLength: 32, outputType: 'binary' }));
      parentPort.postMessage({ ms: Number(process.hrtime.bigint() - s) / 1e6, acc });
    } else {
      const { createSHA256 } = await import('hash-wasm');
      const h = await createSHA256();
      parentPort.postMessage('ready');
      await new Promise(r => parentPort.once('message', r));
      const s = process.hrtime.bigint();
      for (let i = 0; i < probes; i++) { h.init(); h.update(`w${seed}:${i}`); acc += lz(h.digest('binary')); }
      parentPort.postMessage({ ms: Number(process.hrtime.bigint() - s) / 1e6, acc });
    }
  };
  run();
} else {
  const run = (algo, K, probes) => new Promise(resolve => {
    const ws = [], done = [];
    let ready = 0;
    for (let k = 0; k < K; k++) {
      const w = new Worker(new URL(import.meta.url), { workerData: { algo, probes, seed: k } });
      ws.push(w);
      w.on('message', m => {
        if (m === 'ready') { if (++ready === K) { const t0 = process.hrtime.bigint();
            ws.forEach(x => x.postMessage('go')); resolve.t0 = t0; } return; }
        done.push(m);
        if (done.length === K) {
          const wall = Number(process.hrtime.bigint() - resolve.t0) / 1e6;
          ws.forEach(x => x.terminate());
          resolve({ wall, rate: (K * probes) / (wall / 1000) });
        }
      });
    }
  });

  const med = a => { const s=[...a].sort((x,y)=>x-y); return s.length%2 ? s[(s.length-1)/2] : (s[s.length/2-1]+s[s.length/2])/2; };
  const REPS = 8;
  console.log(`cores: ${cpus().length}, reps: ${REPS} per configuration, medians reported`);
  for (const [algo, probes] of [['argon2id', 20], ['sha256', 400000]]) {
    let base = null;
    for (const K of [1, 2, 4, 8]) {
      const rates = [];
      for (let i = 0; i < REPS; i++) rates.push((await run(algo, K, probes)).rate);
      const rate = med(rates);
      if (K === 1) base = rate;
      console.log(`${algo.padEnd(9)} K=${K}  median ${rate.toFixed(1)} probes/s  (min ${Math.min(...rates).toFixed(1)}, max ${Math.max(...rates).toFixed(1)})  efficiency ${(rate / (K * base) * 100).toFixed(0)}%`);
    }
  }
}

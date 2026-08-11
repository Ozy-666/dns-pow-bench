# Published results

## dnsdoh.art, 11 August 2026

The run behind [Compute-hard versus memory-hard proof of
work](https://dnsdoh.art/guides/compute-vs-memory-hard-proof-of-work.html).

Three passes of the whole suite, back to back, each with a different seed so the search
itself is sampled afresh rather than only the timings. One host: 4 cores, Node v22.23.2,
hash-wasm 4.12.0, Argon2id at 32 MiB with three passes and one lane. It is a working
server carrying live traffic, not an idle bench box - each file records the load average
at its start and end, which ran between 6.75 and 7.93.

`pass-4-cpu.txt` is a fourth pass on a later revision of the scripts, which reports CPU
time alongside wall time. Passes 1 to 3 came from the revision immediately before that
instrumentation was added; the timing code is identical.

---

## What held still, and what did not

This is the most useful thing in the directory, and it decides which figures are worth
quoting at all.

**Per-probe cost is stable.** Across three passes:

| | pass 1 | pass 2 | pass 3 | median | spread |
|---|---|---|---|---|---|
| SHA-256, per probe | 1.0995 µs | 1.1003 µs | 1.1244 µs | **1.1003 µs** | 2.3 % |
| Argon2id 32 MiB t=3 p=1, per probe | 158.2 ms | 160.8 ms | 162.4 ms | **160.8 ms** | 2.7 % |

A fourth pass on an otherwise idle host (load 0.16, against 6.75 to 7.93 at the start of
the others) landed at 1.0880 µs and 162.2 ms - inside the same 2 to 3 % band. Read the
load figures in the headers with care: they are a one-minute decaying average, so what
they mostly record is the eight-worker concurrency phase of the *previous* pass still
draining, not competition during the measurement itself. The per-probe loops effectively
ran with the machine to themselves either way. What pass 4 establishes is that the figure
reproduces across two different host conditions, which is a weaker and more supportable
claim than immunity to load.

Ratio at these parameters: **about 146,000 to one**. That figure is a ratio of two
*implementations*, not a constant of the algorithms. Against a compiled searcher that
keeps the loop inside wasm and crosses into JavaScript once per batch rather than once per
probe, the same Argon2id figure sits against 0.3997 µs and the ratio is about 387,000. A
real attacker uses the fast searcher; a reader running `sha-bench.mjs` gets the slow one.
Both numbers are honest and they differ by 2.6x, which is why the implementation has to be
stated whenever the ratio is.

**Concurrency efficiency is stable.** Throughput at K workers as a fraction of K times the
single-worker throughput, 8 repetitions per configuration per pass:

| searches at once | Argon2id | SHA-256 |
|---|---|---|
| 2 | 65 %, 65 %, 65 % | 96 %, 91 %, 95 % |
| 4 (= cores) | 49 %, 49 %, 49 % | 82 %, 78 %, 81 % |
| 8 | 24 %, 24 %, 23 % | 40 %, 39 %, 40 % |

Argon2id reproduces to the percentage point across all three passes. The four-worker row
is the one that matters: single-threaded WASM Argon2id keeps 49 % of its throughput when
four searches run on four cores, against 81 % for SHA-256. The penalty for having several
tabs solving at once lands harder on the memory-hard side.

**One search is one core.** `pass-4-cpu.txt` reports CPU time beside wall time for the
probe loop:

```
sha-256    10 960 ms CPU over 10 949 ms wall = 1.00 cores
argon2id    2 655 ms CPU over  2 471 ms wall = 1.07 cores   (user 1 950, sys 705)
```

At `p=1` Argon2id occupies a single core, as the parameter says it should. The 0.07 above
one is Node's own background threads - garbage collection and the compiler - not Argon2
lanes; hash-wasm is single-threaded WebAssembly with no `SharedArrayBuffer` or pthread
support, so even `p>1` would compute its lanes sequentially in one thread, changing the
digest and not the core count.

The part worth taking away is the split: **705 of Argon2id's 2 655 CPU-ms are system
time**, 27 %, against 74 of 10 960 for SHA-256, under 1 %. That is the cost of mapping and
touching 32 MiB for every probe. A memory-hard function is not pure userspace arithmetic,
and a wall-clock figure hides where the work actually goes.

**Full-solve medians are not stable, and no amount of care makes them so.** Same machine,
same parameters, 15 complete searches each, three passes:

| median solve | pass 1 | pass 2 | pass 3 | worst single run seen |
|---|---|---|---|---|
| Argon2id, 4 bits | 1,122 ms | 1,901 ms | 1,522 ms | 7,680 ms |
| Argon2id, 5 bits | 2,071 ms | 4,650 ms | 1,823 ms | 31,767 ms |
| Argon2id, 6 bits | 6,263 ms | 4,838 ms | 6,758 ms | 48,818 ms |
| SHA-256, 14 bits | 24.4 ms | 10.8 ms | 12.4 ms | 114.2 ms |
| SHA-256, 16 bits | 54.2 ms | 60.2 ms | 75.0 ms | 345.6 ms |
| SHA-256, 20 bits | 854.2 ms | 629.8 ms | 390.7 ms | 8,275.9 ms |

The four-bit median ranges from 1,122 to 1,901 ms - a 69 % spread between passes of the
same measurement. In pass 2, the five-bit median (4,650 ms) and the six-bit median
(4,838 ms) are indistinguishable: an entire difficulty bit disappeared into sampling
error. And a twenty-bit SHA-256 search whose median is 391 ms produced a single run of
8,276 ms in the same fifteen, 21 times its own median.

The explanation is not the load on the host, because the per-probe costs above were taken
under the same load and moved by 2 %. It is the distribution. The number of probes to a
solution is geometric, its standard deviation is as large as its mean, and a median of
fifteen draws is a noisy estimator of a heavy-tailed quantity.

## The compute tier, measured rather than derived

`pass-5-compute-measured.txt`. The article this repository backs spent its first four days
publishing the compute tier as arithmetic - `2^bits` multiplied by the per-probe cost -
because the only real searches available were Argon2id's. The compiled searcher exposes a
solve entry point, so they can simply be run: fifteen independent searches per difficulty,
a different token each time.

| difficulty | derived mean | **measured median** | slowest of 15 |
|---|---|---|---|
| 14 bits | 6.2 ms | 7.0 ms | 40.9 ms |
| 16 bits | 24.8 ms | 19.7 ms | 75.7 ms |
| 20 bits | 396.2 ms | 215.0 ms | 1.27 s |
| 26 bits | 25.36 s | **19.07 s** | **64.44 s** |

Two things fall out. The measured medians sit below the derived means, as they must - the
mean of a geometric trial count is about 1.44 times its median - and the ratio wanders
between 1.13 and 0.54 across four difficulties because fifteen samples is fifteen samples.
And the tail is worse than the headline: a 26-bit challenge whose median is 19 seconds
made one search in fifteen wait more than a minute.

**What to take from that:** quote per-probe costs and efficiency ratios. Treat any
single full-solve median as an order of magnitude, always print the maximum beside it, and
never let a difficulty comparison rest on medians from one pass of fifteen.

# dns-pow-bench

What a proof-of-work challenge actually charges, and to whom: cost per probe, cost of a
full solve including its tail, and what happens when several searches run at once, for a
**compute-bound (SHA-256)** and a **memory-hard (Argon2id)** work function in the same
engine.

It exists because a site operator putting a proof of work in front of traffic has exactly
two knobs - which work function, and how many bits - and both are normally set from
folklore. These scripts turn "memory-hard is better" into a price you can check on your
own hardware before you inflict it on your users.

The numbers it produced for dnsdoh.art are published, with the reasoning and the
corrections, in [Compute-hard versus memory-hard proof of
work](https://dnsdoh.art/guides/compute-vs-memory-hard-proof-of-work.html). Raw output
from that run is in [`results/`](results/).

---

## What it measures

| Script | Question it answers | Knob it moves |
|---|---|---|
| `sha-bench.mjs` | What does a SHA-256 probe cost, and what does a full solve really take? | how many bits |
| `argon-bench.mjs` | The same two, for Argon2id at a given memory size | which work function |
| `conc-bench.mjs` | With several searches at once, who pays: the fleet, or the person with six tabs open? | which work function |
| `wasm-bench.mjs` | Per-probe cost and real full solves for a compiled searcher that keeps the loop inside wasm | how many bits |

Two numbers do most of the work.

**The per-probe cost is the asymmetry.** A solver pays it `2^bits` times; the server pays
it exactly once, to recompute the hash for the nonce that was submitted. Verification is
constant in the size of the search, which is what makes the whole arrangement affordable
to operate. Divide one by the other and you have the trade you are actually making.

**The maximum matters more than the median.** The number of probes to a solution is
geometrically distributed, so a full-solve median tells you very little on its own. In
[`results/`](results/), six bits of Argon2id has a median between 4.8 and 6.8 seconds
depending on which pass you read, and a worst single run of 48.8 seconds. The median is
what you design for; the maximum is what makes someone close the tab. Every table here
prints both, and nothing should be quoted from a single run - three passes of the same
measurement moved the four-bit median by 69 %.

---

## Requirements

Node 18 or newer, and one public package.

```bash
npm install hash-wasm
```

Nothing else. No root, no network namespace, no access to anyone's deployment. Argon2id at
32 MiB needs about 32 MiB of resident memory per concurrent search, so `conc-bench.mjs`
at eight workers wants a spare 256 MiB.

## Running it

```bash
node sha-bench.mjs      # ~30 s
node argon-bench.mjs    # ~5 min, dominated by the 6-bit solves
node conc-bench.mjs     # ~4 min, 8 repetitions per configuration
```

`SEED` changes which nonces the searches start from, so repeated passes sample the search
itself rather than only the timings. `results/run-all.sh` runs the suite three times at
three seeds, which is the minimum worth drawing a conclusion from:

```bash
SEED=100 node argon-bench.mjs
./results/run-all.sh
```

`wasm-bench.mjs` needs a WebAssembly module that keeps the search loop inside wasm and
exports `token_ptr()`, `set_tlen(i32)` and `solve(bits, from, n)`:

```bash
node wasm-bench.mjs ./pow.wasm
```

No such module ships here. dnsdoh.art's challenge gateway serves one to every client it
challenges, and any module with those three exports works. The script is included because
the published SHA-256 per-probe figure came from it, and a benchmark whose harness is
secret is not a benchmark.

---

## Reading the output

### Probe counts are deterministic; only the timings are a sample

Each solve uses a fixed seed, so run the script twice and the probe counts are identical -
the same fifteen draws from the same distribution, not thirty. What varies between runs is
wall-clock time. If you want a fresh sample of the *search*, change the seeds.

### Efficiency, and the trap underneath it

`conc-bench.mjs` gives every worker the same fixed number of probes and starts them
together behind a barrier. Efficiency is throughput at K workers divided by K times the
single-worker throughput.

The obvious alternative - a shared work queue of solves, stopped when the last one lands -
produces numbers that are wrong in an interesting way. One unlucky straggler holds the
window open while finished workers idle, and that idle time gets billed as memory
contention. It is not subtle: it made scaling efficiency *recover* from 56 % at two
workers to 80 % at four, which no contention effect can do, and a later variant reported
137 %, which is impossible. Neither was caught by anything failing. Both were caught by a
number that could not be true. That mistake reached publication and is
[corrected](https://dnsdoh.art/guides/compute-vs-memory-hard-proof-of-work.html) on the
page.

### Derived is not measured

`wasm-bench.mjs` prints solve times derived as `2^bits x per-probe cost`. Those are
expectations, and they are *means*, while every measured table here reports *medians* - for
a geometric trial count the mean is about 1.45x the median. Do not put a derived mean in
the same table as a measured median. We did, and had to correct it.

---

## Licence

Code: **BSD 2-Clause**, see [LICENSE](LICENSE).

The measurements in [`results/`](results/) are published under
**[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)**: reuse them, including
commercially, with credit to dnsdoh.art and a link to the page they came from.

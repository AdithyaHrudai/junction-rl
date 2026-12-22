# Parallel rollout evaluation

[Overview](../README.md) · [Kernel](../junction/parallel.py) · [Harness](../benchmarks/performance.py) · [Raw timings](../benchmarks/results/cpu.json)

The workload is a batch of independent 15-minute simulations controlled by the distilled PPO tree. The benchmark measures the time to turn a resident NumPy demand array and tree into five host-side metric arrays. It excludes traffic generation, model loading, first-call compilation and dashboard rendering. Neural training and inference use separate code paths.

## CPU measurements

The test used an AMD EPYC 9V74 host with a two-CPU quota, Python 3.12.14, NumPy 2.3.5, Numba 0.63.1 and the OpenMP threading layer. Each batch has 1,024 episodes, 921,600 simulated seconds and 184,320 signal decisions. The four demand patterns have equal representation. The random seed is 12345.

| Evaluator | Median batch time | Episodes/s | Relative to NumPy |
| --- | ---: | ---: | ---: |
| Vectorized NumPy | 225.41 ms | 4,543 | 1.00× |
| Compiled CPU, 1 thread | 37.69 ms | 27,167 | 5.98× |
| Compiled CPU, 2 threads | 32.65 ms | 31,362 | 6.90× |

Each number uses seven measured calls after warm-up. Going from one to two OpenMP threads gives **1.15×** on this host. Most of the difference from NumPy already appears at one thread. The compiled evaluator fuses state updates and tree traversal and omits the training reward and replay frames. The experiment changes several factors at once, so it cannot isolate a compiler-only gain. The timing samples come from one shared machine and do not establish cluster scaling.

```bash
python -m pip install -r requirements-hpc.txt
export OPENBLAS_NUM_THREADS=1 NUMBA_THREADING_LAYER=omp NUMBA_NUM_THREADS=2
python -m benchmarks.performance --batch 1024 --repeats 7 --threads 1 2
NUMBA_ENABLE_CUDASIM=1 python -m unittest discover -s tests -p test_parallel.py -v
```

## CPU and GPU memory access

Each trajectory depends on its own previous queue and phase state. Parallelism runs across episodes. No thread updates another thread's counters. The CPU and CUDA implementations compile a shared scalar function. It walks a packed tree, keeps four queues and four flow estimates, and writes wait, departures, peak queue and switch count. Host reductions convert wait into mean queue and delay.

| Backend | Physical order of arrival counts | Scheduling |
| --- | --- | --- |
| CPU | Episode, time, approach | Numba `prange` assigns independent episodes to workers. Consecutive ticks of an episode are adjacent. |
| CUDA | Time, approach, episode | One thread per episode and 128 threads per block. Threads in a warp read adjacent 16-bit counts for a given tick and approach. A guard handles partial blocks. |

The CPU view changes strides without a second materialization. Both paths validate counts before narrowing to signed 16-bit integers. The implementation uses double precision for flow thresholds and 64-bit output counters. Tree traversal can diverge within a warp. Per-thread scratch arrays may also generate local memory traffic. Profile these costs before tuning block size or precision.

## CUDA verification

The kernel passed Numba CUDA simulator parity tests on a CPU. An offline CUDA 12.6 build generated PTX and assembled an **sm_80** binary. The assembler reported 54 registers, a 160-byte stack frame and zero spill loads or stores. These are compilation diagnostics. Hardware execution, occupancy and GPU speedup remain unmeasured.

With the CUDA 12.6 toolkit available, set `CUDA_HOME` to the toolkit root and make NVVM, libdevice, libcudart and ptxas discoverable. The [offline compiler](../benchmarks/compile_cuda.py) explicitly supplies compute capability 8.0 to Numba's nested function compiler on systems without a driver. It uses the real NVVM compiler and assembler.

```bash
unset NUMBA_ENABLE_CUDASIM
python -m benchmarks.compile_cuda > /tmp/junction.ptx
ptxas -v -arch=sm_80 /tmp/junction.ptx -o /tmp/junction.cubin
```

On a CUDA host with a compatible NVIDIA driver, run the hardware tests and benchmark in a fresh process.

```bash
unset NUMBA_ENABLE_CUDASIM
python -m unittest discover -s tests -p test_parallel.py -v
python -m benchmarks.performance --backend cuda --batch 4096 --repeats 7
```

The harness refuses CUDA timing under simulation. It checks exact per-episode parity before measurement and includes layout conversion, allocation, transfers, kernel execution, synchronization, copy-back and host metrics. For hardware analysis, use Nsight Systems to separate transfer time from compute and Nsight Compute to inspect warp divergence and local memory traffic. Record GPU model, driver, toolkit, batch size and timing scope with any published result.

// Repeat NumPy default_rng(integer) traffic streams in the browser.
// SeedSequence with a four-word pool for the simulator's unsigned seeds.
// Reference: numpy/random/bit_generator.pyx and PCG XSL RR 128/64.
function seedWords(seed) {
  let factor = 0x43b0d7e5;
  function scramble(x) {
    x ^= factor;
    factor = Math.imul(factor, 0x931e8875);
    x = Math.imul(x, factor);
    return x ^ (x >>> 16);
  }
  const pool = [seed, 0, 0, 0].map(scramble);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      if (i === j) continue;
      const x =
        Math.imul(0xca01f9dd, pool[j]) -
        Math.imul(0x4973f715, scramble(pool[i]));
      pool[j] = x ^ (x >>> 16);
    }
  }
  factor = 0x8b51f9dd;
  const words = [...pool, ...pool].map((v) => {
    const x = v ^ factor;
    factor = Math.imul(factor, 0x58f38ded);
    const y = Math.imul(x, factor);
    return BigInt((y ^ (y >>> 16)) >>> 0);
  });
  const pair = (i) => words[i] + (words[i + 1] << 32n);
  return [(pair(0) << 64n) + pair(2), (pair(4) << 64n) + pair(6)];
}

export function uniformGenerator(seed) {
  const [start, sequence] = seedWords(seed);
  const increment = BigInt.asUintN(128, 2n * sequence + 1n);
  const advance = (s) =>
    BigInt.asUintN(
      128,
      s * 47026247687942121848144207491837523525n + increment,
    );
  let state = advance(start + increment);
  return () => {
    state = advance(state);
    const x = BigInt.asUintN(64, (state >> 64n) ^ state);
    const rotation = state >> 122n;
    const bits = BigInt.asUintN(64, (x >> rotation) | (x << (64n - rotation)));
    return Number(bits >> 11n) / 2 ** 53;
  };
}

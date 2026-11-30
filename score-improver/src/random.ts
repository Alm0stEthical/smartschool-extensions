// biome-ignore-all lint/suspicious/noBitwiseOperators: a hash and a PRNG are bit operations.

/** Small seeded generator (FNV-1a hash into mulberry32). Not for security, only for stable fake scores. */
export function seededRandom(seed: string): () => number {
	let state = 0x81_1c_9d_c5;
	for (let i = 0; i < seed.length; i += 1) {
		state = Math.imul(state ^ seed.charCodeAt(i), 0x01_00_01_93);
	}
	return () => {
		state = (state + 0x6d_2b_79_f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/**
 * The seeded generator of rules/sentence-composition. Every implementation must draw the same
 * numbers from the same seed, so these functions are part of the shared examples.
 */

/** mulberry32: a 32-bit seed gives a sequence of numbers in [0, 1). */
export function generator(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** The seed of sentence `k` of a series: splitmix32 of the series seed xor k, so it does not depend on the sentences before it. */
export function seedOf(seed: number, k: number): number {
	let z = ((seed ^ k) + 0x9e3779b9) >>> 0;
	z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
	z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
	return (z ^ (z >>> 16)) >>> 0;
}

/** An index below `count`, drawn from the generator. */
export const pick = (next: () => number, count: number): number => Math.floor(next() * count);

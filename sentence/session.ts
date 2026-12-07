/**
 * Practice sessions (practice/sessions): a session id fixes every exercise of a session, so a link
 * gives the same exercises in any browser and after later releases. Exercise `k` depends only on
 * the id and `k`. Changing what a `v1` id draws breaks every link made with it: such a change
 * needs a new version, `v2`, while `v1` stays readable.
 */
import type { Forms, Parts, Problem, Token } from './compose';
import { exercise, type Exercise, type ExerciseTypeId } from './exercises';
import { generator, pick, seedOf } from './random';

/** The exercise types of a `v1` id, by bit. A later type is appended, never inserted. */
export const SESSION_TYPES: ExerciseTypeId[] = ['fill-verb', 'fill-group'];

export const MAX_EXERCISES = 50;

export type Session = {
	/** The release name, a decimal number. */
	release: string;
	/** Chosen types, in the order of SESSION_TYPES. */
	types: ExerciseTypeId[];
	/** Chosen verbs as positions in the release's verb list, ascending. */
	verbs: number[];
	count: number;
	/** 32 bits. */
	seed: number;
};

/** Bit positions set in a hexadecimal string, read four bits at a time so the set may outgrow 53 bits. */
function bitsOf(hex: string): number[] {
	const bits: number[] = [];
	for (let digit = 0; digit < hex.length; digit++) {
		const value = parseInt(hex.charAt(hex.length - 1 - digit), 16);
		for (let bit = 0; bit < 4; bit++) if (value & (1 << bit)) bits.push(digit * 4 + bit);
	}
	return bits;
}

function hexOf(bits: number[]): string {
	const digits: number[] = [];
	for (const bit of bits) {
		const digit = Math.floor(bit / 4);
		while (digits.length <= digit) digits.push(0);
		digits[digit] |= 1 << bit % 4;
	}
	let hex = '';
	for (let i = digits.length - 1; i >= 0; i--) hex += digits[i].toString(16);
	return hex;
}

const ID = /^v1\.([1-9][0-9]*)\.([1-9a-f][0-9a-f]*)-([1-9a-f][0-9a-f]*)-([1-9][0-9]?)\.([1-9a-z][0-9a-z]{0,6}|0)$/;

/** The session an id names, or null when the id is not a `v1` id in its one written form. */
export function parseSessionId(id: string): Session | null {
	const match = ID.exec(id);
	if (!match) return null;
	const typeBits = bitsOf(match[2]);
	if (typeBits.some((bit) => bit >= SESSION_TYPES.length)) return null;
	const count = Number(match[4]);
	const seed = parseInt(match[5], 36);
	if (count > MAX_EXERCISES || seed > 0xffffffff) return null;
	return { release: match[1], types: typeBits.map((bit) => SESSION_TYPES[bit]), verbs: bitsOf(match[3]), count, seed };
}

export function sessionId(session: Session): string {
	const types = hexOf(session.types.map((type) => SESSION_TYPES.indexOf(type)));
	return `v1.${session.release}.${types}-${hexOf(session.verbs)}-${session.count}.${(session.seed >>> 0).toString(36)}`;
}

export type SessionVerb = { parts: Parts; forms: Forms };

export type SessionExercise = { verb: number; exercise: Exercise; sentence: Token[] } | { verb: number; problems: Problem[] };

/**
 * Exercise `k` of a session. `verb` gives the parts and forms of a verb by its position in the
 * release's verb list. The verb and the type are drawn from `seedOf(seed, k)`; a type with no
 * target in the sentence gives way to the other chosen types, in the order of SESSION_TYPES.
 */
export function sessionExercise(session: Session, verb: (position: number) => SessionVerb, k: number): SessionExercise {
	const seed = seedOf(session.seed, k);
	const next = generator(seed);
	const position = session.verbs[pick(next, session.verbs.length)];
	const first = session.types[pick(next, session.types.length)];
	const { parts, forms } = verb(position);
	let problems: Problem[] = [];
	for (const type of [first].concat(session.types.filter((t) => t !== first))) {
		const made = exercise(parts, forms, {}, seedOf(seed, 1), type);
		if ('exercise' in made) return { verb: position, exercise: made.exercise, sentence: made.sentence! };
		problems = made.problems;
		if (!problems.every((p) => p.reason === 'no target')) break;
	}
	return { verb: position, problems };
}

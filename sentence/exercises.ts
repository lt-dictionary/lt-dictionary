/**
 * Exercise types (practice/exercises): each makes an exercise from one composed sentence, so an
 * exercise stores no form of its own.
 */
import { type Case, type GrammaticalNumber, inflectPhrase, type PhraseWord } from './agreement';
import { compose, type Choices, type Forms, type Parts, type Problem, type Token } from './compose';
import { generator, pick, seedOf } from './random';
import { removeStress } from './text';

export type ExerciseTypeId = 'fill-verb' | 'fill-group';
export type HintType = 'base_form' | 'group_nominative';

/** What a target blanks: the verb, `{ group: 0, role: 'verb' }`, or the noun group of a slot. */
export type Target = { group: number; role: string };

export type Shown = { text: string } | { blank: true };

export type Exercise = {
	type: ExerciseTypeId;
	target: Target;
	/** The sentence in order, the blanked tokens replaced by one blank. */
	shown: Shown[];
	/** For each blanked token in order, every stressed variant of its cell. */
	answer: string[][];
	hint: { type: HintType; text: string };
};

export type Made = { exercise: Exercise } | { problems: Problem[] };

export type ExerciseType = {
	id: ExerciseTypeId;
	targets(sentence: Token[]): Target[];
	build(sentence: Token[], target: Target, forms: Forms): Made;
};

/** The tokens a target blanks; a preposition, which has no case, stays visible. */
const blanked = (sentence: Token[], target: Target) =>
	sentence.filter((t) => t.group === target.group && t.role === target.role && (target.role === 'verb' || t.case !== undefined));

function made(type: ExerciseTypeId, sentence: Token[], target: Target, hint: Exercise['hint']): Made {
	const blanks = blanked(sentence, target);
	const shown: Shown[] = [];
	for (const token of sentence) {
		if (blanks.indexOf(token) < 0) shown.push({ text: token.text });
		else if (token === blanks[0]) shown.push({ blank: true });
	}
	return { exercise: { type, target, shown, answer: blanks.map((t) => t.variants), hint } };
}

export const fillVerb: ExerciseType = {
	id: 'fill-verb',
	targets: (sentence) => (sentence.some((t) => t.role === 'verb') ? [{ group: 0, role: 'verb' }] : []),
	build(sentence, target, forms) {
		const verb = blanked(sentence, target)[0];
		if (!verb) return { problems: [{ reason: 'no target', message: 'the sentence has no verb' }] };
		const infinitive = (forms.cells(verb.lemma)['conjugation.infinitive'] || [])[0];
		if (!infinitive) return { problems: [{ reason: 'missing cell', message: `${verb.plain} has no cell conjugation.infinitive` }] };
		return made('fill-verb', sentence, target, { type: 'base_form', text: infinitive });
	}
};

export const fillGroup: ExerciseType = {
	id: 'fill-group',
	targets(sentence) {
		const result: Target[] = [];
		for (const t of sentence) if (t.group > 0 && !result.some((r) => r.group === t.group)) result.push({ group: t.group, role: t.role });
		return result;
	},
	build(sentence, target, forms) {
		const group = blanked(sentence, target);
		if (!group.length) return { problems: [{ reason: 'no target', message: `the sentence has no group ${target.group}` }] };
		// The head is the group's last word; the words before it agree with it in its gender.
		const head = group[group.length - 1];
		const words: PhraseWord[] = group.slice(0, -1).map((t): PhraseWord => ({ role: 'agree', pos: 'adjective', declension: 'plain', cells: forms.cells(t.lemma) }));
		words.push({ role: 'head', gender: head.gender!, cells: forms.cells(head.lemma) });
		const phrase = inflectPhrase(words, { number: head.number as GrammaticalNumber, case: 'nominative' as Case });
		if ('problems' in phrase) return { problems: phrase.problems.map((p) => ({ reason: p.reason, message: `the nominative of ${head.plain}: ${p.reason}${p.cell ? ` ${p.cell}` : ''}` })) };
		return made('fill-group', sentence, target, { type: 'group_nominative', text: phrase.forms[0] });
	}
};

export const EXERCISE_TYPES: Record<ExerciseTypeId, ExerciseType> = { 'fill-verb': fillVerb, 'fill-group': fillGroup };

/**
 * Composes the sentence and makes an exercise of the type from it. A type with several targets
 * picks one from `seedOf(seed, 1)`, so the pick does not shift the sentence's own draws.
 */
export function exercise(parts: Parts, forms: Forms, choices: Choices, seed: number, type: ExerciseTypeId): Made & { sentence?: Token[] } {
	const composed = compose(parts, forms, choices, seed);
	if ('problems' in composed) return composed;
	const kind = EXERCISE_TYPES[type];
	const targets = kind.targets(composed.sentence);
	if (!targets.length) return { problems: [{ reason: 'no target', message: `the sentence has no target for ${type}` }] };
	const target = targets[pick(generator(seedOf(seed, 1)), targets.length)];
	const result = kind.build(composed.sentence, target, forms);
	return 'problems' in result ? result : { exercise: result.exercise, sentence: composed.sentence };
}

const prepared = (text: string) => removeStress(text).toLowerCase().trim().replace(/\s+/g, ' ');

/** Whether an answer is right: stress marks, letter case and extra spaces do not count, other letters do. */
export function check(ex: Exercise, input: string): boolean {
	const given = prepared(input);
	let joined = [''];
	for (const variants of ex.answer) {
		const next: string[] = [];
		for (const start of joined) for (const form of variants) next.push(start ? `${start} ${form}` : form);
		joined = next;
	}
	return joined.some((answer) => prepared(answer) === given);
}

/** The exercise as text: the blank as `___`, followed by the hint in brackets when asked. */
export function exerciseText(ex: Exercise, { hint = false }: { hint?: boolean } = {}): string {
	const words = ex.shown.map((s) => ('blank' in s ? (hint ? `___ (${ex.hint.text})` : '___') : s.text));
	const joined = words.join(' ');
	return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}

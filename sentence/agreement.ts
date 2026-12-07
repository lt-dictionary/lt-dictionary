/**
 * Phrase agreement (rules/phrase-agreement), implemented again for the engine, which may import no
 * package. The project's inflection rules hold the other implementation, and both must reproduce
 * the rule's one shared examples file.
 */

/** Forms by cell path, main form first. */
export type Cells = Record<string, string[]>;

export type Gender = 'masculine' | 'feminine';
export type GrammaticalNumber = 'singular' | 'plural';
export type Case = 'nominative' | 'genitive' | 'dative' | 'accusative' | 'instrumental' | 'locative' | 'vocative';

export const NUMBERS: GrammaticalNumber[] = ['singular', 'plural'];
export const CASES: Case[] = ['nominative', 'genitive', 'dative', 'accusative', 'instrumental', 'locative', 'vocative'];

export type PhraseWord =
	| { role: 'head'; pos?: 'noun'; cells: Cells; gender: Gender; number?: GrammaticalNumber }
	| { role: 'head'; pos: 'verb'; cells: Cells }
	| { role: 'agree'; pos: 'adjective' | 'participle' | 'pronoun'; cells: Cells; declension: 'plain' | 'pronominal' }
	| { role: 'fixed'; forms: string[] }
	| { role: 'literal'; text: string };

/** A case and number for a noun head; a cell of the verb's layout for a verb head. */
export type PhraseTarget = { number: GrammaticalNumber; case: Case } | { cell: string };

export type PhraseProblem = {
	/** The word's index in the phrase; -1 for the phrase as a whole. */
	word: number;
	cell?: string;
	reason: 'no head' | 'two heads' | 'agreeing noun' | 'pronominal pronoun' | 'agreeing word with a verb head' | 'missing cell' | 'number the head lacks';
};

export type PhraseResult = { forms: string[] } | { problems: PhraseProblem[] };

type Head = Extract<PhraseWord, { role: 'head' }>;

function headIndexes(words: PhraseWord[]): number[] {
	const result: number[] = [];
	words.forEach((word, index) => {
		if (word.role === 'head') result.push(index);
	});
	return result;
}

/** Problems no target can avoid: the number of heads and what agrees with them. */
function shapeProblems(words: PhraseWord[]): PhraseProblem[] {
	const heads = headIndexes(words);
	const problems: PhraseProblem[] = [];
	if (heads.length === 0) problems.push({ word: -1, reason: 'no head' });
	for (const index of heads.slice(1)) problems.push({ word: index, reason: 'two heads' });
	const verbHead = heads.length > 0 && (words[heads[0]] as Head).pos === 'verb';
	words.forEach((word, index) => {
		if (word.role !== 'agree') return;
		if (verbHead) problems.push({ word: index, reason: 'agreeing word with a verb head' });
		// A word list read from JSON is not held to the PhraseWord type.
		else if ((word.pos as string) === 'noun') problems.push({ word: index, reason: 'agreeing noun' });
		else if (word.pos === 'pronoun' && word.declension === 'pronominal') problems.push({ word: index, reason: 'pronominal pronoun' });
	});
	return problems;
}

function cellFor(word: Head | Extract<PhraseWord, { role: 'agree' }>, head: Head, target: PhraseTarget): string {
	if ('cell' in target) return target.cell;
	if (word.role === 'head') return `declension.${target.number}.${target.case}`;
	const table = word.declension === 'pronominal' ? 'pronominalDeclension' : 'declension';
	return `${table}.${head.pos === 'verb' ? '' : head.gender}.${target.number}.${target.case}`;
}

function forms(words: PhraseWord[], head: Head, target: PhraseTarget): PhraseResult {
	if (head.pos !== 'verb' && 'number' in target && head.number !== undefined && head.number !== target.number) {
		return { problems: [{ word: words.indexOf(head), cell: `declension.${target.number}.${target.case}`, reason: 'number the head lacks' }] };
	}
	const problems: PhraseProblem[] = [];
	const options = words.map((word, index): string[] => {
		if (word.role === 'fixed') return word.forms;
		if (word.role === 'literal') return [word.text];
		const cell = cellFor(word, head, target);
		const found = word.cells[cell] || [];
		if (found.length === 0) problems.push({ word: index, cell, reason: 'missing cell' });
		return found;
	});
	if (problems.length) return { problems };
	// The last word varies fastest, so the first form joins every word's main form.
	let joined = [''];
	for (const list of options) {
		const next: string[] = [];
		for (const start of joined) for (const form of list) next.push(start ? `${start} ${form}` : form);
		joined = next;
	}
	return { forms: joined.filter((form, index) => joined.indexOf(form) === index) };
}

export function inflectPhrase(words: PhraseWord[], target: PhraseTarget): PhraseResult {
	const problems = shapeProblems(words);
	if (problems.length) return { problems };
	return forms(words, words[headIndexes(words)[0]] as Head, target);
}

/** The phrase in its head's layout: every case of every number a noun head has, or every verb cell but the declined participles. */
export function phraseParadigm(words: PhraseWord[]): { cells: Cells; problems: PhraseProblem[] } {
	const problems = shapeProblems(words);
	if (problems.length) return { cells: {}, problems };
	const head = words[headIndexes(words)[0]] as Head;
	const targets: { path: string; target: PhraseTarget }[] = [];
	if (head.pos === 'verb') {
		for (const path of Object.keys(head.cells)) if (path.indexOf('participles.') !== 0) targets.push({ path, target: { cell: path } });
	} else {
		for (const number of head.number ? [head.number] : NUMBERS) {
			for (const c of CASES) targets.push({ path: `declension.${number}.${c}`, target: { number, case: c } });
		}
	}
	const cells: Cells = {};
	for (const { path, target } of targets) {
		const result = forms(words, head, target);
		if ('forms' in result) cells[path] = result.forms;
		else problems.push(...result.problems);
	}
	return { cells, problems };
}

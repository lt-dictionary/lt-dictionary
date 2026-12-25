/**
 * rules/sentence-composition: a sentence `subject (marker) verb slots…` composed from a verb frame
 * and its sentence parts (subjects, time markers, modifiers), with every form taken from the caller's forms.
 */
import { type Case, type Cells, type Gender, type GrammaticalNumber, inflectPhrase, type PhraseWord } from './agreement';
import { generator, pick, seedOf } from './random';
import { removeStress } from './text';

export type Reference = { id: string; label: string };
export type Slot = { role: string; case: string; number?: string; preposition?: Reference; fillers: (Reference | { category: string })[] };
export type Frame = { verb: Reference; slots: Slot[] };
export type Modifier = Reference & { kind: 'determiner' | 'adjective' };
export type Tense = 'present' | 'past' | 'future';
export type Person = 'first' | 'second' | 'third';
export type Subject = Reference & { cell: string; person: Person; number: GrammaticalNumber };

export const TENSES: Tense[] = ['present', 'past', 'future'];

export type Parts = {
	frame: Frame;
	/** Modifiers by the id of their head noun. */
	modifiers: Record<string, Modifier[]>;
	markers: Record<Tense, Reference[]>;
	subjects: Subject[];
	/** The lemma ids of each category's members that have a lemma, in the category's order. */
	members: Record<string, string[]>;
};

export type Forms = {
	/** Every cell of a lemma, stressed variants main first; empty when the lemma has no forms. */
	cells(id: string): Cells;
	/** The lemma's base form without stress marks, and a noun's gender. */
	lemma(id: string): { plain: string; gender?: Gender } | undefined;
};

export type SlotChoice = { filler?: string; determiner?: string | null; adjective?: string | null };

/** What the caller decides; everything left out is drawn from the seed. */
export type Choices = {
	/** An index into `parts.subjects`. */
	subject?: number;
	tense?: Tense;
	/** A marker's lemma id, or null for none. */
	marker?: string | null;
	/** By slot index: the slot with its choices, or null to leave it out. */
	slots?: Record<number, SlotChoice | null>;
};

export type Token = {
	text: string;
	plain: string;
	variants: string[];
	lemma: string;
	cell: string;
	/** `ACT` for the subject, `TWHEN` for the marker, `verb`, or the role of the token's slot. */
	role: string;
	/** 0 for the subject, the marker and the verb; 1, 2, … for the slots in sentence order. */
	group: number;
	person?: Person;
	number?: GrammaticalNumber;
	tense?: Tense;
	case?: string;
	gender?: Gender;
};

export type Problem = { reason: string; message: string };
export type Composed = { sentence: Token[] } | { problems: Problem[] };

const byId = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const ids = (list: string[]) => list.slice().sort();

/** The conjugation cell of a tense for a person and number: `conjugation.past.thirdSingular`. */
export const verbCell = (tense: Tense, person: Person, number: GrammaticalNumber) =>
	`conjugation.${tense}.${person}${number.charAt(0).toUpperCase()}${number.slice(1)}`;

function isPluralOnly(cells: Cells): boolean {
	const paths = Object.keys(cells);
	return paths.some((path) => path.indexOf('declension.plural.') === 0) && !paths.some((path) => path.indexOf('declension.singular.') === 0);
}

export function compose(parts: Parts, forms: Forms, choices: Choices, seed: number): Composed {
	const next = generator(seed);
	const problems: Problem[] = [];
	const plainOf = (id: string) => {
		const lemma = forms.lemma(id);
		return lemma ? lemma.plain : id;
	};
	const { frame } = parts;

	// 1. Subject, candidates ordered by lemma id and then by cell, since ji and jis share a lemma.
	const subjects = parts.subjects.map((subject, index) => ({ subject, index })).sort((a, b) => byId(a.subject, b.subject) || (a.subject.cell < b.subject.cell ? -1 : 1));
	const subjectIndex = choices.subject !== undefined ? choices.subject : subjects[pick(next, subjects.length)].index;
	const subject = parts.subjects[subjectIndex];
	if (!subject) return { problems: [{ reason: 'unknown subject', message: `no subject has the index ${subjectIndex}` }] };

	// 2 and 3. Tense, then a marker of that tense or none.
	let tense = choices.tense;
	if (tense === undefined && choices.marker) tense = TENSES.filter((t) => parts.markers[t].some((m) => m.id === choices.marker))[0];
	if (tense === undefined) tense = TENSES[pick(next, TENSES.length)];
	const markers = parts.markers[tense].slice().sort(byId);
	let marker: Reference | undefined;
	if (choices.marker === undefined) {
		const drawn = pick(next, markers.length + 1);
		marker = drawn === 0 ? undefined : markers[drawn - 1];
	} else if (choices.marker !== null) {
		marker = markers.filter((m) => m.id === choices.marker)[0];
		if (!marker) problems.push({ reason: 'marker outside the data', message: `${plainOf(choices.marker)} is not a marker of the ${tense}` });
	}

	// 4. Slots named in the choices, exactly; without that, one slot per role or none, roles in frame order, at least one slot.
	const slotChoices = choices.slots || {};
	const roles: string[] = [];
	for (const slot of frame.slots) if (roles.indexOf(slot.role) < 0) roles.push(slot.role);
	const chosen: number[] = [];
	for (const role of roles) {
		const indexes = frame.slots.map((slot, index) => (slot.role === role ? index : -1)).filter((index) => index >= 0);
		const asked = indexes.filter((index) => slotChoices[index]);
		if (asked.length > 1) problems.push({ reason: 'two slots of one role', message: `the choices ask for ${asked.length} slots of the role ${role}` });
		if (asked.length) {
			chosen.push(asked[0]);
			continue;
		}
		const open = indexes.filter((index) => slotChoices[index] === undefined);
		if (!open.length || choices.slots !== undefined) continue;
		const drawn = pick(next, open.length + 1);
		if (drawn > 0) chosen.push(open[drawn - 1]);
	}
	if (!chosen.length && choices.slots === undefined) chosen.push(pick(next, frame.slots.length));
	chosen.sort((a, b) => a - b);
	if (problems.length) return { problems };

	const tokens: Token[] = [];
	const token = (id: string, cell: string, role: string, group: number, extra: Partial<Token> = {}): Token | undefined => {
		const variants = forms.cells(id)[cell] || [];
		if (!variants.length) {
			problems.push({ reason: 'missing cell', message: `${plainOf(id)} has no cell ${cell}` });
			return undefined;
		}
		return { text: variants[0], plain: removeStress(variants[0]), variants, lemma: id, cell, role, group, ...extra };
	};
	const push = (t: Token | undefined) => {
		if (t) tokens.push(t);
	};

	push(token(subject.id, subject.cell, 'ACT', 0, { person: subject.person, number: subject.number }));
	if (marker) push(token(marker.id, 'baseForm', 'TWHEN', 0, { tense }));
	push(token(frame.verb.id, verbCell(tense, subject.person, subject.number), 'verb', 0, { tense, person: subject.person, number: subject.number }));

	// 5. Each chosen slot: filler, then determiner or none, then adjective or none.
	chosen.forEach((index, position) => {
		const slot = frame.slots[index];
		const group = position + 1;
		const choice = slotChoices[index] || {};
		const fillers = ids(slot.fillers.reduce<string[]>((all, filler) => all.concat('id' in filler ? [filler.id] : parts.members[filler.category] || []), []));
		let head: string;
		if (choice.filler !== undefined) {
			head = choice.filler;
			if (fillers.indexOf(head) < 0) return problems.push({ reason: 'filler outside the data', message: `${plainOf(head)} does not fill the slot ${slot.role} of ${frame.verb.label}` });
		} else head = fillers[pick(next, fillers.length)];
		const number = isPluralOnly(forms.cells(head)) ? 'plural' : ((slot.number || 'singular') as GrammaticalNumber);
		const listed = (parts.modifiers[head] || []).slice().sort(byId);
		const modifier = (kind: Modifier['kind'], asked: string | null | undefined): Modifier | undefined => {
			const candidates = listed.filter((m) => m.kind === kind);
			if (asked === null) return undefined;
			if (asked !== undefined) {
				const found = candidates.filter((m) => m.id === asked)[0];
				if (!found) problems.push({ reason: 'modifier outside the data', message: `${plainOf(asked)} is not listed among the ${kind}s of ${plainOf(head)}` });
				return found;
			}
			const drawn = pick(next, candidates.length + 1);
			return drawn === 0 ? undefined : candidates[drawn - 1];
		};
		const determiner = modifier('determiner', choice.determiner);
		const adjective = modifier('adjective', choice.adjective);
		const gender = (forms.lemma(head) || {}).gender as Gender;

		const members = [determiner, adjective].filter((m): m is Modifier => m !== undefined);
		const words: PhraseWord[] = [];
		if (slot.preposition) words.push({ role: 'literal', text: (forms.cells(slot.preposition.id).baseForm || [slot.preposition.label])[0] });
		for (const m of members) words.push({ role: 'agree', pos: m.kind === 'determiner' ? 'pronoun' : 'adjective', declension: 'plain', cells: forms.cells(m.id) });
		words.push({ role: 'head', gender, cells: forms.cells(head) });
		const phrase = inflectPhrase(words, { number, case: slot.case as Case });
		if ('problems' in phrase) {
			for (const p of phrase.problems) problems.push({ reason: p.reason, message: `the group of ${plainOf(head)} in the slot ${slot.role}: ${p.reason}${p.cell ? ` ${p.cell}` : ''}` });
			return;
		}
		const features = { case: slot.case, number, gender };
		if (slot.preposition) push(token(slot.preposition.id, 'baseForm', slot.role, group));
		for (const m of members) push(token(m.id, `declension.${gender}.${number}.${slot.case}`, slot.role, group, features));
		push(token(head, `declension.${number}.${slot.case}`, slot.role, group, features));
		// The tokens hold each word's own cell; the phrase's main form is their main forms joined.
		const joined = tokens.filter((t) => t.group === group).map((t) => t.text).join(' ');
		if (joined !== phrase.forms[0]) problems.push({ reason: 'agreement differs', message: `the group ${joined} differs from its agreement ${phrase.forms[0]}` });
	});
	return problems.length ? { problems } : { sentence: tokens };
}

/** A series of sentences with nothing chosen: sentence `k` draws from `seedOf(seed, k)` alone. */
export function composeSeries(parts: Parts, forms: Forms, count: number, seed: number): Composed[] {
	const result: Composed[] = [];
	for (let k = 0; k < count; k++) result.push(compose(parts, forms, {}, seedOf(seed, k)));
	return result;
}

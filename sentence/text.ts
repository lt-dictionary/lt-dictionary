/**
 * A word without its stress marks: the combining grave, acute and tilde are removed, and the marks
 * that are letters of the alphabet (ą č ę ė į š ų ū ž) are kept, as the dictionary's own
 * orthography rules remove them.
 */
export function removeStress(word: string): string {
	return word.normalize('NFD').replace(/[\u0300\u0301\u0303]/g, '').normalize('NFC');
}

/** The sentence as text: its tokens joined by spaces, the first letter upper case, a full stop at the end. */
export function text(sentence: { text: string; plain: string }[], { stressed = true }: { stressed?: boolean } = {}): string {
	const joined = sentence.map((token) => (stressed ? token.text : token.plain)).join(' ');
	return `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
}

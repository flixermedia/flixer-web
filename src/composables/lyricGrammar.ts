export interface GrammarIssue {
	id: string;
	message: string;
	match: string;
	fixedLine?: string;
}

const CONTRACTION_FIXES: Record<string, string> = {
	im: "I'm",
	ive: "I've",
	dont: "don't",
	cant: "can't",
	wont: "won't",
	didnt: "didn't",
	doesnt: "doesn't",
	isnt: "isn't",
	wasnt: "wasn't",
	werent: "weren't",
	couldnt: "couldn't",
	wouldnt: "wouldn't",
	shouldnt: "shouldn't",
	havent: "haven't",
	hasnt: "hasn't",
	hadnt: "hadn't",
	youre: "you're",
	theyre: "they're",
	weve: "we've",
	theyve: "they've",
	theres: "there's",
	thats: "that's",
	whats: "what's",
};

const A_BEFORE_VOWEL_EXCEPTIONS = /^(?:use|used|user|using|usual|usually|unit|united|unique|uniform|universe|university|ukulele|one|once|eu)/i;
const AN_BEFORE_CONSONANT_EXCEPTIONS = /^(?:hour|hours|hourly|honest|honestly|honor|honour|heir)/i;

function preserveCase(source: string, replacement: string): string {
	if (!source) return replacement;
	if (source[0] === source[0].toUpperCase() && replacement[0] !== replacement[0].toUpperCase()) {
		return replacement[0].toUpperCase() + replacement.slice(1);
	}
	return replacement;
}

/**
 * Checks a single lyric line for common grammar, spelling/apostrophe,
 * repeated-word, and sentence-sense issues, returning actionable suggestions.
 */
export function checkLineGrammar(rawText: string): GrammarIssue[] {
	const text = rawText.trim();
	if (!text || /^\[.*\]$/.test(text) || /^[♪♫♬♩𝅘𝅥𝅮𝅘𝅥𝅯𝅘𝅥𝅰𝅘𝅥𝅱𝅘𝅥𝅲¶\s]+$/u.test(text)) {
		return [];
	}

	const issues: GrammarIssue[] = [];

	// 1. Repeated consecutive words ("the the", "I I")
	const repeatRe = /\b([A-Za-z']+)\s+\1\b/gi;
	for (const m of text.matchAll(repeatRe)) {
		issues.push({
			id: `repeat-${m.index}`,
			message: `Repeated word "${m[1]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + m[1] + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	// 2. Standalone lowercase "i" or "i'm" / "i've" / "i'll" / "i'd"
	const lowercaseIRe = /\b(i(?:'(?:m|ve|ll|d))?)\b/g;
	for (const m of text.matchAll(lowercaseIRe)) {
		if (m[1][0] !== "i") continue;
		const fixed = "I" + m[1].slice(1);
		issues.push({
			id: `cap-i-${m.index}`,
			message: `Capitalize "${fixed}"`,
			match: m[1],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	// 3. Missing apostrophes in unambiguous contractions
	const wordRe = /\b([A-Za-z]+)\b/g;
	for (const m of text.matchAll(wordRe)) {
		const lower = m[1].toLowerCase();
		const replacement = CONTRACTION_FIXES[lower];
		if (replacement) {
			const fixed = preserveCase(m[1], replacement);
			issues.push({
				id: `contraction-${m.index}`,
				message: `Use "${fixed}" instead of "${m[1]}"`,
				match: m[1],
				fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
			});
		}
	}

	// 4. "a" before vowel sound / "an" before consonant sound
	const aVowelRe = /\b(a)\s+([aeiou][a-z]{1,})\b/gi;
	for (const m of text.matchAll(aVowelRe)) {
		if (A_BEFORE_VOWEL_EXCEPTIONS.test(m[2])) continue;
		const fixedArticle = m[1] === "A" ? "An" : "an";
		issues.push({
			id: `article-an-${m.index}`,
			message: `Use "${fixedArticle} ${m[2]}" instead of "${m[0]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + `${fixedArticle} ${m[2]}` + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	const anConsonantRe = /\b(an)\s+([bcdfghjklmnpqrstvwxyz][a-z]{1,})\b/gi;
	for (const m of text.matchAll(anConsonantRe)) {
		if (AN_BEFORE_CONSONANT_EXCEPTIONS.test(m[2])) continue;
		const fixedArticle = m[1][0] === "A" ? "A" : "a";
		issues.push({
			id: `article-a-${m.index}`,
			message: `Use "${fixedArticle} ${m[2]}" instead of "${m[0]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + `${fixedArticle} ${m[2]}` + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	// 5. "could of" -> "could have"
	const modalOfRe = /\b(could|should|would|must|might)\s+of\b/gi;
	for (const m of text.matchAll(modalOfRe)) {
		const fixed = `${m[1]} have`;
		issues.push({
			id: `modal-of-${m.index}`,
			message: `Use "${fixed}" instead of "${m[0]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	// 6. Subject-verb agreement checks
	const pluralWithIsRe = /\b(I|you|we|they)\s+is\b/gi;
	for (const m of text.matchAll(pluralWithIsRe)) {
		const verb = m[1].toLowerCase() === "i" ? "am" : "are";
		const fixed = `${m[1]} ${verb}`;
		issues.push({
			id: `sv-is-${m.index}`,
			message: `"${m[0]}" usually should be "${fixed}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	const singularWithAreRe = /\b(he|she|it)\s+are\b/gi;
	for (const m of text.matchAll(singularWithAreRe)) {
		const fixed = `${m[1]} is`;
		issues.push({
			id: `sv-are-${m.index}`,
			message: `"${m[0]}" usually should be "${fixed}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	const pluralWithHasRe = /\b(I|you|we|they)\s+has\b/gi;
	for (const m of text.matchAll(pluralWithHasRe)) {
		const fixed = `${m[1]} have`;
		issues.push({
			id: `sv-has-${m.index}`,
			message: `"${m[0]}" usually should be "${fixed}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	// 7. Common homophone / comparative errors
	const compThenRe = /\b(better|more|less|rather|other|greater|faster|slower|higher|lower|sooner|later)\s+then\b/gi;
	for (const m of text.matchAll(compThenRe)) {
		const fixed = `${m[1]} than`;
		issues.push({
			id: `comp-then-${m.index}`,
			message: `Use "${fixed}" instead of "${m[0]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	const theirIsAreRe = /\b(their)\s+(is|are)\b/gi;
	for (const m of text.matchAll(theirIsAreRe)) {
		const there = preserveCase(m[1], "there");
		const fixed = `${there} ${m[2]}`;
		issues.push({
			id: `their-there-${m.index}`,
			message: `Use "${fixed}" instead of "${m[0]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	const yourWelcomeRe = /\b(your)\s+welcome\b/gi;
	for (const m of text.matchAll(yourWelcomeRe)) {
		const fixed = `${preserveCase(m[1], "you're")} welcome`;
		issues.push({
			id: `your-welcome-${m.index}`,
			message: `Use "${fixed}" instead of "${m[0]}"`,
			match: m[0],
			fixedLine: text.slice(0, m.index) + fixed + text.slice((m.index ?? 0) + m[0].length),
		});
	}

	// 8. Space before punctuation or double spaces
	const spaceBeforePunctRe = /\s+([,.;!?])/g;
	const punctMatch = spaceBeforePunctRe.exec(text);
	if (punctMatch) {
		issues.push({
			id: `punct-space-${punctMatch.index}`,
			message: `Extra space before "${punctMatch[1]}"`,
			match: punctMatch[0],
			fixedLine: text.replace(/\s+([,.;!?])/g, "$1"),
		});
	}

	if (/\s{2,}/.test(text)) {
		issues.push({
			id: "double-space",
			message: "Extra spaces between words",
			match: "  ",
			fixedLine: text.replace(/\s{2,}/g, " "),
		});
	}

	return issues;
}

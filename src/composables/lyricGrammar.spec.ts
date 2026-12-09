import { describe, expect, it } from "vitest";
import { checkLineGrammar } from "./lyricGrammar";

describe("checkLineGrammar", () => {
	it("flags repeated words and offers a fix", () => {
		const issues = checkLineGrammar("Walking down the the road");
		expect(issues).toHaveLength(1);
		expect(issues[0].message).toContain("the");
		expect(issues[0].fixedLine).toBe("Walking down the road");
	});

	it("flags a/an mismatches while respecting common exceptions", () => {
		expect(checkLineGrammar("I saw a apple")[0]?.fixedLine).toBe("I saw an apple");
		expect(checkLineGrammar("Read an book")[0]?.fixedLine).toBe("Read a book");
		expect(checkLineGrammar("Wait an hour")).toEqual([]);
		expect(checkLineGrammar("A unique day")).toEqual([]);
	});

	it("flags missing apostrophes, lowercase i, and subject-verb issues", () => {
		expect(checkLineGrammar("i dont know")[0]?.fixedLine).toBe("I dont know");
		expect(checkLineGrammar("I dont know")[0]?.fixedLine).toBe("I don't know");
		expect(checkLineGrammar("They is coming")[0]?.fixedLine).toBe("They are coming");
		expect(checkLineGrammar("You could of stayed")[0]?.fixedLine).toBe("You could have stayed");
		expect(checkLineGrammar("Better then before")[0]?.fixedLine).toBe("Better than before");
	});

	it("ignores section headers, instrumental cues, and valid lyrics", () => {
		expect(checkLineGrammar("[Chorus]")).toEqual([]);
		expect(checkLineGrammar("¶¶")).toEqual([]);
		expect(checkLineGrammar("Coffees cold on the window sill again")).toEqual([]);
	});
});

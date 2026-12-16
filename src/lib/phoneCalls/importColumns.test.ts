import { describe, expect, test } from "bun:test";
import { guessNameColumn, guessPhoneColumn, leadLinesFromSheet } from "./importColumns";

describe("guessPhoneColumn", () => {
  test("by header", () => expect(guessPhoneColumn(["Name", "Mobile Number"], [])).toBe(1));
  test("by what the cells look like", () => expect(guessPhoneColumn(["A", "B"], [["Asha", "+91 98765 43210"], ["Ravi", "91234 56789"]])).toBe(1));
  test("none", () => expect(guessPhoneColumn(["A"], [["hello"], ["world"]])).toBe(-1));
});

describe("guessNameColumn", () => {
  test("finds a name header other than the phone", () => expect(guessNameColumn(["Phone", "Full Name"], 0)).toBe(1));
  test("none", () => expect(guessNameColumn(["Phone", "City"], 0)).toBe(-1));
});

describe("leadLinesFromSheet", () => {
  test("number and name lines, empty numbers dropped", () =>
    expect(leadLinesFromSheet([["Asha, K", "98765 43210"], ["Ravi", ""], ["", "91234 56789"]], 1, 0)).toEqual(["98765 43210, Asha  K", "91234 56789"]));
  test("without a name column", () => expect(leadLinesFromSheet([["98765 43210"]], 0, -1)).toEqual(["98765 43210"]));
});

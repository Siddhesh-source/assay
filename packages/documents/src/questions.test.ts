import { describe, expect, it } from "vitest";
import { MAX_QUESTIONS, parseDelimited, parseQuestions } from "./questions";

describe("parseQuestions", () => {
  it.each<[string, string, "csv" | "text", string[]]>([
    ["one per line, keeping commas and dropping numbering", "1. Do you encrypt data at rest, in transit?\r\n\n2) MFA?\n- Backups?\nQ4: SSO?", "text", ["Do you encrypt data at rest, in transit?", "MFA?", "Backups?", "SSO?"]],
    ["a number that belongs to the question", "24 hour support?\n1.2 TLS or higher?", "text", ["24 hour support?", "1.2 TLS or higher?"]],
    ["a CSV with a Question column", '\uFEFFQuestion ID,Category,Question,Answer\n1,Access,"Is MFA on, for ""everyone""?",\n2,Data,"Two\nlines?",', "csv", ['Is MFA on, for "everyone"?', "Two lines?"]],
    ["a title row above the header", "Acme vendor review,,\nNo.,Control requirement,Response\n1,Encrypt disks,\n", "csv", ["Encrypt disks"]],
    ["no header: the longest column", "A1,Do you review access every quarter?\nA2,Do you test restores?", "csv", ["Do you review access every quarter?", "Do you test restores?"]],
    ["semicolons", "ID;Question\n1;Backups, daily?", "csv", ["Backups, daily?"]],
    ["cells pasted from a spreadsheet", "ID\tQuestion\n1\tMFA, always?", "text", ["MFA, always?"]],
  ])("reads %s", (_name, content, format, expected) => expect(parseQuestions(content, format)).toEqual(expected));

  it("refuses nothing, too many and too long, in words", () => {
    expect(() => parseQuestions(" \n \n", "text")).toThrow("We found no questions.");
    expect(() => parseQuestions("Question\n", "csv")).toThrow("We found no questions.");
    expect(() => parseQuestions(Array(MAX_QUESTIONS + 1).fill("MFA?").join("\n"), "text")).toThrow("That's 301 questions");
    expect(() => parseQuestions(`ok?\n${"x".repeat(2001)}`, "text")).toThrow("Question 2 is longer");
  });

  it("keeps empty cells and a last row without a newline", () => expect(parseDelimited('a,,"b"\r\nc', ",")).toEqual([["a", "", "b"], ["c"]]));
});

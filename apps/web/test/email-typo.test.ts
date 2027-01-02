// A slip in the email at sign-up sends the confirmation nowhere (Dec 24). suggestEmail offers the fix for the common ones and stays quiet otherwise.
import { describe, expect, it } from "vitest";
import { EMAIL_NO_ENDING, EMAIL_WRONG, emailProblem, oneSlip, suggestEmail } from "@/lib/auth/email-typo";

describe("suggestEmail", () => {
  it.each([
    ["sam@gmial.com", "sam@gmail.com"],        // swapped
    ["sam@gmai.com", "sam@gmail.com"],         // missing
    ["sam@gmaill.com", "sam@gmail.com"],       // extra
    ["sam@gnail.com", "sam@gmail.com"],        // wrong letter
    ["sam@gmail.con", "sam@gmail.com"],
    ["sam@gmail.co", "sam@gmail.com"],
    ["sam@gmail.cmo", "sam@gmail.com"],
    ["sam@gmial.con", "sam@gmail.com"],        // both
    ["Sam.Lee+k@Gmial.com", "Sam.Lee+k@gmail.com"],   // the name is kept as typed
    ["sam@hotmial.com", "sam@hotmail.com"],
    ["sam@hotmial.co.uk", "sam@hotmail.co.uk"],       // the country ending is kept
    ["sam@yaho.com", "sam@yahoo.com"],
    ["sam@yahooo.com", "sam@yahoo.com"],
    ["sam@outlok.com", "sam@outlook.com"],
    ["sam@iclould.com", "sam@icloud.com"],
    ["sam@mycompany.con", "sam@mycompany.com"],       // ".con" is never a real ending
    ["  sam@gmial.com ", "sam@gmail.com"],
  ])("%s -> %s", (typed, meant) => expect(suggestEmail(typed)).toBe(meant));

  it.each([
    "sam@gmail.com", "sam@yahoo.com", "sam@yahoo.co.uk", "sam@hotmail.fr", "sam@outlook.com", "sam@icloud.com",
    "sam@mail.com", "sam@email.com", "sam@ymail.com", "sam@gmx.com", "sam@live.com", "sam@me.com", "sam@aol.com", "sam@proton.me", "sam@hey.com",
    "sam@mycompany.co", "sam@mycompany.com", "sam@school.edu", "sam@example.io", "sam@kismetodds.com", "sam@uni.ac.uk", "sam@yah.co",
    "not an email", "sam@", "@gmail.con", "", "sam@mail", "sam@example", "sam@mycompany", "sam@live", "@gmail", "sam@gmail@gmail",
  ])("%s is left alone", (typed) => expect(suggestEmail(typed)).toBeNull());

  // Dec 27: no ending at all on a big provider (easy on a phone). It was left alone and the server answered "Enter a valid email and password."
  it.each([
    ["sam@gmail", "sam@gmail.com"], ["sam@Gmail", "sam@gmail.com"], [" sam.b+tag@yahoo ", "sam.b+tag@yahoo.com"], ["sam@hotmail", "sam@hotmail.com"],
    ["sam@outlook", "sam@outlook.com"], ["sam@icloud", "sam@icloud.com"], ["sam@gmial", "sam@gmail.com"], ["sam@outlok", "sam@outlook.com"],
  ])("%s -> %s", (typed, meant) => expect(suggestEmail(typed)).toBe(meant));

  it("what it suggests needs no further fix", () => {
    for (const t of ["sam@gmial.con", "sam@hotmial.co", "sam@yaho.cmo", "sam@outlok.comm"]) expect(suggestEmail(suggestEmail(t)!)).toBeNull();
  });
});

describe("oneSlip", () => {
  it("one letter missing, extra, wrong or swapped", () => {
    expect(oneSlip("gmai", "gmail")).toBe(true);
    expect(oneSlip("gmaill", "gmail")).toBe(true);
    expect(oneSlip("gnail", "gmail")).toBe(true);
    expect(oneSlip("gmial", "gmail")).toBe(true);
  });
  it("the same word, or two slips, is not one", () => {
    expect(oneSlip("gmail", "gmail")).toBe(false);
    expect(oneSlip("gmx", "gmail")).toBe(false);
    expect(oneSlip("gmiall", "gmail")).toBe(false);
    expect(oneSlip("gamil", "gmail")).toBe(true);    // one swap
    expect(oneSlip("agmli", "gmail")).toBe(false);
  });
});

describe("emailProblem: an address the server would refuse, named", () => {
  it.each(["sam@example", "sam@mycompany", "sam@gmail", "s@x"])("%s is missing its ending", (e) => expect(emailProblem(e)).toBe(EMAIL_NO_ENDING));
  it.each(["sam", "sam@", "@example.com", "sam@@example.com", "sam @example.com", "sam@example.c", "sam@.com", "sam@example..com", "sam@example.", `${"a".repeat(250)}@example.com`])(
    "%s doesn't look right", (e) => expect(emailProblem(e)).toBe(EMAIL_WRONG));
  it.each(["sam@example.com", "  sam@example.com  ", "SAM@EXAMPLE.COM", "sam+tag@example.co.uk", "s@x.io", "sam@exämple.com", "sam.o'neil@example.com", "sam@sub.domain.example.museum", ""])(
    "%s is not held back", (e) => expect(emailProblem(e)).toBeNull());
});

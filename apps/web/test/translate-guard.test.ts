// @vitest-environment jsdom
// Chrome's "Translate this page" replaces each piece of text with an element of its own. React still holds the pieces it made, and the
// next time it took one out the browser threw: a translated Pricing or Sign up became "Something went wrong on our side" (Dec 25).
import { describe, expect, it } from "vitest";
import "@/components/shell/translateGuard";
import { guardAgainstTranslation } from "@/components/shell/translateGuard";

/** What the translator does to a text node. */
function translate(text: Node) {
  const font = document.createElement("font");
  font.textContent = text.textContent;
  text.parentNode!.replaceChild(font, text);
  return font;
}

describe("a page the browser translated", () => {
  it("taking out a piece of text the translator replaced does not throw, and leaves the page as it is", () => {
    const p = document.createElement("p");
    const text = document.createTextNode("$119.99 billed yearly");
    p.appendChild(text);
    translate(text);
    expect(() => p.removeChild(text)).not.toThrow();
    expect(p.removeChild(text)).toBe(text);
    expect(p.textContent).toBe("$119.99 billed yearly");
  });
  it("putting something in front of a replaced piece does not throw", () => {
    const p = document.createElement("p");
    const text = document.createTextNode("a month");
    p.appendChild(text);
    translate(text);
    const span = document.createElement("span");
    expect(() => p.insertBefore(span, text)).not.toThrow();
    expect(p.insertBefore(span, text)).toBe(span);
  });
  it("on a page nobody translated both work exactly as the browser's own", () => {
    const p = document.createElement("p");
    const a = p.appendChild(document.createTextNode("a")), b = p.appendChild(document.createElement("b"));
    const c = document.createElement("i");
    expect(p.insertBefore(c, b)).toBe(c);
    expect([...p.childNodes]).toEqual([a, c, b]);
    expect(p.insertBefore(document.createElement("u"), null).nodeName).toBe("U");   // no neighbour: goes last
    expect(p.lastChild!.nodeName).toBe("U");
    expect(p.removeChild(a)).toBe(a);
    expect(p.firstChild).toBe(c);
  });
  it("is put in place once, however often the file is loaded", () => {
    const before = Node.prototype.removeChild;
    guardAgainstTranslation();
    guardAgainstTranslation();
    expect(Node.prototype.removeChild).toBe(before);
  });
  it("a whole element is still swapped properly: what the price lines rely on", () => {
    const section = document.createElement("section");
    const p = section.appendChild(document.createElement("p"));
    translate(p.appendChild(document.createTextNode("$119.99 billed yearly")));
    const monthly = document.createElement("p");
    monthly.textContent = "$11.99 a month";
    section.insertBefore(monthly, p);
    section.removeChild(p);
    expect(section.textContent).toBe("$11.99 a month");
  });

  const settle = () => new Promise((r) => setTimeout(r, 0));   // the notes are taken right after the translator's own step
  it("new words for a replaced piece reach the page: a bet's side and its payout", async () => {
    const p = document.body.appendChild(document.createElement("p"));
    const a = p.appendChild(document.createTextNode("$10 → ")), b = p.appendChild(document.createTextNode("$12.04"));
    translate(a); translate(b);
    await settle();
    b.nodeValue = "$49.81";
    expect(p.textContent).toBe("$10 → $49.81");
    expect(b.parentNode).toBe(p);
    translate(b);   // the translator translates the new words, and the next change reaches the page too
    await settle();
    b.nodeValue = "$50.00";
    expect(p.textContent).toBe("$10 → $50.00");
    p.remove();
  });
  it("a replaced piece is really taken out, and a new one goes in its right place", async () => {
    const p = document.body.appendChild(document.createElement("p"));
    const a = p.appendChild(document.createTextNode("old")), b = p.appendChild(document.createTextNode("last"));
    translate(a); translate(b);
    await settle();
    p.insertBefore(document.createTextNode("new "), b);
    p.removeChild(a);
    expect(p.textContent).toBe("new last");
    p.remove();
  });
  it("one stand-in for two pieces, put beside them before they are taken out", async () => {
    const p = document.body.appendChild(document.createElement("p"));
    const a = p.appendChild(document.createTextNode("Bet ")), b = p.appendChild(document.createTextNode("Houston"));
    const font = document.createElement("font");
    font.textContent = "Apuesta Houston";
    p.insertBefore(font, a);
    a.remove(); b.remove();
    await settle();
    b.nodeValue = "Not Houston";
    expect(p.textContent).toBe("Bet Not Houston");
    p.remove();
  });
  it("text taken out for good beside an older stand-in never comes back", async () => {
    const p = document.body.appendChild(document.createElement("p"));
    const a = p.appendChild(document.createTextNode("one ")), b = p.appendChild(document.createTextNode("two"));
    translate(a);
    await settle();
    p.removeChild(b);
    await settle();
    a.nodeValue = "1";
    expect(p.textContent).toBe("1");
    p.remove();
  });
});

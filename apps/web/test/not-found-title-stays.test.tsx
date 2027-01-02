// @vitest-environment jsdom
// The 404 page's tab title (Dec 24): the browser replaced "Page not found · Kismet" with the asked-for route's title a moment after load.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { KeepTitle } from "@/components/shell/KeepTitle";

afterEach(() => { cleanup(); document.head.innerHTML = ""; });
const tick = () => new Promise((r) => setTimeout(r, 0));
const NF = "Page not found · Kismet";

describe("KeepTitle", () => {
  it("puts the title back when something else replaces it after load", async () => {
    document.head.innerHTML = `<title>${NF}</title>`;
    render(<KeepTitle title={NF} />);
    expect(document.title).toBe(NF);
    document.querySelector("title")!.textContent = "Market · Kismet";   // what the framework does a moment later
    await tick();
    expect(document.title).toBe(NF);
  });
  it("sets it when the other title was already there", () => {
    document.head.innerHTML = "<title>Kismet</title>";
    render(<KeepTitle title={NF} />);
    expect(document.title).toBe(NF);
  });
  it("on the way out, hands back the title it replaced, and stops holding", async () => {
    document.head.innerHTML = `<title>${NF}</title>`;
    const view = render(<KeepTitle title={NF} />);
    document.querySelector("title")!.textContent = "Market · Kismet";
    await tick();
    view.unmount();
    expect(document.title).toBe("Market · Kismet");
    document.title = "Today · Kismet";                                   // the next page's title is left alone
    await tick();
    expect(document.title).toBe("Today · Kismet");
  });
  it("nothing replaced it: leaving changes nothing", () => {
    document.head.innerHTML = `<title>${NF}</title>`;
    render(<KeepTitle title={NF} />).unmount();
    expect(document.title).toBe(NF);
  });
});

// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";

afterEach(cleanup);

const cls = (name: string) => screen.getByRole("button", { name }).className.split(/\s+/);

describe("Button keeps Unihub's control look", () => {
  it("default is the filled navy pill with a real touch target", () => {
    render(<Button>שמירה</Button>);
    expect(cls("שמירה")).toEqual(expect.arrayContaining(["bg-primary", "text-primary-foreground", "rounded-full", "min-h-10"]));
  });

  it("outline matches .btn", () => {
    render(<Button variant="outline">ביטול</Button>);
    expect(cls("ביטול")).toEqual(expect.arrayContaining(["border-rule-strong", "bg-surface"]));
  });

  it("ghost matches .btn-ghost", () => {
    render(<Button variant="ghost">עוד</Button>);
    expect(cls("עוד")).toContain("text-ink-soft");
  });

  it("large is 44px", () => {
    render(<Button size="lg">התחלה</Button>);
    expect(cls("התחלה")).toContain("min-h-11");
  });

  it("icon is a 40px square", () => {
    render(<Button size="icon" aria-label="סגירה" />);
    expect(cls("סגירה")).toContain("size-10");
  });

  it("asChild renders the child element with the classes", () => {
    render(
      <Button asChild>
        <a href="/semester">לוח</a>
      </Button>,
    );
    const a = screen.getByRole("link", { name: "לוח" });
    expect(a.tagName).toBe("A");
    expect(a.className).toContain("bg-primary");
  });
});

import { describe, expect, it } from "vitest";
import { cn } from "@/lib/utils";

describe("cn", () => {
  it("lets the later tailwind class win", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
  it("drops falsy parts", () => {
    expect(cn("a", false && "b", "c")).toBe("a c");
  });
});

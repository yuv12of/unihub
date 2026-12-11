import { describe, expect, it } from "vitest";
import { TOOLS, pickTool } from "@/lib/assignmentTools";

describe("assignment tool tabs", () => {
  it("has a notes tab for the checked assignment", () => {
    expect(TOOLS).toContainEqual(["checked", "הערות"]);
  });
  it("the push link ?tool=checked opens the notes tab, over the remembered one", () => {
    expect(pickTool("?tool=checked", "hints")).toBe("checked");
  });
  it("otherwise the remembered tab, else tracking", () => {
    expect(pickTool("", "hints")).toBe("hints");
    expect(pickTool("?tool=nope", "bogus")).toBe("track");
    expect(pickTool("", null)).toBe("track");
  });
});

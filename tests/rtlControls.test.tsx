// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DirectionProvider } from "@/components/ui/direction";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

beforeEach(() => document.documentElement.setAttribute("dir", "rtl"));
afterEach(cleanup);

describe("controls in Hebrew", () => {
  it("switch thumb carries the rtl translate", () => {
    render(
      <DirectionProvider dir="rtl">
        <Switch defaultChecked aria-label="מנוחה" />
      </DirectionProvider>,
    );
    const thumb = screen.getByRole("switch", { name: "מנוחה" }).querySelector("[data-slot=switch-thumb]")!;
    expect(thumb.className).toContain("rtl:data-[state=checked]:-translate-x-");
  });

  it("slider runs right-to-left", () => {
    const { container } = render(
      <DirectionProvider dir="rtl">
        <Slider defaultValue={[40]} aria-label="עוצמה" />
      </DirectionProvider>,
    );
    expect(container.querySelector("[data-slot=slider]")?.getAttribute("dir")).toBe("rtl");
  });
});

// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DirectionProvider } from "@/components/ui/direction";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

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

  // In dark mode --accent-bg is a dark blue close to the page; marks drawn on a dark surface must
  // use ink (light at night, navy by day) or the accent's own foreground.
  it("stay visible in dark mode", () => {
    const { container } = render(
      <>
        <Switch defaultChecked aria-label="on" />
        <RadioGroup defaultValue="a">
          <RadioGroupItem value="a" aria-label="a" />
        </RadioGroup>
        <Slider defaultValue={[40]} aria-label="s" />
        <Checkbox defaultChecked aria-label="c" />
      </>,
    );
    // on = ink track with a page-coloured thumb: navy by day, light at night (≥3:1 either way)
    expect(container.querySelector("[data-slot=switch]")!.className).toContain("data-[state=checked]:bg-ink");
    expect(container.querySelector("[data-slot=switch-thumb]")!.className).toContain("data-[state=checked]:bg-bg");
    expect(container.querySelector("[data-slot=radio-group-indicator] svg")!.getAttribute("class")).toContain("fill-ink");
    expect(container.querySelector("[data-slot=slider-range]")!.className).toContain("bg-ink");
    expect(container.querySelector("[data-slot=slider-thumb]")!.className).toContain("border-ink");
    // ticked box: ink fill with a page-coloured tick, so course colours (light at night) keep a dark tick
    const box = container.querySelector("[data-slot=checkbox]")!.className;
    expect(box).toContain("data-[state=checked]:bg-ink");
    expect(box).toContain("data-[state=checked]:text-bg");
  });
});

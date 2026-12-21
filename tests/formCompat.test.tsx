// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

afterEach(cleanup);

// Server-page settings forms post FormData; the new controls must post exactly what native inputs did.
const data = () => new FormData(document.querySelector("form")!);

describe("form compatibility", () => {
  it('checkbox posts "on" when checked and nothing when not', () => {
    render(
      <form>
        <Checkbox name="show" defaultChecked aria-label="show" />
        <Checkbox name="rest" aria-label="rest" />
      </form>,
    );
    expect(data().get("show")).toBe("on");
    expect(data().has("rest")).toBe(false);
  });

  it("checkboxes sharing a name post each checked value (calendar invites)", () => {
    render(
      <form>
        <Checkbox name="invite" value="u1" defaultChecked aria-label="u1" />
        <Checkbox name="invite" value="u2" aria-label="u2" />
        <Checkbox name="invite" value="u3" defaultChecked aria-label="u3" />
      </form>,
    );
    expect(data().getAll("invite")).toEqual(["u1", "u3"]);
  });

  it("switch posts like a checkbox", async () => {
    render(
      <form>
        <Switch name="times" defaultChecked aria-label="times" />
        <Switch name="calm" aria-label="calm" />
      </form>,
    );
    expect(data().get("times")).toBe("on");
    expect(data().has("calm")).toBe(false);
    await act(async () => fireEvent.click(screen.getByRole("switch", { name: "calm" })));
    expect(data().get("calm")).toBe("on");
  });

  it("native select posts its value and is a real select", () => {
    render(
      <form>
        <NativeSelect name="city" defaultValue="haifa" aria-label="עיר">
          <NativeSelectOption value="jerusalem">ירושלים</NativeSelectOption>
          <NativeSelectOption value="haifa">חיפה</NativeSelectOption>
        </NativeSelect>
      </form>,
    );
    expect(data().get("city")).toBe("haifa");
    expect(document.querySelector("form select")).not.toBeNull();
  });

  it("select keeps its natural width unless asked to stretch", () => {
    // the wrapper widens only for an explicit w-full; a default w-full would stretch inline selects in rows
    render(
      <>
        <NativeSelect aria-label="inline">
          <NativeSelectOption value="1">1</NativeSelectOption>
        </NativeSelect>
        <NativeSelect aria-label="wide" className="w-full">
          <NativeSelectOption value="1">1</NativeSelectOption>
        </NativeSelect>
      </>,
    );
    expect(screen.getByRole("combobox", { name: "inline" }).classList.contains("w-full")).toBe(false);
    expect(screen.getByRole("combobox", { name: "wide" }).classList.contains("w-full")).toBe(true);
  });

  it("select keeps room for its arrow when the caller sets padding", () => {
    // callers pass px-2/px-3; the end padding must survive or the arrow covers the last letters
    render(
      <NativeSelect aria-label="city" className="rounded-lg px-3 py-2">
        <NativeSelectOption value="1">ירושלים</NativeSelectOption>
      </NativeSelect>,
    );
    expect(screen.getByRole("combobox", { name: "city" }).classList.contains("pe-8")).toBe(true);
  });

  it("radio group posts the chosen value", () => {
    render(
      <form>
        <RadioGroup name="kind" defaultValue="b">
          <RadioGroupItem value="a" aria-label="a" />
          <RadioGroupItem value="b" aria-label="b" />
        </RadioGroup>
      </form>,
    );
    expect(data().get("kind")).toBe("b");
  });

  it("slider posts its number", () => {
    render(
      <form>
        <Slider name="vol" defaultValue={[40]} aria-label="עוצמה" />
      </form>,
    );
    expect(data().get("vol")).toBe("40");
  });

  it("slider is announced by its label", () => {
    render(<Slider defaultValue={[40]} aria-label="עוצמה" />);
    expect(screen.getByRole("slider", { name: "עוצמה" }).getAttribute("aria-valuenow")).toBe("40");
  });

  it("controlled checkbox toggles once per click", async () => {
    const spy = vi.fn();
    function Calm() {
      const [on, setOn] = useState(false);
      return (
        <Checkbox
          aria-label="מצב רגוע"
          checked={on}
          onCheckedChange={(v) => {
            spy(v);
            setOn(v === true);
          }}
        />
      );
    }
    render(<Calm />);
    const box = screen.getByRole("checkbox", { name: "מצב רגוע" });
    await act(async () => fireEvent.click(box));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(true);
    expect(box.getAttribute("aria-checked")).toBe("true");
  });
});

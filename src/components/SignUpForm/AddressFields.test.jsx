import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import AddressFields from "./AddressFields";

const PROVINCES = [
  { value: "0128", label: "Ilocos Norte" },
  { value: "0129", label: "Ilocos Sur" },
];

function renderFields(overrides = {}) {
  return render(
    <AddressFields
      provinceValue=""
      cityValue=""
      barangayValue=""
      provinces={PROVINCES}
      cities={[]}
      barangays={[]}
      onProvinceChange={() => {}}
      onCityChange={() => {}}
      onBarangayChange={() => {}}
      cityDisabled
      barangayDisabled
      {...overrides}
    />
  );
}

function getProvinceInput() {
  return screen.getByLabelText(/^Province/);
}

describe("AddressFields", () => {
  it("opens the province menu on a real interaction and selects an option", () => {
    const onProvinceChange = jest.fn();
    renderFields({ onProvinceChange });

    const input = getProvinceInput();
    act(() => input.focus());
    fireEvent.keyDown(input, { key: "ArrowDown", code: "ArrowDown" });

    expect(screen.getByText("Ilocos Norte")).toBeInTheDocument();
    expect(screen.getByText("Ilocos Sur")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Ilocos Sur"));
    expect(onProvinceChange).toHaveBeenCalledWith("0129");
  });

  it("filters the menu while the field is focused", () => {
    renderFields();

    const input = getProvinceInput();
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "Sur" } });

    expect(screen.getByText("Ilocos Sur")).toBeInTheDocument();
    expect(screen.queryByText("Ilocos Norte")).not.toBeInTheDocument();
  });

  // The reported bug: the browser fills the address block, react-select reads
  // that as a search string, and a "No options" card appears over the form.
  it("ignores text written into the search box without focus", () => {
    renderFields();

    const input = getProvinceInput();
    fireEvent.change(input, { target: { value: "123 Rizal Street" } });

    expect(screen.queryByText(/No match for/)).not.toBeInTheDocument();
    expect(screen.queryByText("No options available")).not.toBeInTheDocument();
    expect(screen.queryByText("Ilocos Norte")).not.toBeInTheDocument();
    expect(input).toHaveValue("");
  });

  it("does not carry autofilled text into the next time the menu is opened", () => {
    renderFields();

    const input = getProvinceInput();
    fireEvent.change(input, { target: { value: "123 Rizal Street" } });

    act(() => input.focus());
    fireEvent.keyDown(input, { key: "ArrowDown", code: "ArrowDown" });

    expect(screen.getByText("Ilocos Norte")).toBeInTheDocument();
    expect(screen.getByText("Ilocos Sur")).toBeInTheDocument();
  });

  it("marks the search box as unfillable by the browser", () => {
    renderFields();

    expect(getProvinceInput()).toHaveAttribute("autocomplete", "new-password");
  });

  it("gives each rendered instance its own input id", () => {
    const { unmount } = renderFields();
    const firstId = getProvinceInput().id;
    unmount();

    renderFields();
    expect(getProvinceInput().id).not.toBe(firstId);
  });
});

import React, { memo, useCallback, useId, useRef, useState } from "react";
import Select, { components as selectComponents } from "react-select";

function createSelectStyles(compact = false) {
  return {
  control: (base, state) => ({
    ...base,
    minHeight: compact ? "36px" : "52px",
    borderRadius: compact ? "0.375rem" : "1rem",
    borderColor: state.isFocused ? "#10b981" : "var(--theme-border-strong)",
    boxShadow: state.isFocused ? "0 0 0 4px rgba(16, 185, 129, 0.15)" : "none",
    "&:hover": {
      borderColor: state.isFocused ? "#10b981" : "var(--theme-border)",
    },
    backgroundColor: state.isDisabled ? "var(--theme-surface-muted)" : "var(--theme-surface)",
  }),
  valueContainer: (base) => ({
    ...base,
    padding: compact ? "0 10px" : "0 16px",
    fontSize: compact ? "0.6875rem" : base.fontSize,
  }),
  input: (base) => ({
    ...base,
    margin: compact ? "0" : base.margin,
    paddingBottom: compact ? "0" : base.paddingBottom,
    paddingTop: compact ? "0" : base.paddingTop,
  }),
  placeholder: (base) => ({
    ...base,
    color: "var(--theme-text-muted)",
    fontSize: compact ? "0.6875rem" : base.fontSize,
  }),
  singleValue: (base) => ({
    ...base,
    color: "var(--theme-text-primary)",
    fontSize: compact ? "0.6875rem" : base.fontSize,
  }),
  menu: (base) => ({
    ...base,
    borderRadius: "1rem",
    overflow: "hidden",
    backgroundColor: "var(--theme-surface)",
    border: "1px solid var(--theme-border)",
    boxShadow: "0 12px 35px -18px rgba(15, 23, 42, 0.65)",
  }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "var(--theme-emerald-soft)"
      : state.isFocused
        ? "var(--theme-hover)"
        : "var(--theme-surface)",
    color: "var(--theme-text-primary)",
  }),
  indicatorSeparator: (base) => ({
    ...base,
    backgroundColor: "var(--theme-border)",
  }),
  dropdownIndicator: (base, state) => ({
    ...base,
    padding: compact ? "6px" : base.padding,
    color: state.isFocused ? "#10b981" : "var(--theme-text-muted)",
    "&:hover": { color: "#10b981" },
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 9999,
  }),
  };
}

const selectStyles = createSelectStyles();
const compactSelectStyles = createSelectStyles(true);

function findOption(options, value) {
  if (!value) return null;
  return options.find((option) => String(option.value) === String(value)) || null;
}

/**
 * Keeps browser autofill out of react-select's search box.
 *
 * The browser classifies these controls as address fields - from the label text
 * as much as the id - and fills them along with the street address. react-select
 * reads that write as someone typing: it opens its menu, filters the list down
 * to nothing, and leaves a floating "No options" card sitting over the form that
 * nobody asked for. react-select hard-codes `autoComplete="off"` on this input,
 * which Chrome ignores on address forms, so it is overridden here *after* the
 * spread with a token no address value is ever filled into. The data-* hints do
 * the same job for the common password managers.
 */
function AutofillSafeInput(props) {
  return (
    <selectComponents.Input
      {...props}
      autoComplete="new-password"
      data-lpignore="true"
      data-form-type="other"
    />
  );
}

const SELECT_COMPONENTS = { Input: AutofillSafeInput };

function SelectField({
  label,
  name,
  value,
  onChange,
  options = [],
  placeholder = "Select an option",
  required = false,
  disabled = false,
  containerClassName = "",
  isSearchable = true,
  compact = false,
}) {
  // Both the sign-up form and the Add New Client modal render this field with
  // the same `name`, so the id has to be unique per instance or the two forms
  // fight over one DOM id whenever they are mounted together.
  const fieldId = `address-${name}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  // Only a real interaction may open the menu or put text in the search box.
  // Anything that writes to the input without focusing it first - autofill, an
  // extension - would otherwise both open the menu and leave a filter string
  // behind that survives into the next click. `onFocus` runs before react-select
  // opens the menu on a click, so genuine clicks and keystrokes are unaffected.
  const [menuIsOpen, setMenuIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const isFocusedRef = useRef(false);

  const handleFocus = useCallback(() => {
    isFocusedRef.current = true;
  }, []);

  const handleBlur = useCallback(() => {
    isFocusedRef.current = false;
    setMenuIsOpen(false);
  }, []);

  const handleMenuOpen = useCallback(() => {
    if (isFocusedRef.current) {
      setMenuIsOpen(true);
    }
  }, []);

  const handleMenuClose = useCallback(() => setMenuIsOpen(false), []);

  const handleInputChange = useCallback((nextInputValue, meta) => {
    // Every other action ('input-blur', 'menu-close', 'set-value') is
    // react-select clearing the box after an interaction finished.
    if (meta?.action !== "input-change") {
      setInputValue("");
      return;
    }

    setInputValue(isFocusedRef.current ? nextInputValue : "");
  }, []);

  const noOptionsMessage = useCallback(
    ({ inputValue: search }) =>
      search ? `No match for "${search}"` : "No options available",
    []
  );

  return (
    <div className={containerClassName}>
      <label htmlFor={fieldId} className={compact ? "mb-1 block text-[11px] font-medium text-slate-700" : "mb-2 block text-sm font-medium text-slate-700"}>
        {label}
        {required ? <span className="ml-1 text-rose-500">*</span> : null}
      </label>
      <Select
        inputId={fieldId}
        instanceId={fieldId}
        value={findOption(options, value)}
        onChange={(option) => onChange(option?.value ?? "")}
        options={options}
        placeholder={placeholder}
        isDisabled={disabled}
        isSearchable={isSearchable}
        components={SELECT_COMPONENTS}
        menuIsOpen={menuIsOpen}
        inputValue={inputValue}
        onInputChange={handleInputChange}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onMenuOpen={handleMenuOpen}
        onMenuClose={handleMenuClose}
        noOptionsMessage={noOptionsMessage}
        menuPlacement="bottom"
        menuPosition="fixed"
        menuPortalTarget={typeof document !== "undefined" ? document.body : null}
        styles={compact ? compactSelectStyles : selectStyles}
      />
    </div>
  );
}

function AddressFields({
  provinceValue,
  cityValue,
  barangayValue,
  provinces = [],
  cities = [],
  barangays = [],
  onProvinceChange,
  onCityChange,
  onBarangayChange,
  cityDisabled = false,
  barangayDisabled = false,
  required = false,
  compact = false,
}) {
  return (
    <>
      <SelectField
        label="Province"
        name="province"
        value={provinceValue}
        onChange={onProvinceChange}
        options={provinces}
        placeholder="Select province"
        required={required}
        compact={compact}
      />
      <SelectField
        label="City / Municipality"
        name="city"
        value={cityValue}
        onChange={onCityChange}
        options={cities}
        placeholder={provinceValue ? "Select city or municipality" : "Select a province first"}
        required={required}
        disabled={cityDisabled}
        compact={compact}
      />
      <SelectField
        label="Barangay"
        name="barangay"
        value={barangayValue}
        onChange={onBarangayChange}
        options={barangays}
        placeholder={cityValue ? "Select barangay" : "Select a city/municipality first"}
        required={required}
        disabled={barangayDisabled}
        compact={compact}
      />
    </>
  );
}

const MemoizedAddressFields = memo(AddressFields);

MemoizedAddressFields.displayName = "AddressFields";

export default MemoizedAddressFields;

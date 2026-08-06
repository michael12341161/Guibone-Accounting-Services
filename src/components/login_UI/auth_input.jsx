import React from "react";
import { cn } from "../../lib/utils";

export default function AuthInput({
  id,
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  required = true,
  inputRef,
  rightAdornment = null,
  error = "",
  hint = "",
  inputClassName = "",
  containerClassName = "",
  labelClassName = "",
  ...props
}) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;

  return (
    <div className={containerClassName}>
      {label ? (
        <label
          htmlFor={id}
          className={cn("block text-xs font-medium text-slate-700", labelClassName)}
        >
          {required ? (
            <span className="mr-1 text-rose-500" aria-hidden="true">
              *
            </span>
          ) : null}
          {label}
        </label>
      ) : null}

      <div className="relative mt-1.5">
        <input
          id={id}
          ref={inputRef}
          type={type}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "w-full rounded-lg border bg-white px-3 py-2.5 text-xs text-slate-900 placeholder-slate-400 shadow-sm outline-none transition",
            error
              ? "border-rose-400 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/15"
              : "border-slate-300 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15",
            rightAdornment && "pr-10",
            inputClassName
          )}
          {...props}
        />

        {rightAdornment ? (
          <div className="absolute inset-y-0 right-2 flex items-center">{rightAdornment}</div>
        ) : null}
      </div>

      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

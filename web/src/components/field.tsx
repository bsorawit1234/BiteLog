import type { InputHTMLAttributes } from "react";

/** Labelled input in the prototype's `.field` style. */
export function Field({
  label,
  wide = false,
  ...input
}: { label: string; wide?: boolean } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={`field${wide ? " wide" : ""}`}>
      <span>{label}</span>
      <input {...input} />
    </label>
  );
}

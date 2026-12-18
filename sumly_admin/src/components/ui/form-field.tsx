import * as React from "react";

import { Label } from "@/components/ui/label";

export type FormFieldProps = {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
};

function FormField({ label, htmlFor, error, hint, children }: FormFieldProps) {
  const message = error ? (
    <p data-slot="form-error" role="alert">
      {error}
    </p>
  ) : hint ? (
    <p data-slot="form-hint">{hint}</p>
  ) : null;

  return (
    <div data-slot="form-field">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {message}
    </div>
  );
}

export { FormField };

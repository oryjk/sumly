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
  // 提示或错误通过 aria-describedby 挂到控件上，读屏软件聚焦控件时才会读出来。
  const messageId = `${htmlFor}-message`;
  const message = error ? (
    <p id={messageId} data-slot="form-error" role="alert">
      {error}
    </p>
  ) : hint ? (
    <p id={messageId} data-slot="form-hint">{hint}</p>
  ) : null;

  // 子元素是单个控件时补上无障碍关联；控件上已经写了的值优先。
  let control = children;
  if (React.isValidElement<React.AriaAttributes>(children)) {
    const own = children.props;
    const describedBy = [own["aria-describedby"], message ? messageId : ""]
      .filter(Boolean)
      .join(" ");
    control = React.cloneElement(children, {
      "aria-describedby": describedBy || undefined,
      "aria-invalid": own["aria-invalid"] ?? (error ? true : undefined),
    });
  }

  return (
    <div data-slot="form-field">
      <Label htmlFor={htmlFor}>{label}</Label>
      {control}
      {message}
    </div>
  );
}

export { FormField };

import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export type ToastType = "success" | "error" | "info";

export type ToastItem = {
  id: number;
  type: ToastType;
  title: string;
  description?: string;
};

export type ToastStackProps = {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
};

function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div data-slot="toast-stack">
      {toasts.map((toast) => (
        <div key={toast.id} data-slot="toast" data-type={toast.type} role="status">
          <div data-slot="toast-body">
            <p data-slot="toast-title">{toast.title}</p>
            {toast.description ? <p data-slot="toast-description">{toast.description}</p> : null}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            data-slot="toast-close"
            aria-label="关闭提示"
            onClick={() => onDismiss(toast.id)}
          >
            <XIcon />
          </Button>
        </div>
      ))}
    </div>
  );
}

export { ToastStack };

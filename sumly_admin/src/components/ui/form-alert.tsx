import { AlertCircle } from "lucide-react";

export interface FormAlertProps {
  title: string;
  message: string;
}

/**
 * 表单提交失败时在表单内说明的错误块，登录、改密与会员弹层共用。
 * 外观由 foundation.css 按 data-slot 负责。
 */
function FormAlert({ title, message }: FormAlertProps) {
  return (
    <div data-slot="form-alert" role="alert">
      <AlertCircle data-slot="form-alert-icon" aria-hidden="true" />
      <div>
        <p data-slot="form-alert-title">{title}</p>
        <p data-slot="form-alert-message">{message}</p>
      </div>
    </div>
  );
}

export { FormAlert };

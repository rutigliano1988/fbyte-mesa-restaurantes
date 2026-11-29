import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react';
import { inputClass } from './styles';

type Common = { id: string; label: string; error?: string; hint?: string };

function describedBy(id: string, error?: string, hint?: string): string | undefined {
  return error ? `${id}-err` : hint ? `${id}-hint` : undefined;
}

function Help({ id, error, hint }: { id: string; error?: string; hint?: string }) {
  if (error) {
    return (
      <p id={`${id}-err`} className="text-sm font-medium text-red-700">
        {error}
      </p>
    );
  }
  return hint ? (
    <p id={`${id}-hint`} className="text-sm text-neutral-600">
      {hint}
    </p>
  ) : null;
}

/** Campo de texto de las páginas públicas, con su error junto al campo. */
export function PublicInput({ id, label, error, hint, ...input }: Common & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <input id={id} aria-invalid={!!error} aria-describedby={describedBy(id, error, hint)} className={inputClass} {...input} />
      <Help id={id} error={error} hint={hint} />
    </div>
  );
}

export function PublicTextArea({ id, label, error, hint, ...textarea }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-bold">
        {label}
      </label>
      <textarea id={id} aria-invalid={!!error} aria-describedby={describedBy(id, error, hint)} className={inputClass} {...textarea} />
      <Help id={id} error={error} hint={hint} />
    </div>
  );
}

export function PublicCheckbox({
  id,
  label,
  error,
  checked,
  onChange,
}: {
  id: string;
  label: ReactNode;
  error?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-start gap-2">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-err` : undefined}
          className="mt-1 size-4 accent-neutral-900"
        />
        <span>{label}</span>
      </label>
      <Help id={id} error={error} />
    </div>
  );
}

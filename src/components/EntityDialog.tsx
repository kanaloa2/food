import { useState, type FormEvent, type ReactNode } from 'react';
import { Modal } from './Modal';
import { PhotoField } from './PhotoField';
import { StarInput } from './Stars';
import { RichTextEditor } from './RichTextEditor';
import { ValidationError } from '../lib/repo';

export type FieldDef =
  | {
      key: string;
      label: string;
      type: 'text' | 'tel' | 'url' | 'money';
      required?: boolean;
      placeholder?: string;
      autoFocus?: boolean;
      hint?: string;
    }
  | { key: string; label: string; type: 'textarea'; placeholder?: string; hint?: string }
  | { key: string; label: string; type: 'richtext'; placeholder?: string; hint?: string }
  | { key: string; label: string; type: 'datetime'; hint?: string }
  | { key: string; label: string; type: 'select'; options: readonly string[]; labels?: Record<string, string>; hint?: string }
  | { key: string; label: string; type: 'photo' }
  | { key: string; label: string; type: 'rating' }
  | { key: string; label: string; type: 'checkbox' }
  /** Not an input: shows something that depends on the other values (e.g. a call link). */
  | { key: string; label?: string; type: 'custom'; render: (values: Values) => ReactNode }
  /** Pick one of `options` as a chip, or type your own value. */
  | { key: string; label: string; type: 'combo'; options: readonly string[]; placeholder?: string; hint?: string };

export type Values = Record<string, string | undefined>;

interface Props {
  open: boolean;
  title: string;
  fields: FieldDef[];
  /** Starting values as strings (ratings "1"–"5", checkboxes "1"/""). */
  initial: Values;
  submitLabel?: string;
  onClose: () => void;
  /** Throw ValidationError to show a message next to a field. */
  onSubmit: (values: Values) => Promise<void>;
}

export function EntityDialog({ open, title, onClose, ...rest }: Props) {
  // The Modal only renders its children while open, so the form below mounts fresh
  // (with fresh state from `initial`) every time the dialog opens.
  return (
    <Modal open={open} title={title} onClose={onClose}>
      <EntityForm {...rest} onClose={onClose} />
    </Modal>
  );
}

const INPUT_TYPE = { text: 'text', tel: 'tel', url: 'url', money: 'text' } as const;
const INPUT_MODE = { text: undefined, tel: 'tel', url: 'url', money: 'decimal' } as const;

function EntityForm({ fields, initial, submitLabel = 'Save', onClose, onSubmit }: Omit<Props, 'open' | 'title'>) {
  const [values, setValues] = useState<Values>(initial);
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: string, v: string | undefined) => setValues((prev) => ({ ...prev, [key]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      if (err instanceof ValidationError) setError({ field: err.field, message: err.message });
      else setError({ message: (err as Error).message || 'Something went wrong.' });
    } finally {
      setSaving(false);
    }
  }

  const fieldError = (key: string) =>
    error?.field === key ? (
      <p className="field-error" role="alert">
        {error.message}
      </p>
    ) : null;
  const knownField = error?.field && fields.some((f) => f.key === error.field);

  return (
    <form onSubmit={submit} className="form" noValidate>
      {fields.map((f) => {
        const id = `f-${f.key}`;
        const v = values[f.key] ?? '';
        switch (f.type) {
          case 'custom': {
            const content = f.render(values);
            return content ? (
              <div className="field" key={f.key}>
                {content}
              </div>
            ) : null;
          }
          case 'photo':
            return (
              <div className="field" key={f.key}>
                <span className="label">{f.label}</span>
                <PhotoField value={values[f.key]} onChange={(p) => set(f.key, p)} />
              </div>
            );
          case 'rating':
            return (
              <div className="field" key={f.key}>
                <span className="label">{f.label}</span>
                <StarInput label={f.label} value={v ? Number(v) : null} onChange={(r) => set(f.key, r ? String(r) : '')} />
                {fieldError(f.key)}
              </div>
            );
          case 'checkbox':
            return (
              <label className="toggle field" key={f.key}>
                <input type="checkbox" checked={!!v} onChange={(e) => set(f.key, e.target.checked ? '1' : '')} />
                {f.label}
              </label>
            );
          case 'textarea':
            return (
              <div className="field" key={f.key}>
                <label htmlFor={id} className="label">
                  {f.label}
                </label>
                <textarea id={id} value={v} rows={3} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />
                {f.hint && <p className="hint">{f.hint}</p>}
                {fieldError(f.key)}
              </div>
            );
          case 'richtext':
            return (
              <div className="field" key={f.key}>
                <span className="label" onClick={() => document.getElementById(id)?.focus()}>
                  {f.label}
                </span>
                <RichTextEditor id={id} value={v} placeholder={f.placeholder} onChange={(html) => set(f.key, html)} />
                {f.hint && <p className="hint">{f.hint}</p>}
                {fieldError(f.key)}
              </div>
            );
          case 'combo': {
            const lower = v.trim().toLowerCase();
            return (
              <div className="field" key={f.key}>
                <span className="label" id={`${id}-label`}>
                  {f.label}
                </span>
                <div className="chips chips-wrap" role="radiogroup" aria-labelledby={`${id}-label`}>
                  {f.options.map((o) => {
                    const on = o.toLowerCase() === lower;
                    return (
                      <button
                        key={o}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        className={`chip${on ? ' active' : ''}`}
                        onClick={() => set(f.key, on ? '' : o)}
                      >
                        {o}
                      </button>
                    );
                  })}
                </div>
                <input
                  id={id}
                  type="text"
                  value={v}
                  placeholder={f.placeholder}
                  aria-label={`${f.label} (type your own)`}
                  maxLength={60}
                  onChange={(e) => set(f.key, e.target.value)}
                />
                {f.hint && <p className="hint">{f.hint}</p>}
                {fieldError(f.key)}
              </div>
            );
          }
          case 'select':
            return (
              <div className="field" key={f.key}>
                <label htmlFor={id} className="label">
                  {f.label}
                </label>
                <select id={id} value={v} onChange={(e) => set(f.key, e.target.value)}>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {f.labels?.[o] ?? o}
                    </option>
                  ))}
                </select>
                {f.hint && <p className="hint">{f.hint}</p>}
                {fieldError(f.key)}
              </div>
            );
          case 'datetime':
            return (
              <div className="field" key={f.key}>
                <label htmlFor={id} className="label">
                  {f.label}
                </label>
                <input id={id} type="datetime-local" value={v} onChange={(e) => set(f.key, e.target.value)} />
                {f.hint && <p className="hint">{f.hint}</p>}
                {fieldError(f.key)}
              </div>
            );
          default:
            return (
              <div className="field" key={f.key}>
                <label htmlFor={id} className="label">
                  {f.label}
                </label>
                <input
                  id={id}
                  type={INPUT_TYPE[f.type]}
                  inputMode={INPUT_MODE[f.type]}
                  autoComplete="off"
                  value={v}
                  placeholder={f.placeholder}
                  required={f.required}
                  autoFocus={f.autoFocus}
                  onChange={(e) => set(f.key, e.target.value)}
                />
                {f.hint && <p className="hint">{f.hint}</p>}
                {fieldError(f.key)}
              </div>
            );
        }
      })}
      {error && !knownField && (
        <p className="field-error" role="alert">
          {error.message}
        </p>
      )}
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}

import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { isHtml, plainToHtml, sanitizeHtml } from '../lib/richText';

type Cmd = 'bold' | 'italic' | 'underline' | 'insertUnorderedList' | 'insertOrderedList';

const BUTTONS: { cmd: Cmd; label: string; title: string; className?: string }[] = [
  { cmd: 'bold', label: 'B', title: 'Bold (Ctrl+B)', className: 'rte-b' },
  { cmd: 'italic', label: 'I', title: 'Italic (Ctrl+I)', className: 'rte-i' },
  { cmd: 'underline', label: 'U', title: 'Underline (Ctrl+U)', className: 'rte-u' },
  { cmd: 'insertUnorderedList', label: '•', title: 'Bulleted list' },
  { cmd: 'insertOrderedList', label: '1.', title: 'Numbered list' },
];

/** A small formatting editor. The value is HTML; it's cleaned with sanitizeHtml when saved. */
export function RichTextEditor({
  id,
  value,
  placeholder,
  onChange,
}: {
  id: string;
  value: string;
  placeholder?: string;
  onChange: (html: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<Partial<Record<Cmd, boolean>>>({});

  // Load the starting value once; after that the editor owns its content.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = value ? (isHtml(value) ? sanitizeHtml(value) : plainToHtml(value)) : '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const update = () => {
      const el = ref.current;
      const sel = document.getSelection();
      if (!el || !sel || !sel.anchorNode || !el.contains(sel.anchorNode)) return;
      const next: Partial<Record<Cmd, boolean>> = {};
      for (const b of BUTTONS) {
        try {
          next[b.cmd] = document.queryCommandState(b.cmd);
        } catch {
          /* not supported */
        }
      }
      setActive(next);
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, []);

  const emit = () => onChange(ref.current?.innerHTML ?? '');

  const run = (cmd: Cmd) => {
    ref.current?.focus();
    document.execCommand(cmd);
    emit();
    try {
      setActive((a) => ({ ...a, [cmd]: document.queryCommandState(cmd) }));
    } catch {
      /* ignore */
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    if (html) document.execCommand('insertHTML', false, sanitizeHtml(html));
    else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    emit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // Keep Enter inside the editor from submitting the form.
    if (e.key === 'Enter') e.stopPropagation();
  };

  return (
    <div className="rte">
      <div className="rte-toolbar" role="toolbar" aria-label="Formatting">
        {BUTTONS.map((b) => (
          <button
            key={b.cmd}
            type="button"
            className={`rte-btn ${b.className ?? ''}`}
            title={b.title}
            aria-label={b.title}
            aria-pressed={!!active[b.cmd]}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => run(b.cmd)}
          >
            {b.label}
          </button>
        ))}
      </div>
      <div
        id={id}
        ref={ref}
        className="rte-area rich-text"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        onFocus={() => {
          try {
            document.execCommand('defaultParagraphSeparator', false, 'p');
          } catch {
            /* ignore */
          }
        }}
        onInput={emit}
        onBlur={emit}
        onPaste={onPaste}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

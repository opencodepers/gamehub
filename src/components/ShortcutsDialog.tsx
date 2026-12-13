import { useEffect, useRef } from 'react';

const KEYS: { keys: string[]; label: string }[] = [
  { keys: ['/'], label: 'Put the cursor in the search box' },
  { keys: ['Ctrl', 'K'], label: 'Put the cursor in the search box' },
  { keys: ['Esc'], label: 'Clear the search box' },
  { keys: ['↑', '↓'], label: 'Move through the search results' },
  { keys: ['Enter'], label: 'Open the highlighted game' },
  { keys: ['?'], label: 'Show or hide this list' },
  { keys: ['Esc'], label: 'Close this list' },
];

interface Props {
  open: boolean;
  onClose: () => void;
}

export function ShortcutsDialog({ open, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) close.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="shortcuts-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="shortcuts" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <div className="shortcuts-head">
          <h2 className="shortcuts-title" id="shortcuts-title">
            Keyboard
          </h2>
          <button ref={close} type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <dl className="shortcuts-list">
          {KEYS.map((row) => (
            <div className="shortcuts-row" key={`${row.keys.join('+')}-${row.label}`}>
              <dt>
                {row.keys.map((key) => (
                  <kbd className="kbd" key={key}>
                    {key}
                  </kbd>
                ))}
              </dt>
              <dd>{row.label}</dd>
            </div>
          ))}
        </dl>
        <p className="shortcuts-note">
          On a Mac, use <kbd className="kbd">⌘ K</kbd> in place of Ctrl K. The list works on every page.
        </p>
      </div>
    </div>
  );
}

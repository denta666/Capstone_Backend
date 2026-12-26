import { useState } from 'react';

export interface ConfirmOptions {
  title: string;
  text?: string;
  inputPlaceholder?: string;
  confirmLabel?: string;
  danger?: boolean;
}

interface ConfirmDialogProps {
  options: ConfirmOptions;
  onResolve: (result: { ok: boolean; value: string }) => void;
}

export function ConfirmDialog({ options, onResolve }: ConfirmDialogProps) {
  const [value, setValue] = useState('');

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onResolve({ ok: false, value: '' });
      }}
    >
      <div className="modal">
        <h3>{options.title}</h3>
        {options.text && <p>{options.text}</p>}
        {options.inputPlaceholder && (
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={options.inputPlaceholder}
            maxLength={500}
            aria-label={options.inputPlaceholder}
            autoFocus
          />
        )}
        <div className="actions">
          <button
            className="btn"
            type="button"
            onClick={() => onResolve({ ok: false, value: '' })}
          >
            Batal
          </button>
          <button
            className={`btn ${options.danger ? 'danger' : 'primary'}`}
            type="button"
            onClick={() => onResolve({ ok: true, value: value.trim() })}
          >
            {options.confirmLabel || 'Ya'}
          </button>
        </div>
      </div>
    </div>
  );
}

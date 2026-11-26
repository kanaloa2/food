import { useId } from 'react';
import { formatRating } from '../lib/format';

/** Read-only stars. Half stars show for averages (4.5 → ★★★★½). */
export function Stars({ value, count, size = 'md' }: { value: number | null; count?: number; size?: 'sm' | 'md' }) {
  if (value === null) return <span className={`stars stars-${size} stars-none`}>Not rated</span>;
  const rounded = Math.round(value * 2) / 2;
  return (
    <span className={`stars stars-${size}`} aria-label={`${formatRating(value)} out of 5 stars${count ? `, ${count} rated` : ''}`} title={`${formatRating(value)} of 5`}>
      <span aria-hidden className="stars-row">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className={i <= rounded ? 'star on' : i - 0.5 === rounded ? 'star half' : 'star'}>
            ★
          </span>
        ))}
      </span>
      {count !== undefined && (
        <span className="stars-meta" aria-hidden>
          {formatRating(value)}
          {count > 1 ? ` · ${count}` : ''}
        </span>
      )}
    </span>
  );
}

/** Tap a star to rate; tap the same star again to clear. */
export function StarInput({ value, onChange, label = 'Rating' }: { value: number | null; onChange: (v: number | null) => void; label?: string }) {
  const id = useId();
  return (
    <div className="star-input" role="radiogroup" aria-labelledby={id}>
      <span id={id} className="sr-only">
        {label}
      </span>
      {[1, 2, 3, 4, 5].map((i) => (
        <button
          key={i}
          type="button"
          role="radio"
          aria-checked={value === i}
          aria-label={`${i} star${i === 1 ? '' : 's'}`}
          className={`star-btn${value !== null && i <= value ? ' on' : ''}`}
          onClick={() => onChange(value === i ? null : i)}
        >
          ★
        </button>
      ))}
      {value !== null && (
        <button type="button" className="link-btn star-clear" onClick={() => onChange(null)}>
          Clear
        </button>
      )}
    </div>
  );
}

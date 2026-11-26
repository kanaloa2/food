import type { MouseEvent } from 'react';
import type { Restaurant } from '../types';
import { mapsHref, telHref } from '../lib/format';

/** Call / Menu / Directions / Website buttons for a restaurant (only the ones it has). */
export function ActionLinks({ r, compact, noCall }: { r: Restaurant; compact?: boolean; noCall?: boolean }) {
  const tel = noCall ? null : telHref(r.phone, r.phoneExt);
  const maps = mapsHref(r.address);
  const size = compact ? ' btn-small' : '';
  // stopPropagation so tapping a button on a card doesn't also open the card.
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <>
      {tel && (
        <a className={`btn btn-primary${size}`} href={tel} onClick={stop} aria-label={`Call ${r.name} at ${r.phone}`}>
          📞 Call
        </a>
      )}
      {r.menuUrl && (
        <a className={`btn btn-secondary${size}`} href={r.menuUrl} target="_blank" rel="noopener noreferrer" onClick={stop}>
          📋 Menu
        </a>
      )}
      {!compact && maps && (
        <a className={`btn btn-secondary${size}`} href={maps} target="_blank" rel="noopener noreferrer">
          📍 Directions
        </a>
      )}
      {!compact && r.website && (
        <a className={`btn btn-ghost${size}`} href={r.website} target="_blank" rel="noopener noreferrer">
          🌐 Website
        </a>
      )}
    </>
  );
}

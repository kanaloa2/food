import { useMemo } from 'react';
import { isHtml, sanitizeHtml } from '../lib/richText';

/** Shows notes as typed, or formatted when they came from Dataverse as rich text. */
export function RichText({ text, className = 'description' }: { text: string; className?: string }) {
  const html = useMemo(() => (isHtml(text) ? sanitizeHtml(text) : null), [text]);
  if (html === null) return <p className={className}>{text}</p>;
  // Safe: sanitizeHtml rebuilds the markup from an allow-list of formatting tags with no attributes.
  return <div className={`${className} rich-text`} dangerouslySetInnerHTML={{ __html: html }} />;
}

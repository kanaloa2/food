/*
 * Rich text from Dataverse: multi-line text columns with the rich text editor store HTML
 * (CKEditor). Pickup shows it formatted, through a strict allow-list, and uses a plain-text
 * version wherever one line is needed (lists, titles, search, editing).
 */

const TAG = /<\/?(p|div|br|span|strong|b|em|i|u|ul|ol|li|h[1-6]|a|table|tr|td|blockquote|font|s|strike|sub|sup|hr)\b[^>]*>/i;

/** True if the text holds HTML markup rather than plain text. */
export function isHtml(s: string | null | undefined): boolean {
  return !!s && TAG.test(s);
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

function decode(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+|#39);/gi, (m, e: string) => {
    const k = e.toLowerCase();
    if (k in ENTITIES) return ENTITIES[k];
    if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16) || 32);
    if (k.startsWith('#')) return String.fromCodePoint(parseInt(k.slice(1), 10) || 32);
    return m;
  });
}

/** Plain text with line breaks for paragraphs and bullets for list items. Plain text passes through. */
export function htmlToText(s: string | null | undefined): string {
  if (!s) return '';
  if (!isHtml(s)) return s;
  const text = s
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|h[1-6]|tr|blockquote|ul|ol|table)>/gi, '\n')
    .replace(/<[^>]*>/g, '');
  return decode(text)
    .split('\n')
    .map((l) => l.replace(/[ \t ]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** All lines joined on one line (bullets become " · "), for list previews. */
export function oneLine(s: string | null | undefined): string {
  return htmlToText(s)
    .split('\n')
    .map((l) => l.replace(/^•\s*/, '').trim())
    .filter(Boolean)
    .join(' · ');
}

/** The first non-empty line, for one-line places like list rows. */
export function firstLine(s: string | null | undefined): string {
  return htmlToText(s).split('\n').find((l) => l.trim()) ?? '';
}

const KEEP = new Set(['P', 'BR', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'A', 'HR', 'SUB', 'SUP']);
const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'NOSCRIPT', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'IMG', 'VIDEO', 'AUDIO', 'LINK', 'META', 'HEAD', 'TITLE']);
// Containers that become paragraphs so their text stays on its own line.
const BLOCK = new Set(['DIV', 'TR', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER']);

/**
 * Rebuilds the HTML from scratch with only formatting tags and no attributes (links keep a
 * checked http(s) href). Nothing from the source runs: no scripts, styles, handlers or images.
 */
export function sanitizeHtml(html: string): string {
  const src = new DOMParser().parseFromString(html, 'text/html');
  const out = document.implementation.createHTMLDocument('');
  const root = out.createElement('div');

  const copy = (from: Node, to: Element) => {
    for (const child of Array.from(from.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        to.appendChild(out.createTextNode(child.textContent ?? ''));
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as Element;
      const tag = el.tagName.toUpperCase();
      if (DROP.has(tag)) continue;
      if (KEEP.has(tag)) {
        const clean = out.createElement(tag.toLowerCase());
        if (tag === 'A') {
          const href = el.getAttribute('href') ?? '';
          if (/^https?:\/\//i.test(href)) {
            clean.setAttribute('href', href);
            clean.setAttribute('target', '_blank');
            clean.setAttribute('rel', 'noopener noreferrer');
          }
        }
        copy(el, clean);
        to.appendChild(clean);
      } else if (BLOCK.has(tag) && el.querySelector('p,div,li,h1,h2,h3,h4,h5,h6,ul,ol,table,tr') === null && (el.textContent ?? '').trim()) {
        const p = out.createElement('p');
        copy(el, p);
        to.appendChild(p);
      } else {
        copy(el, to); // unwrap: keep the text, drop the tag (span, font, wrapper divs…)
      }
    }
  };
  copy(src.body, root);
  // Drop empty paragraphs left by the editor.
  for (const p of Array.from(root.querySelectorAll('p'))) if (!(p.textContent ?? '').trim() && !p.querySelector('br')) p.remove();
  return root.innerHTML;
}

/** Plain text as editor HTML: escaped, one paragraph per line. */
export function plainToHtml(s: string): string {
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return s
    .split('\n')
    .map((l) => `<p>${l.trim() ? esc(l) : '<br>'}</p>`)
    .join('');
}

const FORMATTING = /<(strong|b|em|i|u|s|ul|ol|li|a|h[1-6]|blockquote|sub|sup)\b/i;

/**
 * What to save from the editor: clean HTML when it has formatting, otherwise plain text,
 * so unformatted notes stay simple everywhere (search, exports, Dataverse).
 */
export function editorToStored(html: string | undefined): string {
  if (!html) return '';
  const clean = sanitizeHtml(html);
  return FORMATTING.test(clean) ? clean : htmlToText(clean);
}

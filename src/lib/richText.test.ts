import { describe, expect, it } from 'vitest';
import { firstLine, htmlToText, isHtml, oneLine, plainToHtml } from './richText';

const ck = '<div class="ck-content" data-wrapper="true" dir="ltr" style="--ck-image-style-spacing: 1.5em;"><div style="font-family:Segoe UI;font-size:11pt;"><p>Chicken &amp; avocado <strong>club</strong></p><ul><li>Extra ranch</li><li>No onions</li></ul><p>Pickup at 7&nbsp;PM</p></div></div>';

describe('rich text', () => {
  it('detects HTML and leaves plain text alone', () => {
    expect(isHtml(ck)).toBe(true);
    expect(isHtml('Pad thai, 3 < 4 stars')).toBe(false);
    expect(htmlToText('Line one\nLine two')).toBe('Line one\nLine two');
  });

  it('turns editor HTML into readable lines', () => {
    expect(htmlToText(ck)).toBe('Chicken & avocado club\n\n• Extra ranch\n• No onions\nPickup at 7 PM');
    expect(htmlToText('<p>A<br>B</p>')).toBe('A\nB');
    expect(firstLine(ck)).toBe('Chicken & avocado club');
    expect(htmlToText(null)).toBe('');
  });

  it('turns typed text into editor paragraphs', () => {
    expect(plainToHtml('Tacos <3\n\nExtra salsa')).toBe('<p>Tacos &lt;3</p><p><br></p><p>Extra salsa</p>');
  });

  it('previews notes on one line', () => {
    expect(oneLine(ck)).toBe('Chicken & avocado club · Extra ranch · No onions · Pickup at 7 PM');
    expect(oneLine('')).toBe('');
  });
});

export function escapeHTML(str: unknown): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function generateId(): string {
  return Math.random().toString(36).substring(2, 11) + Math.random().toString(36).substring(2, 6);
}

export function isMeaningfullyEmptyHtml(htmlStr: string): boolean {
  if (!htmlStr) return true;
  if (/<img\b|embed-card/i.test(htmlStr)) return false;
  const text = htmlStr.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length === 0;
}

export function stripHtmlPlain(htmlStr: string): string {
  if (!htmlStr) return '';
  return htmlStr
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeSafeMediaUrl(rawUrl: unknown): string {
  const s = String(rawUrl || '').trim();
  return /^(?:\/media\/|https?:\/\/)/i.test(s) ? s : '';
}

export function normalizeBtName(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').replace(/^@+/, '').trim().toLowerCase();
}

export function highlightQueryParts(text: string, query: string): Array<{ text: string; match: boolean }> {
  const raw = String(text || '');
  const cleanQ = query.trim();
  if (!cleanQ) return [{ text: raw, match: false }];
  const lowerText = raw.toLowerCase();
  const lowerQ = cleanQ.toLowerCase();
  const out: Array<{ text: string; match: boolean }> = [];
  let pos = 0;
  while (pos < raw.length) {
    const idx = lowerText.indexOf(lowerQ, pos);
    if (idx === -1) {
      out.push({ text: raw.slice(pos), match: false });
      break;
    }
    if (idx > pos) {
      out.push({ text: raw.slice(pos, idx), match: false });
    }
    out.push({ text: raw.slice(idx, idx + cleanQ.length), match: true });
    pos = idx + cleanQ.length;
  }
  return out;
}

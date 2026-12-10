const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
  '`': '&#96;',
};

// Escapes a value for use in HTML text or in a quoted attribute.
export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/[&<>"'`]/g, ch => HTML_ESCAPES[ch]);
}

// Builds a "#/section/<id>" link that survives any character in the id.
export function routeHref(section, id) {
  return escapeHtml(`#/${section}/${encodeURIComponent(id)}`);
}

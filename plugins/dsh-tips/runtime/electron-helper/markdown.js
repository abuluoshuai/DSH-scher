/**
 * dsh-tips Helper — Markdown renderer for desktop note windows.
 *
 * A copy of the Client's deliberately small GitHub-flavoured Markdown subset
 * (see client.js): headings, lists/task lists, GFM tables, blockquotes,
 * horizontal rules, fenced code, inline code, bold/italic/strikethrough and
 * http(s) links. Raw HTML is never interpreted — everything is escaped first,
 * then only our own safe tags are re-introduced. Loaded as a classic script in
 * the renderer (window.DshTipsMarkdown) and as CommonJS in Node tests.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DshTipsMarkdown = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  /** Escape first, then re-introduce only our own safe tags. */
  function renderInline(raw) {
    const codes = [];
    let text = escapeHtml(raw).replace(/`([^`]+)`/g, (_, code) => {
      codes.push(code);
      return `\u0000${codes.length - 1}\u0000`;
    });
    text = text
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return text.replace(/\u0000(\d+)\u0000/g, (_, index) => `<code>${codes[Number(index)]}</code>`);
  }

  /** Split one GFM-style table row; outer pipes optional, `\|` and pipes in code spans stay literal. */
  function splitTableRow(line) {
    let source = String(line ?? '').trim();
    if (source.startsWith('|')) source = source.slice(1);
    if (source.endsWith('|') && !source.endsWith('\\|')) source = source.slice(0, -1);
    const cells = [];
    let current = '';
    let inCode = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      if (ch === '\\' && source[i + 1] === '|') {
        current += '|';
        i += 1;
        continue;
      }
      if (ch === '`') {
        inCode = !inCode;
        current += ch;
        continue;
      }
      if (ch === '|' && !inCode) {
        cells.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }
    cells.push(current.trim());
    return cells;
  }

  /** A GFM delimiter row: `:?-+:?` per cell, with at least one pipe on the line. */
  function isTableDelimiterRow(line) {
    if (!line.includes('|')) return false;
    const cells = splitTableRow(line);
    return cells.length > 0 && cells.every(cell => /^:?-+:?$/.test(cell));
  }

  function isTableBodyRow(line) {
    if (line.trim() === '' || !line.includes('|')) return false;
    if (/^\s*(?:#{1,6}\s|>|`{3,}|~{3,}|[-*+]\s|\d+\.\s)/.test(line)) return false;
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) return false;
    return true;
  }

  function tableStartsAt(lines, index) {
    if (index + 1 >= lines.length) return false;
    const header = lines[index];
    const delimiter = lines[index + 1];
    if (!header.includes('|')) return false;
    if (/^\s*(?:[-*+]\s|\d+\.\s|>|#{1,6}\s|`{3,}|~{3,})/.test(header)) return false;
    if (!isTableDelimiterRow(delimiter)) return false;
    return splitTableRow(header).length === splitTableRow(delimiter).length;
  }

  function renderTable(headerLine, delimiterLine, rowLines) {
    const headers = splitTableRow(headerLine);
    const alignments = splitTableRow(delimiterLine).map(cell => {
      const left = cell.startsWith(':');
      const right = cell.endsWith(':');
      return left && right ? 'center' : right ? 'right' : left ? 'left' : '';
    });
    const alignAttr = alignment => (alignment === '' ? '' : ` style="text-align:${alignment}"`);
    const cellHtml = (tag, text, index) => `<${tag}${alignAttr(alignments[index] ?? '')}>${text === '' ? '&nbsp;' : renderInline(text)}</${tag}>`;
    const head = `<tr>${headers.map((cell, index) => cellHtml('th', cell, index)).join('')}</tr>`;
    const body = rowLines.map(line => {
      const cells = splitTableRow(line);
      return `<tr>${headers.map((_, index) => cellHtml('td', cells[index] ?? '', index)).join('')}</tr>`;
    }).join('');
    return `<div class="tips-table-wrap"><table class="tips-table"><thead>${head}</thead>${body === '' ? '' : `<tbody>${body}</tbody>`}</table></div>`;
  }

  /**
   * Render the Markdown subset to HTML. Every piece of source is escaped before
   * our own tags are added; raw HTML/script can never survive as markup.
   */
  function renderMarkdown(source) {
    const lines = String(source ?? '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let paragraph = [];
    let index = 0;
    const flush = () => {
      if (paragraph.length > 0) {
        out.push(`<p>${renderInline(paragraph.join(' '))}</p>`);
        paragraph = [];
      }
    };
    while (index < lines.length) {
      const line = lines[index];
      const fence = line.match(/^(`{3,}|~{3,})\s*(.*)$/);
      if (fence !== null) {
        flush();
        const mark = fence[1][0];
        const length = fence[1].length;
        const lang = fence[2].trim();
        const closer = new RegExp(`^${mark}{${length},}\\s*$`);
        index += 1;
        const code = [];
        while (index < lines.length && !closer.test(lines[index])) {
          code.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        out.push(`<pre>${lang ? `<div class="code-cap">${escapeHtml(lang)}</div>` : ''}<code>${escapeHtml(code.join('\n'))}</code></pre>`);
        continue;
      }
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading !== null) {
        flush();
        const level = Math.min(6, Math.max(2, heading[1].length));
        out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
        index += 1;
        continue;
      }
      if (tableStartsAt(lines, index)) {
        flush();
        const header = lines[index];
        const delimiter = lines[index + 1];
        index += 2;
        const rows = [];
        while (index < lines.length && isTableBodyRow(lines[index])) {
          rows.push(lines[index]);
          index += 1;
        }
        out.push(renderTable(header, delimiter, rows));
        continue;
      }
      if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        flush();
        out.push('<hr>');
        index += 1;
        continue;
      }
      if (/^>\s?/.test(line)) {
        flush();
        const quoted = [];
        while (index < lines.length && /^>\s?/.test(lines[index])) {
          quoted.push(lines[index].replace(/^>\s?/, ''));
          index += 1;
        }
        out.push(`<blockquote><p>${renderInline(quoted.join(' '))}</p></blockquote>`);
        continue;
      }
      if (/^\s*[-*]\s+/.test(line)) {
        flush();
        const items = [];
        while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) {
          const body = lines[index].replace(/^\s*[-*]\s+/, '');
          index += 1;
          const task = body.match(/^\[([ xX])\]\s+(.*)$/);
          if (task) {
            items.push(`<li class="task"><input type="checkbox" disabled${task[1].toLowerCase() === 'x' ? ' checked' : ''}>${renderInline(task[2])}</li>`);
          } else {
            items.push(`<li>${renderInline(body)}</li>`);
          }
        }
        out.push(`<ul>${items.join('')}</ul>`);
        continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        flush();
        const items = [];
        while (index < lines.length && /^\s*\d+\.\s+/.test(lines[index])) {
          items.push(`<li>${renderInline(lines[index].replace(/^\s*\d+\.\s+/, ''))}</li>`);
          index += 1;
        }
        out.push(`<ol>${items.join('')}</ol>`);
        continue;
      }
      if (line.trim() === '') {
        flush();
        index += 1;
        continue;
      }
      paragraph.push(line.trim());
      index += 1;
    }
    flush();
    return out.join('\n');
  }

  return { escapeHtml, renderInline, splitTableRow, isTableDelimiterRow, renderTable, renderMarkdown };
});

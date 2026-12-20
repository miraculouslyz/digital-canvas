const KEYWORDS = new Set([
  "module", "endmodule", "input", "output", "inout", "wire", "reg", "logic", "bit",
  "assign", "always", "always_ff", "always_comb", "always_latch", "begin", "end",
  "if", "else", "case", "casex", "casez", "endcase", "default", "for", "while",
  "generate", "endgenerate", "genvar", "localparam", "parameter", "posedge", "negedge",
  "function", "endfunction", "task", "endtask", "return", "typedef", "enum", "struct",
  "packed", "signed", "unsigned", "integer", "real", "initial", "or", "and", "not", "buf"
]);

const TYPES = new Set([
  "wire", "reg", "logic", "bit", "input", "output", "inout", "integer", "localparam", "parameter", "genvar", "signed", "unsigned"
]);

const TOKEN_RE = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|`[A-Za-z_][A-Za-z0-9_]*|\b\d*'s?[bBoOdDhH][0-9a-fA-FxXzZ_?]+\b|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_$]*\b)/g;

export function escapeHtml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function highlightSegment(text, searchTerm) {
  if (!searchTerm) return escapeHtml(text);
  const lo = text.toLowerCase(), q = searchTerm.toLowerCase();
  let out = "", i = 0;
  while (i < text.length) {
    const idx = lo.indexOf(q, i);
    if (idx < 0) { out += escapeHtml(text.slice(i)); break; }
    out += escapeHtml(text.slice(i, idx)) + '<mark class="sv-mark">' + escapeHtml(text.slice(idx, idx + q.length)) + "</mark>";
    i = idx + q.length;
  }
  return out;
}

export function renderVerilogHtml(code, { searchTerm = "", probeNames = null } = {}) {
  if (!code) return { html: "", lines: 0, matches: 0 };
  const lines = code.split(/\r?\n/);
  const probeSet = probeNames ? new Set(probeNames.filter(Boolean)) : null;
  let matchCount = 0;
  let inBlockComment = false;

  const rendered = lines.map((line, idx) => {
    let html = "";
    let lineHasProbe = false;
    let rest = line;

    if (inBlockComment) {
      const end = rest.indexOf("*/");
      if (end < 0) {
        return `<span class="sv-line" data-line="${idx + 1}"><span class="sv-cmt">${highlightSegment(rest, searchTerm)}</span></span>`;
      }
      html += `<span class="sv-cmt">${highlightSegment(rest.slice(0, end + 2), searchTerm)}</span>`;
      rest = rest.slice(end + 2);
      inBlockComment = false;
    }

    let last = 0;
    TOKEN_RE.lastIndex = 0;
    let m;
    while ((m = TOKEN_RE.exec(rest)) !== null) {
      if (m.index > last) html += highlightSegment(rest.slice(last, m.index), searchTerm);
      const tok = m[0];
      if (tok.startsWith("//") || tok.startsWith("/*")) {
        html += `<span class="sv-cmt">${highlightSegment(tok, searchTerm)}</span>`;
      } else if (tok.startsWith('"')) {
        html += `<span class="sv-str">${highlightSegment(tok, searchTerm)}</span>`;
      } else if (tok.startsWith("`")) {
        html += `<span class="sv-dir">${highlightSegment(tok, searchTerm)}</span>`;
      } else if (/^\d/.test(tok)) {
        html += `<span class="sv-num">${highlightSegment(tok, searchTerm)}</span>`;
      } else if (TYPES.has(tok)) {
        html += `<span class="sv-type">${highlightSegment(tok, searchTerm)}</span>`;
      } else if (KEYWORDS.has(tok)) {
        html += `<span class="sv-kw">${highlightSegment(tok, searchTerm)}</span>`;
      } else {
        const isProbe = probeSet?.has(tok);
        if (isProbe) lineHasProbe = true;
        html += `<span class="sv-ident${isProbe ? " probe-token" : ""}" data-sv-ident="${escapeHtml(tok)}">${highlightSegment(tok, searchTerm)}</span>`;
      }
      last = TOKEN_RE.lastIndex;
    }
    if (last < rest.length) {
      const tail = rest.slice(last);
      const openBlock = tail.indexOf("/*");
      if (openBlock >= 0) {
        inBlockComment = true;
        html += highlightSegment(tail.slice(0, openBlock), searchTerm) +
          `<span class="sv-cmt">${highlightSegment(tail.slice(openBlock), searchTerm)}</span>`;
      } else {
        html += highlightSegment(tail, searchTerm);
      }
    }
    if (searchTerm) {
      const lo = line.toLowerCase(), q = searchTerm.toLowerCase();
      let pos = 0;
      while ((pos = lo.indexOf(q, pos)) >= 0) { matchCount++; pos += q.length; }
    }
    return `<span class="sv-line${lineHasProbe ? " probe-hit" : ""}" data-line="${idx + 1}">${html || " "}</span>`;
  });

  return { html: rendered.join(""), lines: lines.length, matches: matchCount };
}

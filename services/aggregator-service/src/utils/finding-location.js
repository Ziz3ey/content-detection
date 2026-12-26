const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const SKIP_TEXT_TAGS = new Set(["script", "style", "noscript", "template"]);

const BLOCK_RECORD_TAGS = new Set([
  "title",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "li",
  "td",
  "th",
  "a",
  "blockquote",
  "figcaption",
  "article",
  "section",
  "header",
  "nav",
  "aside",
  "footer",
  "main",
  "div",
  "body",
]);

function safePagePath(pageUrl) {
  if (!pageUrl || typeof pageUrl !== "string") return "/";
  try {
    const parsed = new URL(pageUrl);
    return `${parsed.pathname || "/"}${parsed.search || ""}`;
  } catch {
    return pageUrl;
  }
}

function decodeHtmlEntities(input) {
  if (!input || typeof input !== "string") return "";
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    });
}

function collapseSpaces(value) {
  return decodeHtmlEntities(String(value || "")).replace(/\s+/g, " ").trim();
}

function parseTagAttributes(attrText) {
  const attrs = {};
  if (!attrText) return attrs;
  const regex = /([a-zA-Z0-9:_-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = regex.exec(attrText)) !== null) {
    const name = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeHtmlEntities(val);
  }
  return attrs;
}

function formatFrameSegment(frame) {
  let seg = frame.tag;
  if (frame.id && /^[a-zA-Z0-9_-]{1,32}$/.test(frame.id)) {
    seg += `#${frame.id}`;
  } else if (frame.className) {
    const firstClass = frame.className.trim().split(/\s+/)[0];
    if (firstClass && /^[a-zA-Z0-9_-]{1,32}$/.test(firstClass)) {
      seg += `.${firstClass}`;
    }
  }
  return seg;
}

function buildSelectorFromStack(stack) {
  if (!Array.isArray(stack) || stack.length === 0) return "body";
  const filtered = stack.filter((frame) => frame.tag !== "html");
  const target = filtered.length > 0 ? filtered : stack;
  const sliced = target.length > 4 ? target.slice(-4) : target;
  return sliced.map(formatFrameSegment).join(" > ");
}

function resolveSectionLabel(stack) {
  if (!Array.isArray(stack) || stack.length === 0) return "Isi Halaman";
  const tags = stack.map((f) => f.tag);
  const leaf = tags[tags.length - 1];

  if (tags.includes("title")) return "Judul Halaman (<title>)";
  if (tags.includes("meta")) return "Meta Tag (<meta>)";
  if (tags.includes("nav")) return `Navigasi (<${leaf}>)`;
  if (tags.includes("header")) return `Header (<${leaf}>)`;
  if (tags.includes("footer")) return `Footer (<${leaf}>)`;
  if (tags.includes("aside")) return `Sidebar (<${leaf}>)`;

  if (/^h[1-6]$/.test(leaf)) return `Judul Bagian (<${leaf}>)`;
  if (leaf === "a") return "Tautan (<a>)";
  if (leaf === "img") return "Atribut Gambar (<img>)";
  if (leaf === "p") return "Paragraf (<p>)";
  if (leaf === "li") return "Daftar (<li>)";
  if (leaf === "td" || leaf === "th") return `Sel Tabel (<${leaf}>)`;
  if (tags.includes("main") || tags.includes("article")) {
    return `Konten Utama (<${leaf}>)`;
  }
  return `Elemen <${leaf}>`;
}

function countNewlinesBetween(source, startIdx, endIdx) {
  let count = 0;
  for (let i = startIdx; i < endIdx; i += 1) {
    if (source.charCodeAt(i) === 10) count += 1;
  }
  return count;
}

function formatLocationLabel({ section, selector, line, path, charRange }) {
  const parts = [];
  if (section) parts.push(section);
  if (selector) parts.push(selector);
  if (Number.isInteger(line) && line > 0) parts.push(`Baris HTML ${line}`);
  if (parts.length === 0 && path) parts.push(path);
  if (parts.length === 0 && charRange) parts.push(`Karakter ${charRange}`);
  return parts.join(" · ");
}

function resolveSafeUrl(href, baseUrl) {
  if (!href) return "";
  try {
    return new URL(href, baseUrl || undefined).href;
  } catch {
    return href;
  }
}

function buildHtmlContextIndex(rawHtml, pageUrl = "") {
  if (!rawHtml || typeof rawHtml !== "string") {
    return null;
  }

  const stack = [];
  const leafSegments = [];
  const blockEntries = [];
  const attrBlocks = [];
  const anchors = [];
  const metaRefreshes = [];
  let titleEntry = null;
  let bodyLine = null;

  const tagRegex = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g;
  let lastIndex = 0;
  let currentLine = 1;
  let match;

  while ((match = tagRegex.exec(rawHtml)) !== null) {
    const tagStart = match.index;
    if (tagStart > lastIndex) {
      const textChunk = rawHtml.slice(lastIndex, tagStart);
      const isSkipped = stack.some((frame) => SKIP_TEXT_TAGS.has(frame.tag));
      if (!isSkipped) {
        const cleaned = collapseSpaces(textChunk);
        if (cleaned) {
          const lineOffset = textChunk.search(/\S/);
          const segLine =
            lineOffset >= 0
              ? currentLine + countNewlinesBetween(textChunk, 0, lineOffset)
              : currentLine;
          leafSegments.push({
            text: cleaned,
            lowerText: cleaned.toLowerCase(),
            section: resolveSectionLabel(stack),
            selector: buildSelectorFromStack(stack),
            line: segLine,
          });
          for (const frame of stack) {
            if (frame.buffer !== undefined && frame.buffer.length < 4000) {
              frame.buffer = frame.buffer ? `${frame.buffer} ${cleaned}` : cleaned;
            }
          }
        }
      }
      currentLine += countNewlinesBetween(rawHtml, lastIndex, tagStart);
    }

    const fullTag = match[0];
    const tagLine = currentLine;
    currentLine += countNewlinesBetween(fullTag, 0, fullTag.length);
    lastIndex = tagRegex.lastIndex;

    if (fullTag.startsWith("<!--")) {
      continue;
    }

    const isClosing = fullTag.startsWith("</");
    const tagName = String(match[1] || "").toLowerCase();
    const rawAttrs = match[2] || "";
    const isSelfClosing = VOID_TAGS.has(tagName) || /\/\s*>$/.test(rawAttrs);

    if (!isClosing) {
      const attrs = parseTagAttributes(rawAttrs);
      const frame = {
        tag: tagName,
        id: attrs.id || "",
        className: attrs.class || "",
        line: tagLine,
        attrs,
        section: resolveSectionLabel([...stack, { tag: tagName, id: attrs.id || "", className: attrs.class || "" }]),
        selector: buildSelectorFromStack([...stack, { tag: tagName, id: attrs.id || "", className: attrs.class || "" }]),
        ...(BLOCK_RECORD_TAGS.has(tagName) ? { buffer: "" } : {}),
      };

      if (tagName === "body" && bodyLine === null) {
        bodyLine = tagLine;
      }

      if (tagName === "img") {
        const imgParts = [attrs.alt, attrs.title].map(collapseSpaces).filter(Boolean);
        if (imgParts.length > 0) {
          const combined = imgParts.join(" ");
          attrBlocks.push({
            text: combined,
            lowerText: combined.toLowerCase(),
            section: "Atribut Gambar (<img>)",
            selector: frame.selector,
            line: tagLine,
          });
        }
      } else if (tagName === "meta") {
        const equiv = String(attrs["http-equiv"] || "").trim().toLowerCase();
        if (equiv === "refresh" && attrs.content) {
          const urlMatch = String(attrs.content).match(/url\s*=\s*['"]?([^'";\s]+)['"]?/i);
          if (urlMatch && urlMatch[1]) {
            const target = resolveSafeUrl(urlMatch[1].trim(), pageUrl);
            metaRefreshes.push({
              href: urlMatch[1].trim(),
              resolvedUrl: target,
              anchorText: "Meta Refresh Redirect",
              section: "Meta Redirect (<meta>)",
              selector: "head > meta[http-equiv=refresh]",
              line: tagLine,
            });
          }
        }
      }

      if (!isSelfClosing) {
        stack.push(frame);
      }
    } else {
      for (let i = stack.length - 1; i >= 0; i -= 1) {
        if (stack[i].tag === tagName) {
          const closed = stack[i];
          stack.splice(i);
          const closedText = collapseSpaces(closed.buffer || "");
          if (tagName === "title" && closedText && !titleEntry) {
            titleEntry = {
              text: closedText,
              lowerText: closedText.toLowerCase(),
              section: "Judul Halaman (<title>)",
              selector: closed.selector,
              line: closed.line,
            };
          }
          if (tagName === "a" && closed.attrs?.href !== undefined) {
            const href = String(closed.attrs.href || "").trim();
            anchors.push({
              href,
              resolvedUrl: resolveSafeUrl(href, pageUrl),
              anchorText: closedText || null,
              section: closed.section,
              selector: closed.selector,
              line: closed.line,
            });
          }
          if (closedText && BLOCK_RECORD_TAGS.has(tagName) && tagName !== "body") {
            blockEntries.push({
              tag: tagName,
              text: closedText,
              lowerText: closedText.toLowerCase(),
              section: closed.section,
              selector: closed.selector,
              line: closed.line,
            });
          }
          break;
        }
      }
    }
  }

  // Finalize any unclosed frames if HTML is slightly malformed
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    const frame = stack[i];
    const closedText = collapseSpaces(frame.buffer || "");
    if (frame.tag === "a" && frame.attrs?.href !== undefined) {
      const href = String(frame.attrs.href || "").trim();
      anchors.push({
        href,
        resolvedUrl: resolveSafeUrl(href, pageUrl),
        anchorText: closedText || null,
        section: frame.section,
        selector: frame.selector,
        line: frame.line,
      });
    }
    if (closedText && BLOCK_RECORD_TAGS.has(frame.tag) && frame.tag !== "body") {
      blockEntries.push({
        tag: frame.tag,
        text: closedText,
        lowerText: closedText.toLowerCase(),
        section: frame.section,
        selector: frame.selector,
        line: frame.line,
      });
    }
  }

  return {
    titleEntry,
    bodyLine,
    leafSegments,
    blockEntries,
    attrBlocks,
    anchors,
    metaRefreshes,
  };
}

function findPatternOccurrenceInHtml(htmlIndex, pattern, occurrenceIndex = 0) {
  if (!htmlIndex || !pattern) return null;
  const needle = String(pattern).trim().toLowerCase();
  if (!needle) return null;

  const findNth = (list) => {
    const matches = [];
    for (const item of list) {
      if (item.lowerText && item.lowerText.includes(needle)) {
        matches.push(item);
      }
    }
    if (matches.length === 0) return null;
    return matches[Math.min(occurrenceIndex, matches.length - 1)];
  };

  // Prioritize leaf text segments, then innermost block tags (handles inline tags like <b>slot</b>), then img attrs
  return (
    findNth(htmlIndex.leafSegments) ||
    findNth(htmlIndex.blockEntries) ||
    findNth(htmlIndex.attrBlocks) ||
    null
  );
}

function buildTextSnippet(rawText, pattern, start, end, radius = 75) {
  const source = typeof rawText === "string" ? rawText : "";
  if (!source.trim()) return null;

  const lowerPattern = String(pattern || "").trim().toLowerCase();
  let matchStart = typeof start === "number" && start >= 0 ? start : -1;
  let matchEnd = typeof end === "number" && end >= matchStart ? end : -1;

  if (matchStart >= 0 && matchEnd >= matchStart) {
    const slice = source.slice(matchStart, matchEnd + 1).toLowerCase();
    if (lowerPattern && !slice.includes(lowerPattern)) {
      matchStart = -1;
      matchEnd = -1;
    }
  }

  if (matchStart < 0 && lowerPattern) {
    const idx = source.toLowerCase().indexOf(lowerPattern);
    if (idx >= 0) {
      matchStart = idx;
      matchEnd = idx + lowerPattern.length - 1;
    }
  }

  if (matchStart < 0) {
    return null;
  }

  let ctxStart = Math.max(0, matchStart - radius);
  let ctxEnd = Math.min(source.length, matchEnd + 1 + radius);

  if (ctxStart > 0) {
    const spaceIdx = source.indexOf(" ", ctxStart);
    if (spaceIdx > ctxStart && spaceIdx < matchStart) {
      ctxStart = spaceIdx + 1;
    }
  }
  if (ctxEnd < source.length) {
    const lastSpaceIdx = source.lastIndexOf(" ", ctxEnd);
    if (lastSpaceIdx > matchEnd + 1) {
      ctxEnd = lastSpaceIdx;
    }
  }

  const excerpt = source.slice(ctxStart, ctxEnd).trim();
  if (!excerpt) return null;
  return `${ctxStart > 0 ? "..." : ""}${excerpt}${ctxEnd < source.length ? "..." : ""}`;
}

function normalizeUrlCompare(urlStr) {
  if (!urlStr) return "";
  return String(urlStr).trim().replace(/#.*$/, "").replace(/\/+$/, "");
}

function findAnchorForLink(htmlIndex, targetUrl, pageUrl) {
  if (!htmlIndex || !targetUrl) return null;
  const normalizedTarget = normalizeUrlCompare(targetUrl);

  const candidates = [...htmlIndex.anchors, ...htmlIndex.metaRefreshes];
  const exact = candidates.find(
    (entry) =>
      entry.resolvedUrl === targetUrl ||
      entry.href === targetUrl ||
      normalizeUrlCompare(entry.resolvedUrl) === normalizedTarget ||
      normalizeUrlCompare(resolveSafeUrl(entry.href, pageUrl)) === normalizedTarget,
  );
  return exact || null;
}

function buildTextFragmentUrl(pageUrl, snippet, pattern) {
  if (!pageUrl || typeof pageUrl !== "string") return null;
  let base;
  try {
    const parsed = new URL(pageUrl);
    parsed.hash = "";
    base = parsed.href;
  } catch {
    return null;
  }

  let fragment = "";
  const cleanPattern = String(pattern || "").replace(/\s+/g, " ").trim();
  const cleanSnippet = String(snippet || "").replace(/^\.\.\.|\.\.\.$/g, "").replace(/\s+/g, " ").trim();

  if (cleanSnippet && cleanPattern) {
    const lowerSnippet = cleanSnippet.toLowerCase();
    const lowerPattern = cleanPattern.toLowerCase();
    const idx = lowerSnippet.indexOf(lowerPattern);
    if (idx >= 0) {
      const start = Math.max(0, idx - 20);
      const end = Math.min(cleanSnippet.length, idx + cleanPattern.length + 20);
      let phrase = cleanSnippet.slice(start, end).trim();
      // Trim partial edge words so text fragment matching is reliable in browsers
      if (start > 0) {
        const sp = phrase.indexOf(" ");
        if (sp > 0 && sp < idx - start) phrase = phrase.slice(sp + 1).trim();
      }
      if (end < cleanSnippet.length) {
        const lastSp = phrase.lastIndexOf(" ");
        if (lastSp > (idx - start) + cleanPattern.length) phrase = phrase.slice(0, lastSp).trim();
      }
      fragment = phrase || cleanPattern;
    } else {
      fragment = cleanPattern;
    }
  } else {
    fragment = cleanPattern || cleanSnippet.slice(0, 60);
  }

  if (!fragment) return null;
  return `${base}#:~:text=${encodeURIComponent(fragment)}`;
}

function extractCodeContext(rawHtml, targetLine, radius = 3) {
  if (!rawHtml || typeof rawHtml !== "string" || !Number.isInteger(targetLine) || targetLine < 1) {
    return null;
  }
  const allLines = rawHtml.split(/\r?\n/);
  if (targetLine > allLines.length) return null;
  const startLine = Math.max(1, targetLine - radius);
  const endLine = Math.min(allLines.length, targetLine + radius);
  const lines = [];
  for (let ln = startLine; ln <= endLine; ln += 1) {
    const raw = allLines[ln - 1] ?? "";
    lines.push({
      number: ln,
      text: raw.length > 400 ? `${raw.slice(0, 400)}...` : raw,
      isHighlight: ln === targetLine,
    });
  }
  return {
    startLine,
    endLine,
    highlightLine: targetLine,
    totalLines: allLines.length,
    lines,
  };
}

function enrichDetectionsWithLocation({ page = {}, detections = {} }) {
  if (!detections || typeof detections !== "object") {
    return detections;
  }

  const pageUrl = page.url || "";
  const pagePath = safePagePath(pageUrl);
  const rawText = typeof page.text === "string" ? page.text : "";
  const rawHtml = typeof page.html === "string" ? page.html : "";

  const needsHtmlIndex =
    Boolean(rawHtml) &&
    (detections.textDetection?.data?.detected === true ||
      detections.linkDetection?.data?.detected === true ||
      detections.defacementDetection?.data?.detected === true);

  const htmlIndex = needsHtmlIndex ? buildHtmlContextIndex(rawHtml, pageUrl) : null;
  const next = { ...detections };

  // 1. Enrich Text Detection matches with snippet & HTML location
  if (next.textDetection?.success === true && Array.isArray(next.textDetection.data?.categories)) {
    const occurrenceMap = new Map();
    const categories = next.textDetection.data.categories.map((cat) => {
      const matches = Array.isArray(cat.matches) ? cat.matches : [];
      const enrichedMatches = matches.map((match) => {
        const pattern = match?.pattern || "";
        const patternKey = pattern.toLowerCase();
        const occIndex = occurrenceMap.get(patternKey) || 0;
        occurrenceMap.set(patternKey, occIndex + 1);

        const charRange =
          typeof match?.start === "number" && typeof match?.end === "number"
            ? `${match.start}-${match.end}`
            : null;
        const snippet =
          match?.snippet ||
          buildTextSnippet(rawText, pattern, match?.start, match?.end) ||
          null;
        const htmlMatch = findPatternOccurrenceInHtml(htmlIndex, pattern, occIndex);
        const lineNum = htmlMatch?.line ?? null;
        const textFragmentUrl = buildTextFragmentUrl(pageUrl, snippet || htmlMatch?.text, pattern);
        const codeBlock = lineNum ? extractCodeContext(rawHtml, lineNum, 3) : null;
        const location = match?.location || {
          url: pageUrl,
          path: pagePath,
          section: htmlMatch?.section || "Konten Halaman",
          selector: htmlMatch?.selector || null,
          line: lineNum,
          charRange,
          textFragmentUrl,
          viewSourceUrl: pageUrl ? `view-source:${pageUrl}` : null,
          ...(codeBlock ? { codeBlock } : {}),
          label: formatLocationLabel({
            section: htmlMatch?.section || "Konten Halaman",
            selector: htmlMatch?.selector || null,
            line: lineNum,
            path: pagePath,
            charRange,
          }),
        };

        return {
          ...match,
          ...(snippet ? { snippet } : {}),
          location,
        };
      });

      return { ...cat, matches: enrichedMatches };
    });

    next.textDetection = {
      ...next.textDetection,
      data: {
        ...next.textDetection.data,
        categories,
      },
    };
  }

  // 2. Enrich Link Detection links with anchorText & HTML location
  if (next.linkDetection?.success === true && Array.isArray(next.linkDetection.data?.links)) {
    const links = next.linkDetection.data.links.map((link) => {
      const hasFindings = link?.detected === true || (Array.isArray(link?.indicators) && link.indicators.length > 0);
      if (!hasFindings) return link;

      const anchor = findAnchorForLink(htmlIndex, link.url, pageUrl);
      const anchorText = link.anchorText || anchor?.anchorText || null;
      const lineNum = anchor?.line ?? null;
      const textFragmentUrl = buildTextFragmentUrl(pageUrl, anchorText, anchorText || link.url);
      const codeBlock = lineNum ? extractCodeContext(rawHtml, lineNum, 3) : null;
      const location = link.location || {
        url: pageUrl,
        path: pagePath,
        section: anchor?.section || "Tautan Halaman",
        selector: anchor?.selector || null,
        line: lineNum,
        textFragmentUrl,
        viewSourceUrl: pageUrl ? `view-source:${pageUrl}` : null,
        ...(codeBlock ? { codeBlock } : {}),
        label: formatLocationLabel({
          section: anchor?.section || "Tautan Halaman",
          selector: anchor?.selector || null,
          line: lineNum,
          path: pagePath,
        }),
      };

      return {
        ...link,
        ...(anchorText ? { anchorText } : {}),
        location,
      };
    });

    next.linkDetection = {
      ...next.linkDetection,
      data: {
        ...next.linkDetection.data,
        links,
      },
    };
  }

  // 3. Enrich Defacement Detection indicators with section/line/snippet location
  if (
    next.defacementDetection?.success === true &&
    Array.isArray(next.defacementDetection.data?.indicators)
  ) {
    const indicators = next.defacementDetection.data.indicators.map((ind) => {
      if (!ind || typeof ind !== "object") return ind;
      let section = "Struktur Halaman";
      let selector = "body";
      let line = htmlIndex?.bodyLine ?? null;
      let snippet = ind.snippet || null;

      if (ind.type === "title_mismatch") {
        section = "Judul Halaman (<title>)";
        selector = htmlIndex?.titleEntry?.selector || "head > title";
        line = htmlIndex?.titleEntry?.line ?? line;
        snippet = snippet || htmlIndex?.titleEntry?.text || page.title || null;
      } else if (ind.type === "content_change") {
        section = "Isi Konten Utama (<body>)";
        selector = "body";
        line = htmlIndex?.bodyLine ?? null;
        if (!snippet && rawText) {
          snippet = rawText.length > 160 ? `${rawText.slice(0, 160).trim()}...` : rawText;
        }
      } else if (ind.pattern) {
        const htmlMatch = findPatternOccurrenceInHtml(htmlIndex, ind.pattern, 0);
        section = htmlMatch?.section || "Konten Halaman";
        selector = htmlMatch?.selector || "body";
        line = htmlMatch?.line ?? line;
        snippet = snippet || buildTextSnippet(rawText, ind.pattern, -1, -1) || htmlMatch?.text || null;
      }

      const textFragmentUrl = buildTextFragmentUrl(pageUrl, snippet, ind.pattern || snippet);
      const codeBlock = line ? extractCodeContext(rawHtml, line, 3) : null;
      const location = ind.location || {
        url: pageUrl,
        path: pagePath,
        section,
        selector,
        line,
        textFragmentUrl,
        viewSourceUrl: pageUrl ? `view-source:${pageUrl}` : null,
        ...(codeBlock ? { codeBlock } : {}),
        label: formatLocationLabel({ section, selector, line, path: pagePath }),
      };

      return {
        ...ind,
        ...(snippet ? { snippet } : {}),
        location,
      };
    });

    next.defacementDetection = {
      ...next.defacementDetection,
      data: {
        ...next.defacementDetection.data,
        indicators,
      },
    };
  }

  return next;
}

module.exports = {
  buildHtmlContextIndex,
  buildTextFragmentUrl,
  buildTextSnippet,
  enrichDetectionsWithLocation,
  extractCodeContext,
  safePagePath,
};

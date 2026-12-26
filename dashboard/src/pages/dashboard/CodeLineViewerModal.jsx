import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  LoaderCircle,
  Search,
} from "lucide-react";
import { fetchScanSource } from "../../api.js";
import { Badge, Button, Modal } from "../../components/index.js";

function buildFullHtmlLines(rawHtml) {
  if (!rawHtml || typeof rawHtml !== "string") return [];
  return rawHtml.split(/\r?\n/).map((text, idx) => ({
    number: idx + 1,
    text,
  }));
}

export function CodeLineViewerModal({
  open = false,
  onClose,
  scanId = null,
  pageUrl = "",
  finding = null,
}) {
  const [viewMode, setViewMode] = useState("snippet");
  const [fullHtml, setFullHtml] = useState(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [copiedKey, setCopiedKey] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const highlightedRowRef = useRef(null);

  const loc = finding?.location || {};
  const targetLine = Number.isInteger(loc.line) && loc.line > 0 ? loc.line : null;
  const codeBlock = loc.codeBlock || null;
  const keyword = finding?.detail || finding?.pattern || finding?.url || "";
  const textFragmentUrl = loc.textFragmentUrl || null;
  const viewSourceUrl = loc.viewSourceUrl || (pageUrl ? `view-source:${pageUrl}` : null);

  useEffect(() => {
    if (!open) {
      setViewMode("snippet");
      setLoadError("");
      setCopiedKey("");
      setSearchTerm("");
      return;
    }
    if (!codeBlock && scanId) {
      setViewMode("full");
    } else {
      setViewMode("snippet");
    }
  }, [open, scanId, codeBlock]);

  useEffect(() => {
    if (!open || viewMode !== "full" || !scanId || fullHtml !== null) return;
    let active = true;
    setLoadingFull(true);
    setLoadError("");
    fetchScanSource(scanId)
      .then((data) => {
        if (!active) return;
        if (data?.available && data.sourceHtml) {
          setFullHtml(data.sourceHtml);
        } else {
          setLoadError(
            "Snapshot HTML lengkap tidak tersimpan untuk pemindaian lama ini. Gunakan tab Blok Kode atau buka view-source langsung di browser.",
          );
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err.message || "Gagal memuat kode sumber HTML.");
      })
      .finally(() => {
        if (active) setLoadingFull(false);
      });
    return () => {
      active = false;
    };
  }, [open, viewMode, scanId, fullHtml]);

  const fullLines = useMemo(() => buildFullHtmlLines(fullHtml), [fullHtml]);
  const displayLines = useMemo(() => {
    if (viewMode === "full") {
      if (!searchTerm.trim()) return fullLines;
      const lower = searchTerm.toLowerCase();
      return fullLines.filter((l) => l.text.toLowerCase().includes(lower) || l.number === targetLine);
    }
    if (Array.isArray(codeBlock?.lines)) {
      return codeBlock.lines;
    }
    return [];
  }, [viewMode, fullLines, codeBlock, searchTerm, targetLine]);

  // Auto-scroll directly to the highlighted line
  useEffect(() => {
    if (!open || loadingFull) return;
    const timer = setTimeout(() => {
      if (highlightedRowRef.current && typeof highlightedRowRef.current.scrollIntoView === "function") {
        highlightedRowRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [open, viewMode, loadingFull, displayLines.length]);

  const copyText = (value, key) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 2000);
  };

  if (!open) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={targetLine ? `Blok Kode Sumber — Baris HTML ${targetLine}` : "Inspeksi Blok Kode Sumber"}
      size="lg"
    >
      <div className="sd-code-modal">
        <div className="sd-code-modal__meta">
          <div className="sd-code-modal__meta-row">
            <span className="sd-code-modal__label">URL:</span>
            <code className="sd-code-modal__url">{pageUrl}</code>
          </div>
          <div className="sd-code-modal__meta-row">
            {loc.section && <Badge tone="info">{loc.section}</Badge>}
            {loc.selector && <code className="sd-location-selector">{loc.selector}</code>}
            {targetLine && <Badge tone="danger">Baris {targetLine}</Badge>}
            {keyword && <Badge tone="warning">Indikator: {keyword}</Badge>}
          </div>
        </div>

        <div className="sd-code-modal__actions">
          {textFragmentUrl && (
            <a
              href={textFragmentUrl}
              target="_blank"
              rel="noreferrer"
              className="sd-code-action-link sd-code-action-link--primary"
            >
              <ExternalLink size={14} aria-hidden="true" />
              Buka Web &amp; Sorot Teks Langsung
            </a>
          )}
          {viewSourceUrl && (
            <Button
              variant="secondary"
              size="sm"
              icon={copiedKey === "vs" ? Check : Copy}
              onClick={() => copyText(viewSourceUrl, "vs")}
            >
              {copiedKey === "vs" ? "Tersalin (paste di tab baru)" : "Salin Link view-source:"}
            </Button>
          )}
          {keyword && (
            <Button
              variant="secondary"
              size="sm"
              icon={copiedKey === "kw" ? Check : Search}
              onClick={() => copyText(keyword, "kw")}
            >
              {copiedKey === "kw" ? "Kata kunci tersalin" : "Salin Kata Kunci (Ctrl+F)"}
            </Button>
          )}
        </div>

        <div className="sd-code-modal__tabs">
          <button
            type="button"
            className={`sd-code-tab ${viewMode === "snippet" ? "is-active" : ""}`}
            onClick={() => setViewMode("snippet")}
            disabled={!codeBlock}
          >
            <Code2 size={14} aria-hidden="true" />
            Blok Kode Sekitar Baris {targetLine || "-"}
          </button>
          <button
            type="button"
            className={`sd-code-tab ${viewMode === "full" ? "is-active" : ""}`}
            onClick={() => setViewMode("full")}
            disabled={!scanId}
          >
            <FileCode2 size={14} aria-hidden="true" />
            Sumber HTML Lengkap
          </button>
          {viewMode === "full" && fullLines.length > 0 && (
            <input
              type="search"
              className="sd-code-search"
              placeholder="Filter baris / kata kunci..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          )}
        </div>

        <div className="sd-code-viewer" role="region" aria-label="Tampilan kode sumber HTML">
          {viewMode === "full" && loadingFull ? (
            <div className="sd-code-empty">
              <LoaderCircle className="spin" size={18} />
              Memuat kode sumber HTML lengkap...
            </div>
          ) : viewMode === "full" && loadError ? (
            <div className="sd-code-empty">{loadError}</div>
          ) : displayLines.length === 0 ? (
            <div className="sd-code-empty">
              Cuplikan baris kode tidak tersedia untuk temuan ini. Silakan klik &quot;Buka Web &amp; Sorot Teks Langsung&quot; atau salin link <code>view-source:</code> dan tekan Ctrl+F lalu tempel kata kunci indikator.
            </div>
          ) : (
            <div className="sd-code-table-wrap">
              <table className="sd-code-table">
                <tbody>
                  {displayLines.map((lineObj) => {
                    const isHit =
                      lineObj.isHighlight || (targetLine !== null && lineObj.number === targetLine);
                    return (
                      <tr
                        key={`ln-${lineObj.number}`}
                        id={`code-line-${lineObj.number}`}
                        ref={isHit ? highlightedRowRef : null}
                        className={`sd-code-row ${isHit ? "is-highlighted" : ""}`}
                      >
                        <td className="sd-code-ln" aria-label={`Baris ${lineObj.number}`}>
                          {lineObj.number}
                        </td>
                        <td className="sd-code-text">
                          {isHit && (
                            <span className="sd-code-hit-badge" title="Baris terindikasi">
                              TEMUAN
                            </span>
                          )}
                          <span>{lineObj.text || " "}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="sd-code-modal__hint">
          Tips: Browser memblokir klik langsung ke skema <code>view-source:</code> demi keamanan. Klik <strong>Buka Web &amp; Sorot Teks Langsung</strong> untuk langsung diarahkan &amp; menyorot bagian teks pada website, atau klik <strong>Salin Link view-source:</strong> lalu tempel di address bar tab baru browser.
        </p>
      </div>
    </Modal>
  );
}

export default CodeLineViewerModal;

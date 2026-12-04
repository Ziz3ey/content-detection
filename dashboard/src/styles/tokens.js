/**
 * Sistem Pemantauan Web - Design Tokens JavaScript
 *
 * Nilai token JavaScript untuk digunakan pada:
 * - Komponen SVG Chart (Visualizations.jsx)
 * - Generator Laporan Dokumen PDF (reportExporter.js)
 * - Komponen Dialog/Modal (Modal.jsx)
 *
 * PENTING: Nilai warna dalam file ini harus selalu sinkron dengan
 * deklarasi CSS di `dashboard/src/styles/tokens.css`.
 */

export const tokens = {
  // Warna Netral (Modern Slate)
  bg: "#F8FAFC",
  surface: "#FFFFFF",
  surfaceMuted: "#F1F5F9",
  border: "#E2E8F0",
  borderSubtle: "#F1F5F9",
  text: "#0F172A",
  textSecondary: "#334155",
  textTertiary: "#64748B",
  textDisabled: "#94A3B8",

  // Warna Merek
  primary: "#047857",
  primaryHover: "#065F46",
  primaryActive: "#064E3B",
  primarySoft: "#ECFDF5",
  primaryBorder: "#A7F3D0",
  onPrimary: "#FFFFFF",
  sidebar: "#0B1320",
  sidebarHover: "#152238",
  sidebarActive: "#10B981",
  sidebarText: "#94A3B8",
  focusRing: "#10B981",
  overlay: "rgba(11, 19, 32, 0.70)",

  // Aksen Daerah (Penanda Khas Instansi)
  accent: "#B45309",
  accentOnDark: "#F59E0B",
  accentSoft: "#FFFBEB",

  // Status Fungsional
  danger: "#DC2626",
  dangerHover: "#B91C1C",
  dangerActive: "#991B1B",
  dangerSoft: "#FEF2F2",
  dangerBorder: "#FECACA",

  warning: "#B45309",
  warningSoft: "#FFFBEB",
  warningBorder: "#FDE68A",

  success: "#059669",
  successSoft: "#ECFDF5",
  successBorder: "#A7F3D0",

  info: "#0284C7",
  infoSoft: "#F0F9FF",
  infoBorder: "#BAE6FD",

  // Kategori Deteksi Insiden
  categories: {
    gambling: "#BE185D",
    gamblingSoft: "#FDF2F8",
    gamblingBorder: "#FBCFE8",
    fraud: "#B45309",
    pornography: "#7C3AED",
    pornographySoft: "#F5F3FF",
    pornographyBorder: "#DDD6FE",
    link: "#0D9488",
    linkSoft: "#F0FDFA",
    linkBorder: "#99F6E4",
    defacement: "#475569",
    defacementSoft: "#F8FAFC",
    defacementBorder: "#CBD5E1",
  },

  // Tipografi
  typography: {
    xs: "12px",
    sm: "13px",
    base: "14px",
    text15: "15px",
    md: "16px",
    lg: "18px",
    xl: "20px",
    text2xl: "24px",
    text28: "28px",
    text3xl: "30px",
    text4xl: "40px",
  },
};

/**
 * Konversi nilai string HEX (#RRGGBB) ke array [r, g, b] untuk pustaka jsPDF.
 */
export function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.substring(0, 2), 16),
    parseInt(clean.substring(2, 4), 16),
    parseInt(clean.substring(4, 6), 16),
  ];
}

/**
 * Nilai RGB siap pakai untuk dokumen jsPDF (reportExporter.js)
 */
export const pdfColors = {
  headerBg: hexToRgb(tokens.sidebar),             // [11, 31, 58]
  headerSubtext: hexToRgb(tokens.sidebarText),    // [201, 211, 227]
  accentLine: hexToRgb(tokens.primary),           // [15, 61, 122]
  textMain: hexToRgb(tokens.text),                // [17, 28, 46]
  textSecondary: hexToRgb(tokens.textSecondary),  // [63, 75, 94]
  textMuted: hexToRgb(tokens.textTertiary),       // [91, 102, 119]
  border: hexToRgb(tokens.border),                // [213, 218, 225]
  borderSubtle: hexToRgb(tokens.borderSubtle),    // [230, 233, 238]
  cardBg: hexToRgb(tokens.surfaceMuted),          // [247, 248, 250]
  danger: hexToRgb(tokens.danger),                // [179, 38, 30]
  dangerSoft: hexToRgb(tokens.dangerSoft),        // [252, 235, 234]
  dangerBorder: hexToRgb(tokens.dangerBorder),    // [240, 184, 180]
  warning: hexToRgb(tokens.warning),              // [138, 90, 0]
  warningSoft: hexToRgb(tokens.warningSoft),      // [255, 244, 214]
  warningBorder: hexToRgb(tokens.warningBorder),  // [235, 208, 138]
  success: hexToRgb(tokens.success),              // [30, 107, 58]
  successSoft: hexToRgb(tokens.successSoft),      // [230, 243, 234]
  primary: hexToRgb(tokens.primary),              // [15, 61, 122]
};

export default tokens;

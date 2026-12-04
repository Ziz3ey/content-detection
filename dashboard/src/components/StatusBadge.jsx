import React from "react";
import {
  ShieldCheck,
  AlertTriangle,
  XCircle,
  Loader2,
  Clock,
  CheckCircle2,
  MinusCircle,
} from "lucide-react";
import { Badge } from "./Badge.jsx";

/**
 * STATUS_BADGE COMPONENT
 *
 * Mengkodekan status domain dengan teks label dan ikon wajib:
 * - status: "clean" | "indicated" | "failed" | "running" | "pending" | "active" | "inactive"
 * - children: ReactNode (opsional, menimpa teks default)
 * - className: string
 */

const STATUS_CONFIG = {
  clean: {
    label: "Bebas indikasi",
    tone: "success",
    Icon: ShieldCheck,
  },
  indicated: {
    label: "Terindikasi",
    tone: "danger",
    Icon: AlertTriangle,
  },
  failed: {
    label: "Gagal",
    tone: "warning",
    Icon: XCircle,
  },
  running: {
    label: "Berjalan",
    tone: "info",
    Icon: Loader2,
    spin: true,
  },
  pending: {
    label: "Menunggu",
    tone: "neutral",
    Icon: Clock,
  },
  active: {
    label: "Aktif",
    tone: "success",
    Icon: CheckCircle2,
  },
  inactive: {
    label: "Nonaktif",
    tone: "neutral",
    Icon: MinusCircle,
  },
};

const UNKNOWN_STATUS_CONFIG = {
  label: "Tidak diketahui",
  tone: "neutral",
  Icon: MinusCircle,
};

export function StatusBadge({ status = "clean", children, className = "", ...rest }) {
  const config = STATUS_CONFIG[status] || UNKNOWN_STATUS_CONFIG;
  if (!STATUS_CONFIG[status] && typeof import.meta !== "undefined" && import.meta.env?.DEV) {
    console.warn(`[StatusBadge] Status tidak dikenal "${status}", beralih ke fallback netral.`);
  }
  const displayText = children !== undefined ? children : config.label;
  const IconComponent = config.Icon;

  return (
    <Badge
      tone={config.tone}
      className={`ui-status-badge ui-status-badge--${status} ui-status-badge--tone-${config.tone} ${className}`}
      {...rest}
    >
      <span className={`ui-status-badge__icon ${config.spin ? "is-spinning" : ""}`} aria-hidden="true">
        <IconComponent size={12} />
      </span>
      <span className="ui-status-badge__label">{displayText}</span>
    </Badge>
  );
}

export default StatusBadge;

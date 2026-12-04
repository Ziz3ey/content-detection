import React, {
  useState,
  useRef,
  useEffect,
  useId,
  forwardRef,
  isValidElement,
  cloneElement,
} from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import { IconButton } from "./Button.jsx";

/**
 * MENU & MENU_ITEM COMPONENTS
 *
 * Menu aksi kontekstual yang dapat diakses penuh melalui keyboard (WAI-ARIA Menu pattern).
 *
 * Props Menu:
 * - trigger: ReactNode (opsional, default: IconButton dengan icon MoreHorizontal)
 * - label: string (wajib jika menggunakan default trigger, untuk aria-label & title)
 * - align: "end" | "start" (default: "end", meratakan ke kanan trigger)
 * - size: "sm" | "md" (default: "sm")
 * - children: ReactNode (kumpulan MenuItem atau MenuDivider)
 * - className: string
 * - onOpenChange: function(isOpen)
 *
 * Props MenuItem:
 * - icon: LucideIcon component (opsional)
 * - label: string (atau gunakan children)
 * - children: ReactNode
 * - onSelect: function
 * - danger: boolean (default: false)
 * - disabled: boolean (default: false)
 * - className: string
 */

export function Menu({
  trigger,
  label = "Tindakan lain",
  align = "end",
  size = "sm",
  children,
  className = "",
  onOpenChange,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const menuId = useId();
  const triggerId = useId();
  const [coords, setCoords] = useState({ top: 0, left: 0, right: 0, openUp: false });

  // Update posisi saat dibuka atau saat window resize/scroll
  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const panelHeight = 220; // Estimasi ketinggian panel untuk deteksi flip
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < panelHeight && rect.top > panelHeight;

    setCoords({
      top: openUp ? rect.top - 4 : rect.bottom + 4,
      left: rect.left,
      right: Math.max(8, window.innerWidth - rect.right),
      openUp,
    });
  };

  const setOpen = (open, focusIndex = 0) => {
    setIsOpen(open);
    if (onOpenChange) onOpenChange(open);

    if (open) {
      updatePosition();
      // Fokus ke item setelah portal dirender
      setTimeout(() => {
        if (!panelRef.current) return;
        const items = Array.from(
          panelRef.current.querySelectorAll(
            '[role="menuitem"]:not([aria-disabled="true"])'
          )
        );
        if (items.length > 0) {
          const targetIndex =
            focusIndex === -1 ? items.length - 1 : Math.min(focusIndex, items.length - 1);
          items[targetIndex]?.focus();
        }
      }, 30);
    } else {
      triggerRef.current?.focus();
    }
  };

  // Tutup bila klik di luar atau tekan Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target) &&
        triggerRef.current &&
        !triggerRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };

    const handleDocumentKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };

    const handleScrollOrResize = () => {
      updatePosition();
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleDocumentKeyDown);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleDocumentKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [isOpen]);

  // Handler keyboard pada trigger button
  const handleTriggerKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(true, 0);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(true, -1);
    }
  };

  // Handler keyboard di dalam panel menu
  const handlePanelKeyDown = (e) => {
    if (!panelRef.current) return;

    const items = Array.from(
      panelRef.current.querySelectorAll(
        '[role="menuitem"]:not([aria-disabled="true"])'
      )
    );
    if (items.length === 0) return;

    const currentIndex = items.indexOf(document.activeElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      const nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
      items[nextIndex]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      const prevIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
      items[prevIndex]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      e.stopPropagation();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      e.stopPropagation();
      items[items.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  // Trigger default atau custom
  const renderTrigger = () => {
    const triggerProps = {
      ref: triggerRef,
      id: triggerId,
      "aria-haspopup": "menu",
      "aria-expanded": isOpen,
      "aria-controls": isOpen ? menuId : undefined,
      onClick: (e) => {
        e.preventDefault();
        e.stopPropagation();
        setOpen(!isOpen, 0);
      },
      onKeyDown: handleTriggerKeyDown,
    };

    if (trigger && isValidElement(trigger)) {
      return cloneElement(trigger, triggerProps);
    }

    return (
      <IconButton
        {...triggerProps}
        variant="ghost"
        size={size}
        icon={MoreHorizontal}
        label={label}
        className={`ui-menu__trigger ${className}`}
      />
    );
  };

  // Posisi fixed style
  const panelStyle = {
    position: "fixed",
    zIndex: 9999,
    ...(coords.openUp
      ? { bottom: `${window.innerHeight - coords.top}px` }
      : { top: `${coords.top}px` }),
    ...(align === "end" ? { right: `${coords.right}px` } : { left: `${coords.left}px` }),
  };

  return (
    <>
      {renderTrigger()}
      {isOpen &&
        createPortal(
          <div
            ref={panelRef}
            id={menuId}
            role="menu"
            aria-labelledby={triggerId}
            className={`ui-menu__panel ${coords.openUp ? "ui-menu__panel--up" : ""} ${className}`}
            style={panelStyle}
            onKeyDown={handlePanelKeyDown}
          >
            {React.Children.map(children, (child) => {
              if (!isValidElement(child)) return child;
              // Lewatkan fungsi closeMenu ke item agar otomatis menutup saat dipilih
              return cloneElement(child, {
                _closeMenu: () => setOpen(false),
              });
            })}
          </div>,
          document.body
        )}
    </>
  );
}

export const MenuItem = forwardRef(function MenuItem(
  {
    icon: Icon,
    label,
    children,
    onSelect,
    danger = false,
    disabled = false,
    className = "",
    _closeMenu,
    ...rest
  },
  ref
) {
  const handleClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    if (_closeMenu) _closeMenu();
    if (onSelect) onSelect(e);
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      if (disabled) return;
      if (_closeMenu) _closeMenu();
      if (onSelect) onSelect(e);
    }
  };

  const content = label || children;

  return (
    <button
      {...rest}
      ref={ref}
      type="button"
      role="menuitem"
      tabIndex={-1}
      aria-disabled={disabled ? "true" : undefined}
      disabled={disabled}
      className={`ui-menu__item ${danger ? "ui-menu__item--danger" : ""} ${
        disabled ? "ui-menu__item--disabled" : ""
      } ${className}`}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      {Icon && <Icon size={15} className="ui-menu__item-icon" aria-hidden="true" />}
      <span className="ui-menu__item-label">{content}</span>
    </button>
  );
});

export function MenuDivider({ className = "" }) {
  return <div role="separator" className={`ui-menu__divider ${className}`} />;
}

export default Menu;

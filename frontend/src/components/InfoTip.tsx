import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

/**
 * Crisp inline info icon with a portal-rendered plain-language tooltip/popover.
 * Never clipped by overflow-x-auto tables or rounded cards; works on hover and tap.
 */
export function InfoTip({
  label,
  text,
  align = "center",
}: {
  label?: string;
  text: string;
  align?: "left" | "center" | "right";
}) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; placement: "top" | "bottom" } | null>(null);

  const updatePos = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(260, window.innerWidth - 24);
    const estHeight = 110;
    const margin = 8;

    let left =
      align === "left"
        ? rect.left
        : align === "right"
          ? rect.right - width
          : rect.left + rect.width / 2 - width / 2;
    left = Math.max(12, Math.min(left, window.innerWidth - width - 12));

    const placeTop = rect.top > estHeight + margin;
    const top = placeTop ? rect.top - margin : rect.bottom + margin;
    setPos({ top, left, placement: placeTop ? "top" : "bottom" });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePos();
    const onScrollOrResize = () => updatePos();
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || tipRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span
      className="relative inline-flex items-center align-middle"
      onClick={(e) => e.stopPropagation()}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={label ? `Info: ${label}` : "More information"}
        aria-expanded={open}
        className="ml-1 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-ink-muted transition hover:bg-accent-soft hover:text-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={tipRef}
            role="tooltip"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => setOpen(false)}
            style={{
              position: "fixed",
              left: pos.left,
              top: pos.top,
              width: Math.min(260, window.innerWidth - 24),
              transform: pos.placement === "top" ? "translateY(-100%)" : "translateY(0)",
              zIndex: 9999,
            }}
            className="card-pop p-3 text-left text-[11px] font-normal leading-relaxed normal-case tracking-normal text-ink-secondary"
          >
            {label && <div className="mb-1 font-semibold text-ink">{label}</div>}
            {text}
          </div>,
          document.body
        )}
    </span>
  );
}

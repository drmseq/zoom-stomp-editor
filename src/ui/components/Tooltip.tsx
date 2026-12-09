import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

/** Hides the open tooltip, so only one is ever visible. */
let hideOpen: (() => void) | null = null;

interface TooltipProps {
  content: ReactNode;
  children: ReactElement<Record<string, unknown>>;
  /** Delay before showing on hover (focus shows immediately). */
  delay?: number;
  disabled?: boolean;
  width?: number;
  /** Preferred side; the tooltip is always kept inside the viewport. */
  placement?: 'bottom' | 'left';
}

/**
 * Hover / focus tooltip rendered in a portal (so scroll containers never clip it).
 * Escape closes it. The trigger gets aria-describedby pointing at the tooltip.
 */
export function Tooltip({
  content,
  children,
  delay = 350,
  disabled = false,
  width = 320,
  placement = 'bottom',
}: TooltipProps) {
  const id = useId();
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLDivElement | null>(null);

  const place = () => {
    const el = anchor.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (placement === 'left') setPos({ x: Math.max(8, r.left - width - 12), y: r.top });
    else
      setPos({
        x: Math.max(8, Math.min(window.innerWidth - width - 8, r.left + r.width / 2 - width / 2)),
        y: r.bottom + 8,
      });
  };

  // Once rendered, flip above / clamp so the whole tooltip stays on screen.
  useLayoutEffect(() => {
    if (!pos || !tip.current || !anchor.current) return;
    const h = tip.current.offsetHeight;
    const r = anchor.current.getBoundingClientRect();
    let y = pos.y;
    if (y + h > window.innerHeight - 8)
      y = placement === 'bottom' && r.top - h - 8 > 8 ? r.top - h - 8 : window.innerHeight - h - 8;
    y = Math.max(8, y);
    if (y !== pos.y) setPos({ ...pos, y });
  }, [pos, placement]);
  const show = (immediate = false) => {
    if (disabled) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(
      () => {
        if (hideOpen !== hide) hideOpen?.();
        hideOpen = hide;
        place();
      },
      immediate ? 0 : delay,
    );
  };
  // Stable identity: it is the global hideOpen handle and a window listener.
  const hide = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if (hideOpen === hide) hideOpen = null;
    setPos(null);
  }, []);

  const visible = pos !== null;
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    // Follow the anchor when keyboard focus scrolls it into view. A wheel scroll moves the
    // list under a still mouse, and browsers often skip mouseleave then, so close instead.
    const onScroll = () => {
      const el = anchor.current;
      const r = el?.getBoundingClientRect();
      const focused = el?.contains(document.activeElement) ?? false;
      if (!r || !focused || r.bottom < 0 || r.top > window.innerHeight) hide();
      else place();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('wheel', hide, { capture: true, passive: true });
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('wheel', hide, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (hideOpen === hide) hideOpen = null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => {
    if (disabled) hide();
  }, [disabled, hide]);

  const child = cloneElement(children, {
    ref: (el: HTMLElement | null) => {
      anchor.current = el;
      const r = (children.props as { ref?: unknown }).ref;
      if (typeof r === 'function') r(el);
      else if (r && typeof r === 'object') (r as { current: unknown }).current = el;
    },
    'aria-describedby': pos ? id : undefined,
    onMouseEnter: (e: unknown) => {
      show();
      (children.props.onMouseEnter as ((e: unknown) => void) | undefined)?.(e);
    },
    onMouseLeave: (e: unknown) => {
      hide();
      (children.props.onMouseLeave as ((e: unknown) => void) | undefined)?.(e);
    },
    onFocus: (e: unknown) => {
      show(true);
      (children.props.onFocus as ((e: unknown) => void) | undefined)?.(e);
    },
    onBlur: (e: unknown) => {
      hide();
      (children.props.onBlur as ((e: unknown) => void) | undefined)?.(e);
    },
  });

  return (
    <>
      {child}
      {pos &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            className="pointer-events-none fixed z-50 rounded-lg border border-line-strong bg-surface-2/95 p-4 shadow-2xl shadow-black/50 backdrop-blur"
            style={{ left: pos.x, top: pos.y, width }}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}

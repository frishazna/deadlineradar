import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalScrollStripProps {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  ariaLabel?: string;
}

/**
 * Kontainer scroll horizontal yang mendukung:
 * - Touchpad swipe (deltaX) dan layar sentuh (native)
 * - Scroll wheel mouse vertikal -> konversi otomatis ke geser horizontal (deltaY)
 * - Drag mouse klik-tahan
 * - Tombol panah kiri/kanan saat konten melampaui lebar kontainer
 */
export const HorizontalScrollStrip: React.FC<HorizontalScrollStripProps> = ({
  children,
  className = '',
  contentClassName = 'flex items-center gap-1.5',
  ariaLabel,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startScrollLeft: number;
    moved: boolean;
  }>({ active: false, startX: 0, startScrollLeft: 0, moved: false });
  const suppressNextClickRef = useRef(false);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScroll > 2 && el.scrollLeft < maxScroll - 2);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    updateScrollState();

    const handleWheel = (e: WheelEvent) => {
      // Touchpad swipe horizontal (deltaX dominan): biarkan native browser menangani
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (e.deltaY === 0) return;

      const maxScroll = el.scrollWidth - el.clientWidth;
      if (maxScroll <= 2) return;

      const rawDelta =
        e.deltaMode === 1
          ? e.deltaY * 32
          : e.deltaMode === 2
            ? e.deltaY * el.clientWidth
            : e.deltaY;

      const scrollingRight = rawDelta > 0;
      const canMove = scrollingRight
        ? el.scrollLeft < maxScroll - 1
        : el.scrollLeft > 1;

      if (!canMove) return;

      e.preventDefault();
      el.scrollLeft += rawDelta;
      updateScrollState();
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    el.addEventListener('scroll', updateScrollState, { passive: true });

    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(el);
    if (el.firstElementChild) {
      resizeObserver.observe(el.firstElementChild);
    }

    const mutationObserver = new MutationObserver(updateScrollState);
    mutationObserver.observe(el, { childList: true, subtree: true });

    window.addEventListener('resize', updateScrollState);

    return () => {
      el.removeEventListener('wheel', handleWheel);
      el.removeEventListener('scroll', updateScrollState);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [updateScrollState]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Drag mouse saja; sentuhan/pen tetap pakai scroll sentuh alami
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const el = scrollRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state.active) return;
      const el = scrollRef.current;
      if (!el) return;

      const dx = e.clientX - state.startX;
      if (Math.abs(dx) > 5) {
        state.moved = true;
        setIsDragging(true);
        el.scrollLeft = state.startScrollLeft - dx;
      }
    };

    const handlePointerUp = () => {
      const state = dragStateRef.current;
      if (!state.active) return;
      if (state.moved) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 50);
      }
      state.active = false;
      state.moved = false;
      setIsDragging(false);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = false;
    }
  };

  const scrollByStep = (direction: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    const step = Math.max(160, Math.round(el.clientWidth * 0.65));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const hasOverflow = canScrollLeft || canScrollRight;

  return (
    <div className={`relative group min-w-0 ${className}`}>
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByStep(-1)}
          aria-label="Geser ke kiri"
          className="absolute left-0 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white/95 border border-slate-200 shadow-sm text-slate-600 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-opacity cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      )}

      <div
        ref={scrollRef}
        role={ariaLabel ? 'region' : undefined}
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        className={`overflow-x-auto thin-scrollbar ${
          hasOverflow ? 'pb-1.5' : ''
        } ${canScrollLeft ? 'pl-7' : ''} ${canScrollRight ? 'pr-7' : ''} ${
          isDragging ? 'cursor-grabbing select-none' : ''
        }`}
      >
        <div className={contentClassName}>{children}</div>
      </div>

      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByStep(1)}
          aria-label="Geser ke kanan"
          className="absolute right-0 top-1/2 -translate-y-1/2 z-10 w-6 h-6 rounded-full bg-white/95 border border-slate-200 shadow-sm text-slate-600 hover:text-slate-900 hover:bg-slate-50 flex items-center justify-center transition-opacity cursor-pointer"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

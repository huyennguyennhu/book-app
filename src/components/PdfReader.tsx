"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bookmark as BookmarkIcon,
  ChevronLeft,
  ChevronRight,
  Download,
  Highlighter,
  Loader2,
  MapPin,
  Maximize2,
  Minimize2,
  NotebookPen,
  PanelRightClose,
  PanelRightOpen,
  PictureInPicture2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Trophy,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import type {
  Book,
  BookAnnotationsExport,
  Bookmark,
  Highlight,
  HighlightColor,
  NormalizedRect,
  NoteColor,
  PageNote,
} from "@/types/book";
import {
  deleteBookmark,
  deleteHighlight,
  deletePageNote,
  generateId,
  getBook,
  getBookFileData,
  listBookmarks,
  listHighlights,
  listPageNotes,
  updateBookNotebook,
  updateBookProgress,
  upsertBookmark,
  upsertHighlight,
  upsertPageNote,
} from "@/lib/storage";
import AnnotationSidebar, { type SidebarTab } from "./AnnotationSidebar";

type ToolMode = "select" | "pin";

const HIGHLIGHT_BG_CLASSES: Record<HighlightColor, string> = {
  yellow: "bg-yellow-300/55 hover:bg-yellow-300/75",
  green: "bg-emerald-300/55 hover:bg-emerald-300/75",
  blue: "bg-sky-300/55 hover:bg-sky-300/75",
  pink: "bg-pink-300/55 hover:bg-pink-300/75",
  purple: "bg-purple-300/55 hover:bg-purple-300/75",
};

const HIGHLIGHT_ACTIVE_BG_CLASSES: Record<HighlightColor, string> = {
  yellow:
    "bg-yellow-300/95 ring-2 ring-amber-500 shadow-[0_0_14px_rgba(250,204,21,0.9)] brightness-110",
  green:
    "bg-emerald-300/95 ring-2 ring-emerald-500 shadow-[0_0_14px_rgba(52,211,153,0.9)] brightness-110",
  blue: "bg-sky-300/95 ring-2 ring-sky-500 shadow-[0_0_14px_rgba(56,189,248,0.9)] brightness-110",
  pink: "bg-pink-300/95 ring-2 ring-pink-500 shadow-[0_0_14px_rgba(244,114,182,0.9)] brightness-110",
  purple:
    "bg-purple-300/95 ring-2 ring-purple-500 shadow-[0_0_14px_rgba(192,132,252,0.9)] brightness-110",
};

const PIN_COLOR_CLASSES: Record<NoteColor, string> = {
  amber: "bg-amber-500 border-amber-700 text-white",
  sky: "bg-sky-500 border-sky-700 text-white",
  emerald: "bg-emerald-500 border-emerald-700 text-white",
  rose: "bg-rose-500 border-rose-700 text-white",
};

interface PendingSelection {
  text: string;
  rects: NormalizedRect[];
  anchorX: number; // %
  anchorY: number; // %
}

export default function PdfReader({ bookId }: { bookId: string }) {
  const [book, setBook] = useState<Book | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [totalPages, setTotalPages] = useState(0);
  const [scale, setScale] = useState(1.25);
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bookmarks, setBookmarks] = useState<Bookmark[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [pageNotes, setPageNotes] = useState<PageNote[]>([]);
  const [notebook, setNotebook] = useState("");

  const [toolMode, setToolMode] = useState<ToolMode>("select");
  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [activeTab, setActiveTab] = useState<SidebarTab>("bookmarks");

  // Pending selection for new highlight
  const [pendingSelection, setPendingSelection] =
    useState<PendingSelection | null>(null);
  const [hlColor, setHlColor] = useState<HighlightColor>("yellow");
  const [hlNote, setHlNote] = useState("");

  // Active highlight popover
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(
    null
  );

  // Active pin popover (existing or newly placed)
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [pinDraftTitle, setPinDraftTitle] = useState("");
  const [pinDraftContent, setPinDraftContent] = useState("");
  const [pinDraftColor, setPinDraftColor] = useState<NoteColor>("amber");

  // Bookmark quick modal
  const [bookmarkModalOpen, setBookmarkModalOpen] = useState(false);
  const [bmTitle, setBmTitle] = useState("");
  const [bmNote, setBmNote] = useState("");
  const [bmColor, setBmColor] = useState<NoteColor>("amber");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenMenuOpen, setFullscreenMenuOpen] = useState(false);
  const [isPipOpen, setIsPipOpen] = useState(false);
  const [pipScale, setPipScale] = useState(0.85);
  const [showCompletionModal, setShowCompletionModal] = useState(false);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const pdfViewportRef = useRef<HTMLDivElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const scrollAnimRef = useRef<number | null>(null);
  const celebratedRef = useRef(false);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const smoothScrollToTop = useCallback((el: HTMLElement | null) => {
    if (!el || el.scrollTop <= 0) return;
    if (scrollAnimRef.current !== null) {
      cancelAnimationFrame(scrollAnimRef.current);
      scrollAnimRef.current = null;
    }
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      el.scrollTop = 0;
      return;
    }

    // Clamp start distance so even deeply scrolled pages glide gently without eye strain
    const startTop = Math.min(el.scrollTop, 260);
    el.scrollTop = startTop;
    const duration = 200;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - t, 3);
      el.scrollTop = startTop * (1 - eased);
      if (t < 1) {
        scrollAnimRef.current = requestAnimationFrame(step);
      } else {
        el.scrollTop = 0;
        scrollAnimRef.current = null;
      }
    };

    scrollAnimRef.current = requestAnimationFrame(step);
  }, []);
  const pageContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  // Load book + PDF + annotations
  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof import("pdfjs-dist")["getDocument"]> | null = null;

    async function init() {
      try {
        setLoading(true);
        setError(null);

        const found = await getBook(bookId);
        if (!found) {
          setError("Không tìm thấy cuốn sách này.");
          setLoading(false);
          return;
        }
        if (cancelled) return;
        setBook(found);
        setNotebook(found.notebook ?? "");

        const [fileBytes, bmList, hlList, pnList] = await Promise.all([
          getBookFileData(found),
          listBookmarks(bookId),
          listHighlights(bookId),
          listPageNotes(bookId),
        ]);
        if (cancelled) return;

        setBookmarks(bmList);
        setHighlights(hlList);
        setPageNotes(pnList);

        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const task = pdfjs.getDocument({ data: fileBytes });
        loadingTask = task;
        const doc = await task.promise;
        if (cancelled) {
          await task.destroy();
          return;
        }

        const initialPage = Math.min(
          Math.max(1, found.currentPage || 1),
          doc.numPages
        );

        // Auto-fit PDF width on mobile screens (e.g., Samsung Galaxy A25 360-412px)
        if (typeof window !== "undefined" && window.innerWidth < 768) {
          const firstPage = await doc.getPage(initialPage);
          const baseViewport = firstPage.getViewport({ scale: 1 });
          if (baseViewport.width > 0) {
            const fitScale = (window.innerWidth - 24) / baseViewport.width;
            setScale(Math.max(0.4, Math.min(1.25, +fitScale.toFixed(2))));
          }
        }

        setPdfDoc(doc);
        setTotalPages(doc.numPages);
        setCurrentPage(initialPage);
        setPageInput(String(initialPage));

        if (found.totalPages !== doc.numPages) {
          void updateBookProgress(bookId, initialPage, doc.numPages);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể mở file PDF. Vui lòng thử lại."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void init();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [bookId]);

  // Render current PDF page + TextLayer
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;

    async function renderPage() {
      if (!pdfDoc || !canvasRef.current || !textLayerRef.current) return;
      try {
        setRendering(true);
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const page = await pdfDoc.getPage(currentPage);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const dpr = window.devicePixelRatio || 1;
        const canvas = canvasRef.current;
        const context = canvas.getContext("2d");
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;

        if (pageContainerRef.current) {
          pageContainerRef.current.style.width = `${viewport.width}px`;
          pageContainerRef.current.style.height = `${viewport.height}px`;
        }

        const renderContext = {
          canvasContext: context,
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        };

        const task = page.render(renderContext);
        renderTaskRef.current = task;
        await task.promise;
        if (cancelled) return;

        // Render text layer
        const textContainer = textLayerRef.current;
        textContainer.innerHTML = "";
        textContainer.style.setProperty("--scale-factor", String(scale));
        textContainer.style.setProperty("--total-scale-factor", String(scale));
        textContainer.style.width = `${viewport.width}px`;
        textContainer.style.height = `${viewport.height}px`;

        const pdfjs = await import("pdfjs-dist");
        const textContent = await page.getTextContent();
        if (cancelled) return;

        const textLayer = new pdfjs.TextLayer({
          textContentSource: textContent,
          container: textContainer,
          viewport,
        });
        await textLayer.render();
      } catch (err) {
        if (
          err &&
          typeof err === "object" &&
          "name" in err &&
          err.name === "RenderingCancelledException"
        ) {
          return;
        }
        console.error("Render page error:", err);
      } finally {
        if (!cancelled) {
          setRendering(false);
        }
      }
    }

    void renderPage();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }
    };
  }, [pdfDoc, currentPage, scale]);

  const goToPage = useCallback(
    (target: number) => {
      if (totalPages <= 0) return;
      const clamped = Math.min(Math.max(1, target), totalPages);
      const reachedEnd =
        totalPages > 1 &&
        clamped === totalPages &&
        currentPage < totalPages &&
        !celebratedRef.current;

      setCurrentPage(clamped);
      setPageInput(String(clamped));
      setPendingSelection(null);
      setActiveHighlightId(null);
      setActivePinId(null);
      smoothScrollToTop(pdfViewportRef.current);
      void updateBookProgress(bookId, clamped, totalPages);

      if (reachedEnd) {
        celebratedRef.current = true;
        setShowCompletionModal(true);
      }
    },
    [bookId, totalPages, currentPage, smoothScrollToTop]
  );

  // Confetti particle burst when finishing a book
  useEffect(() => {
    if (!showCompletionModal) return;
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const colors = ["#f59e0b", "#10b981", "#fbbf24", "#38bdf8", "#f43f5e"];
    const particles = Array.from({ length: 90 }, () => ({
      x: canvas.width * (0.25 + Math.random() * 0.5),
      y: canvas.height * 0.38,
      vx: (Math.random() - 0.5) * 12,
      vy: -(4 + Math.random() * 10),
      size: 5 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.25,
      alpha: 1,
    }));

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28; // gentle gravity
        p.rot += p.vRot;
        if (elapsed > 1600) {
          p.alpha = Math.max(0, 1 - (elapsed - 1600) / 900);
        }
        ctx.save();
        ctx.globalAlpha = p.alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
      if (elapsed < 2600) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [showCompletionModal]);

  // Keyboard navigation (ArrowLeft / ArrowRight)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowRight") {
        goToPage(currentPage + 1);
      } else if (e.key === "ArrowLeft") {
        goToPage(currentPage - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentPage, goToPage]);

  // Sync native Fullscreen API state + Escape key fallback
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen && !document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    window.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreenChange);
      window.removeEventListener("keydown", onEsc);
    };
  }, [isFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      setFullscreenMenuOpen(false);
      setSidebarOpen(false);
      try {
        if (rootRef.current?.requestFullscreen) {
          await rootRef.current.requestFullscreen();
        }
      } catch {
        // Fallback: distraction-free CSS fullscreen even if browser blocks native API
      }
    } else {
      setIsFullscreen(false);
      setFullscreenMenuOpen(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  }, [isFullscreen]);

  // Keep refs fresh for Picture-in-Picture window callbacks
  const currentPageRef = useRef(currentPage);
  const goToPageRef = useRef(goToPage);
  useEffect(() => {
    currentPageRef.current = currentPage;
    goToPageRef.current = goToPage;
  }, [currentPage, goToPage]);

  // Render current PDF page inside Document Picture-in-Picture window
  useEffect(() => {
    const pipWin = pipWindowRef.current;
    if (!isPipOpen || !pipWin || pipWin.closed || !pdfDoc) return;
    let cancelled = false;

    async function renderPipPage() {
      if (!pipWin || pipWin.closed || !pdfDoc) return;
      const doc = pipWin.document;
      const label = doc.getElementById("pip-page-label");
      if (label) label.textContent = `${currentPage} / ${totalPages}`;
      const prevBtn = doc.getElementById("pip-prev") as HTMLButtonElement | null;
      const nextBtn = doc.getElementById("pip-next") as HTMLButtonElement | null;
      if (prevBtn) prevBtn.disabled = currentPage <= 1;
      if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

      const canvas = doc.getElementById("pip-canvas") as HTMLCanvasElement | null;
      if (!canvas) return;
      const page = await pdfDoc.getPage(currentPage);
      if (cancelled) return;

      const viewport = page.getViewport({ scale: pipScale });
      const dpr = pipWin.devicePixelRatio || 1;
      const pixelW = Math.floor(viewport.width * dpr);
      const pixelH = Math.floor(viewport.height * dpr);

      // Render on an offscreen canvas in the main document so PDF.js @font-face fonts resolve properly
      const offscreen = window.document.createElement("canvas");
      offscreen.width = pixelW;
      offscreen.height = pixelH;
      const offCtx = offscreen.getContext("2d");
      if (!offCtx) return;

      await page.render({
        canvasContext: offCtx,
        canvas: offscreen,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      }).promise;
      if (cancelled) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = pixelW;
      canvas.height = pixelH;
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      ctx.drawImage(offscreen, 0, 0);

      const scrollWrap = doc.getElementById("pip-scroll");
      if (scrollWrap) smoothScrollToTop(scrollWrap);
    }

    void renderPipPage();
    return () => {
      cancelled = true;
    };
  }, [isPipOpen, pdfDoc, currentPage, totalPages, pipScale, smoothScrollToTop]);

  const togglePictureInPicture = useCallback(async () => {
    if (isPipOpen) {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      pipWindowRef.current = null;
      if (document.pictureInPictureElement) {
        try {
          await document.exitPictureInPicture();
        } catch {
          // ignore
        }
      }
      setIsPipOpen(false);
      return;
    }

    // 1. Prefer Document Picture-in-Picture API (interactive always-on-top window)
    const docPip = (
      window as unknown as {
        documentPictureInPicture?: {
          requestWindow: (opts: {
            width: number;
            height: number;
          }) => Promise<Window>;
        };
      }
    ).documentPictureInPicture;

    if (docPip) {
      try {
        const pipWin = await docPip.requestWindow({
          width: 460,
          height: 660,
        });
        pipWindowRef.current = pipWin;
        const d = pipWin.document;
        d.title = book?.title ? `${book.title} — PiP` : "Đọc sách PiP";
        d.body.style.cssText =
          "margin:0;height:100vh;display:flex;flex-direction:column;background:#f5f5f4;font-family:system-ui,-apple-system,sans-serif;overflow:hidden;";

        const bar = d.createElement("div");
        bar.style.cssText =
          "height:44px;background:#fff;border-bottom:1px solid #e7e5e4;padding:0 10px;display:flex;align-items:center;justify-content:space-between;gap:6px;flex-shrink:0;";

        const navGroup = d.createElement("div");
        navGroup.style.cssText = "display:flex;align-items:center;gap:4px;";

        const btnCss =
          "border:1px solid #e7e5e4;background:#fff;border-radius:8px;padding:4px 9px;font-size:13px;cursor:pointer;color:#1c1917;";

        const prevBtn = d.createElement("button");
        prevBtn.id = "pip-prev";
        prevBtn.textContent = "‹";
        prevBtn.title = "Trang trước";
        prevBtn.style.cssText = btnCss;
        prevBtn.onclick = () =>
          goToPageRef.current(currentPageRef.current - 1);

        const label = d.createElement("span");
        label.id = "pip-page-label";
        label.textContent = `${currentPageRef.current} / ${totalPages}`;
        label.style.cssText =
          "font-size:12px;font-weight:600;color:#292524;padding:0 4px;";

        const nextBtn = d.createElement("button");
        nextBtn.id = "pip-next";
        nextBtn.textContent = "›";
        nextBtn.title = "Trang tiếp theo";
        nextBtn.style.cssText = btnCss;
        nextBtn.onclick = () =>
          goToPageRef.current(currentPageRef.current + 1);

        navGroup.append(prevBtn, label, nextBtn);

        const rightGroup = d.createElement("div");
        rightGroup.style.cssText = "display:flex;align-items:center;gap:4px;";

        const zoomOutBtn = d.createElement("button");
        zoomOutBtn.textContent = "−";
        zoomOutBtn.title = "Thu nhỏ";
        zoomOutBtn.style.cssText = btnCss;
        zoomOutBtn.onclick = () =>
          setPipScale((s) => Math.max(0.45, +(s - 0.15).toFixed(2)));

        const zoomInBtn = d.createElement("button");
        zoomInBtn.textContent = "+";
        zoomInBtn.title = "Phóng to";
        zoomInBtn.style.cssText = btnCss;
        zoomInBtn.onclick = () =>
          setPipScale((s) => Math.min(1.8, +(s + 0.15).toFixed(2)));

        const closeBtn = d.createElement("button");
        closeBtn.textContent = "✕";
        closeBtn.title = "Đóng cửa sổ nổi";
        closeBtn.style.cssText = btnCss;
        closeBtn.onclick = () => pipWin.close();

        rightGroup.append(zoomOutBtn, zoomInBtn, closeBtn);
        bar.append(navGroup, rightGroup);

        const scrollWrap = d.createElement("div");
        scrollWrap.id = "pip-scroll";
        scrollWrap.style.cssText =
          "flex:1;overflow:auto;padding:12px;display:flex;justify-content:center;align-items:flex-start;";

        const canvas = d.createElement("canvas");
        canvas.id = "pip-canvas";
        canvas.style.cssText =
          "background:#fff;box-shadow:0 4px 16px rgba(0,0,0,0.12);border-radius:6px;";
        scrollWrap.appendChild(canvas);

        d.body.append(bar, scrollWrap);

        pipWin.addEventListener("pagehide", () => {
          pipWindowRef.current = null;
          setIsPipOpen(false);
        });
        setIsPipOpen(true);
        return;
      } catch (err) {
        console.warn("Document PiP failed, trying video PiP fallback:", err);
      }
    }

    // 2. Fallback: Canvas captureStream -> Video Picture-in-Picture
    const srcCanvas = canvasRef.current as
      | (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream })
      | null;
    if (srcCanvas?.captureStream && "requestPictureInPicture" in HTMLVideoElement.prototype) {
      try {
        let video = pipVideoRef.current;
        if (!video) {
          video = document.createElement("video");
          video.muted = true;
          video.playsInline = true;
          video.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;";
          document.body.appendChild(video);
          pipVideoRef.current = video;
        }
        video.srcObject = srcCanvas.captureStream(4);
        await video.play();
        await video.requestPictureInPicture();
        video.onleavepictureinpicture = () => {
          setIsPipOpen(false);
        };
        if ("mediaSession" in navigator) {
          navigator.mediaSession.setActionHandler("previoustrack", () =>
            goToPageRef.current(currentPageRef.current - 1)
          );
          navigator.mediaSession.setActionHandler("nexttrack", () =>
            goToPageRef.current(currentPageRef.current + 1)
          );
        }
        setIsPipOpen(true);
        return;
      } catch (err) {
        console.warn("Video PiP fallback failed:", err);
      }
    }

    window.alert(
      "Trình duyệt này chưa hỗ trợ Hình trong hình (PiP). Bạn hãy dùng Chrome hoặc Edge phiên bản mới để ghim cửa sổ đọc sách nổi lên trên các tab/ứng dụng khác nhé!"
    );
  }, [isPipOpen, book?.title, totalPages]);

  useEffect(() => {
    return () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
      if (pipVideoRef.current) {
        pipVideoRef.current.remove();
        pipVideoRef.current = null;
      }
    };
  }, []);

  // Handle text selection for Highlight + Note
  const handleMouseUp = () => {
    if (toolMode !== "select" || !pageContainerRef.current) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      return;
    }

    const text = selection.toString().trim();
    if (!text) return;

    const range = selection.getRangeAt(0);
    const containerRect = pageContainerRef.current.getBoundingClientRect();
    if (containerRect.width === 0 || containerRect.height === 0) return;

    // Ensure selection is inside textLayer
    if (
      textLayerRef.current &&
      !textLayerRef.current.contains(range.commonAncestorContainer)
    ) {
      return;
    }

    const clientRects = Array.from(range.getClientRects()).filter(
      (r) => r.width > 1 && r.height > 1
    );
    if (clientRects.length === 0) return;

    const normalized: NormalizedRect[] = clientRects.map((r) => ({
      x: ((r.left - containerRect.left) / containerRect.width) * 100,
      y: ((r.top - containerRect.top) / containerRect.height) * 100,
      width: (r.width / containerRect.width) * 100,
      height: (r.height / containerRect.height) * 100,
    }));

    const first = normalized[0];
    setPendingSelection({
      text,
      rects: normalized,
      anchorX: Math.min(80, Math.max(10, first.x)),
      anchorY: Math.min(85, first.y + first.height + 1.5),
    });
    setHlNote("");
    setActiveHighlightId(null);
    setActivePinId(null);
  };

  const handleSaveNewHighlight = async () => {
    if (!pendingSelection) return;
    const now = new Date().toISOString();
    const created: Highlight = {
      id: generateId(),
      bookId,
      pageNumber: currentPage,
      text: pendingSelection.text,
      note: hlNote.trim(),
      color: hlColor,
      rects: pendingSelection.rects,
      createdAt: now,
      updatedAt: now,
    };
    const saved = await upsertHighlight(created);
    setHighlights((prev) =>
      [...prev, saved].sort((a, b) => a.pageNumber - b.pageNumber)
    );
    setPendingSelection(null);
    setHlNote("");
    window.getSelection()?.removeAllRanges();
    setActiveTab("highlights");
  };

  // Handle clicking on page in Pin Note mode
  const handlePageClick = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (toolMode !== "pin" || !pageContainerRef.current) return;
    // Ignore clicks on existing pins or popovers
    if ((e.target as HTMLElement).closest("[data-annotation-ui='true']")) {
      return;
    }

    const rect = pageContainerRef.current.getBoundingClientRect();
    const x = Math.min(
      96,
      Math.max(4, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const y = Math.min(
      96,
      Math.max(4, ((e.clientY - rect.top) / rect.height) * 100)
    );

    const now = new Date().toISOString();
    const created: PageNote = {
      id: generateId(),
      bookId,
      pageNumber: currentPage,
      x,
      y,
      title: "",
      content: "",
      color: "amber",
      createdAt: now,
      updatedAt: now,
    };
    const saved = await upsertPageNote(created);
    setPageNotes((prev) =>
      [...prev, saved].sort((a, b) => a.pageNumber - b.pageNumber)
    );
    setActivePinId(saved.id);
    setPinDraftTitle("");
    setPinDraftContent("");
    setPinDraftColor("amber");
    setActiveTab("notes");
  };

  const currentBookmark = bookmarks.find((b) => b.pageNumber === currentPage);
  const currentHighlights = highlights.filter(
    (h) => h.pageNumber === currentPage
  );
  const currentPins = pageNotes.filter((n) => n.pageNumber === currentPage);

  const openBookmarkModal = () => {
    if (currentBookmark) {
      setBmTitle(currentBookmark.title);
      setBmNote(currentBookmark.note);
      setBmColor(currentBookmark.color);
    } else {
      setBmTitle(`Trang ${currentPage}`);
      setBmNote("");
      setBmColor("amber");
    }
    setBookmarkModalOpen(true);
  };

  const handleSaveCurrentBookmark = async () => {
    const now = new Date().toISOString();
    const bm: Bookmark = currentBookmark
      ? {
          ...currentBookmark,
          title: bmTitle.trim(),
          note: bmNote.trim(),
          color: bmColor,
        }
      : {
          id: generateId(),
          bookId,
          pageNumber: currentPage,
          title: bmTitle.trim() || `Trang ${currentPage}`,
          note: bmNote.trim(),
          color: bmColor,
          createdAt: now,
          updatedAt: now,
        };
    const saved = await upsertBookmark(bm);
    setBookmarks((prev) => {
      const others = prev.filter((b) => b.id !== saved.id);
      return [...others, saved].sort((a, b) => a.pageNumber - b.pageNumber);
    });
    setBookmarkModalOpen(false);
    setActiveTab("bookmarks");
  };

  const handleExportAnnotations = () => {
    if (!book) return;
    const payload: BookAnnotationsExport = {
      version: 1,
      exportedAt: new Date().toISOString(),
      bookTitle: book.title,
      currentPage,
      notebook,
      bookmarks,
      highlights,
      pageNotes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${book.title.replace(/[^a-zA-Z0-9_-]/g, "_")}_notes.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center gap-2 text-stone-600 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-amber-700" />
        <span>Đang tải sách...</span>
      </div>
    );
  }

  if (error || !book) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-rose-700 font-medium">
          {error ?? "Không tìm thấy sách."}
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-900 text-white text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại Tủ sách
        </Link>
      </div>
    );
  }

  const activePin = currentPins.find((p) => p.id === activePinId) || null;
  const activeHighlight =
    currentHighlights.find((h) => h.id === activeHighlightId) || null;

  return (
    <div
      ref={rootRef}
      className="h-[100dvh] flex flex-col bg-stone-100 overflow-hidden"
    >
      {/* Top Toolbar (hidden in fullscreen reading mode) */}
      {!isFullscreen && (
        <header className="h-12 sm:h-14 bg-white border-b border-stone-200 px-2.5 sm:px-4 flex items-center justify-between gap-2 shrink-0 z-30">
        {/* Left: Back & Title */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1 md:flex-initial">
          <Link
            href="/"
            className="p-1.5 sm:p-2 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition shrink-0"
            title="Quay lại Tủ sách"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <h1 className="font-semibold text-xs sm:text-sm text-stone-900 truncate max-w-[180px] sm:max-w-[260px]">
            {book.title}
          </h1>
        </div>

        {/* Center: Page Nav + Zoom (Desktop/Tablet) */}
        <div className="hidden md:flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
            title="Trang trước (←)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const num = parseInt(pageInput, 10);
              if (!Number.isNaN(num)) goToPage(num);
            }}
            className="flex items-center gap-1 text-xs text-stone-600"
          >
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const num = parseInt(pageInput, 10);
                if (!Number.isNaN(num)) goToPage(num);
                else setPageInput(String(currentPage));
              }}
              className="w-12 text-center py-1 rounded-md border border-stone-300 bg-white font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <span>/ {totalPages}</span>
          </form>

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => goToPage(currentPage + 1)}
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
            title="Trang tiếp theo (→)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          <div className="hidden md:flex items-center gap-1 ml-2 pl-2 border-l border-stone-200">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.4, +(s - 0.15).toFixed(2)))}
              className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer"
              title="Thu nhỏ"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-xs font-medium text-stone-700 w-11 text-center">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(2.2, +(s + 0.15).toFixed(2)))}
              className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-600 cursor-pointer"
              title="Phóng to"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right: Modes & Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden md:flex items-center rounded-lg border border-stone-200 bg-stone-50 p-0.5">
            <button
              type="button"
              onClick={() => setToolMode("select")}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                toolMode === "select"
                  ? "bg-white text-amber-800 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
              title="Bôi đen cụm từ để Highlight + Note"
            >
              <Highlighter className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Highlight</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setToolMode("pin");
                setPendingSelection(null);
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                toolMode === "pin"
                  ? "bg-amber-700 text-white shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
              title="Click lên trang để ghim Note theo vị trí chính xác"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Ghim Note</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openBookmarkModal}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
              currentBookmark
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50"
            }`}
            title="Đánh dấu trang này kèm ghi chú"
          >
            <BookmarkIcon
              className={`w-3.5 h-3.5 ${
                currentBookmark ? "fill-amber-500 text-amber-600" : ""
              }`}
            />
            <span className="hidden md:inline">
              {currentBookmark ? "Đã đánh dấu" : "Đánh dấu"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("notebook");
              setSidebarOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition cursor-pointer ${
              sidebarOpen && activeTab === "notebook"
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50"
            }`}
            title="Mở vở ghi cuốn sách (chế độ đọc)"
          >
            <NotebookPen className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Vở ghi</span>
          </button>

          <button
            type="button"
            onClick={handleExportAnnotations}
            className="p-2 rounded-lg border border-stone-200 bg-white text-stone-600 hover:text-stone-900 hover:bg-stone-50 cursor-pointer"
            title="Xuất toàn bộ ghi chú (.json)"
          >
            <Download className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void togglePictureInPicture()}
            className={`p-2 rounded-lg border transition cursor-pointer ${
              isPipOpen
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "border-stone-200 bg-white text-stone-600 hover:text-stone-900 hover:bg-stone-50"
            }`}
            title="Hình trong hình (ghim cửa sổ đọc sách nổi lên trên trang khác)"
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="p-2 rounded-lg border border-stone-200 bg-white text-stone-600 hover:text-stone-900 hover:bg-stone-50 cursor-pointer"
            title="Đọc toàn màn hình (ẩn thanh trình duyệt)"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="p-2 rounded-lg border border-stone-200 bg-white text-stone-600 hover:text-stone-900 hover:bg-stone-50 cursor-pointer"
            title={sidebarOpen ? "Ẩn bảng ghi chú" : "Hiện bảng ghi chú"}
          >
            {sidebarOpen ? (
              <PanelRightClose className="w-4 h-4" />
            ) : (
              <PanelRightOpen className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>
      )}

      {/* Main Split Area */}
      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden relative">
        {/* PDF Viewport */}
        <div
          ref={pdfViewportRef}
          className="flex-1 min-w-0 overflow-auto p-2.5 sm:p-6 md:p-8 flex justify-center items-start relative"
        >
          {toolMode === "pin" && (
            <div className="fixed bottom-16 md:bottom-5 left-1/2 -translate-x-1/2 z-30 px-3 py-1.5 rounded-full bg-stone-900/90 text-white text-[11px] sm:text-xs shadow-lg pointer-events-none whitespace-nowrap">
              Chạm vào vị trí bất kỳ trên trang để ghim Note
            </div>
          )}

          <div
            ref={pageContainerRef}
            onMouseUp={handleMouseUp}
            onTouchEnd={() => setTimeout(handleMouseUp, 80)}
            onClick={(e) => void handlePageClick(e)}
            className={`relative bg-white shadow-xl border border-stone-200 select-none transition-opacity duration-200 ease-out ${
              rendering ? "opacity-80" : "opacity-100"
            } ${toolMode === "pin" ? "cursor-crosshair" : ""}`}
          >
            {/* Bookmark ribbon indicator on top-right of page */}
            {currentBookmark && (
              <button
                type="button"
                data-annotation-ui="true"
                onClick={openBookmarkModal}
                title={currentBookmark.note || currentBookmark.title}
                className="absolute -top-1 right-6 z-20 text-amber-500 drop-shadow cursor-pointer"
              >
                <BookmarkIcon className="w-7 h-7 fill-amber-500" />
              </button>
            )}

            {/* PDF Canvas */}
            <canvas ref={canvasRef} className="block" />

            {/* Highlight Overlays (percentage-based, zoom invariant) */}
            <div className="absolute inset-0 pointer-events-none z-[1]">
              {currentHighlights.map((hl) =>
                hl.rects.map((r, idx) => (
                  <div
                    key={`${hl.id}-${idx}`}
                    data-annotation-ui="true"
                    data-highlight-id={idx === 0 ? hl.id : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveHighlightId(
                        activeHighlightId === hl.id ? null : hl.id
                      );
                      setPendingSelection(null);
                      setActivePinId(null);
                    }}
                    style={{
                      left: `${r.x}%`,
                      top: `${r.y}%`,
                      width: `${r.width}%`,
                      height: `${r.height}%`,
                    }}
                    className={`absolute pointer-events-auto cursor-pointer rounded-[2px] mix-blend-multiply transition-all duration-200 ${
                      activeHighlightId === hl.id
                        ? HIGHLIGHT_ACTIVE_BG_CLASSES[hl.color]
                        : HIGHLIGHT_BG_CLASSES[hl.color]
                    }`}
                    title={hl.note || hl.text}
                  />
                ))
              )}
            </div>

            {/* PDF.js Text Layer */}
            <div
              ref={textLayerRef}
              className={`pdf-text-layer ${
                toolMode === "pin" ? "pointer-events-none" : ""
              }`}
            />

            {/* Pinned Page Notes (exact x%, y% position) */}
            <div className="absolute inset-0 pointer-events-none z-10">
              {currentPins.map((pin) => {
                const isSelected = activePinId === pin.id;
                return (
                  <button
                    key={pin.id}
                    type="button"
                    data-annotation-ui="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isSelected) {
                        setActivePinId(null);
                      } else {
                        setActivePinId(pin.id);
                        setPinDraftTitle(pin.title);
                        setPinDraftContent(pin.content);
                        setPinDraftColor(pin.color);
                        setPendingSelection(null);
                        setActiveHighlightId(null);
                      }
                    }}
                    style={{
                      left: `${pin.x}%`,
                      top: `${pin.y}%`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto w-7 h-7 rounded-full border-2 shadow-md flex items-center justify-center transition hover:scale-110 cursor-pointer ${
                      PIN_COLOR_CLASSES[pin.color] || PIN_COLOR_CLASSES.amber
                    } ${isSelected ? "scale-115 ring-4 ring-amber-300/60" : ""}`}
                    title={pin.title || pin.content || "Ghi chú đính vị trí"}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                  </button>
                );
              })}
            </div>

            {/* Floating Popover: New Highlight + Explanation */}
            {pendingSelection && (
              <div
                data-annotation-ui="true"
                style={{
                  left: `${Math.min(25, Math.max(4, pendingSelection.anchorX))}%`,
                  top: `${pendingSelection.anchorY}%`,
                }}
                className="absolute z-30 w-64 sm:w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-stone-200 bg-white shadow-2xl p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-800">
                    Highlight &amp; Giải thích
                  </span>
                  <button
                    type="button"
                    onClick={() => setPendingSelection(null)}
                    className="p-0.5 text-stone-400 hover:text-stone-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-[11px] text-stone-500 italic line-clamp-2 border-l-2 border-amber-400 pl-2">
                  &ldquo;{pendingSelection.text}&rdquo;
                </p>

                <div className="flex items-center gap-1.5">
                  {(
                    ["yellow", "green", "blue", "pink", "purple"] as HighlightColor[]
                  ).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setHlColor(c)}
                      className={`w-5 h-5 rounded-full border cursor-pointer ${
                        c === "yellow"
                          ? "bg-yellow-300"
                          : c === "green"
                          ? "bg-emerald-300"
                          : c === "blue"
                          ? "bg-sky-300"
                          : c === "pink"
                          ? "bg-pink-300"
                          : "bg-purple-300"
                      } ${
                        hlColor === c
                          ? "ring-2 ring-stone-900 ring-offset-1"
                          : "border-stone-300"
                      }`}
                    />
                  ))}
                </div>

                <textarea
                  value={hlNote}
                  onChange={(e) => setHlNote(e.target.value)}
                  placeholder="Viết giải thích hoặc ghi chú cho cụm từ này..."
                  rows={2}
                  autoFocus
                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                />

                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPendingSelection(null)}
                    className="px-2.5 py-1 rounded-lg text-xs text-stone-600 hover:bg-stone-100 cursor-pointer"
                  >
                    Huỷ
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveNewHighlight()}
                    className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                  >
                    Lưu Highlight
                  </button>
                </div>
              </div>
            )}

            {/* Floating Popover: Inspect Existing Highlight */}
            {activeHighlight && activeHighlight.rects[0] && (
              <div
                data-annotation-ui="true"
                style={{
                  left: `${Math.min(30, Math.max(4, activeHighlight.rects[0].x))}%`,
                  top: `${Math.min(
                    82,
                    activeHighlight.rects[0].y +
                      activeHighlight.rects[0].height +
                      1.5
                  )}%`,
                }}
                className="absolute z-30 w-64 sm:w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-stone-200 bg-white shadow-2xl p-3 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-800">
                    Giải thích cụm từ
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteHighlight(activeHighlight.id);
                        setHighlights((prev) =>
                          prev.filter((h) => h.id !== activeHighlight.id)
                        );
                        setActiveHighlightId(null);
                      }}
                      className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                      title="Xoá highlight"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveHighlightId(null)}
                      className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] italic text-stone-500 border-l-2 border-amber-400 pl-2">
                  &ldquo;{activeHighlight.text}&rdquo;
                </p>
                <p className="text-xs text-stone-800 whitespace-pre-wrap">
                  {activeHighlight.note || "Chưa có giải thích."}
                </p>
              </div>
            )}

            {/* Floating Popover: Edit Pinned Note at exact position */}
            {activePin && (
              <div
                data-annotation-ui="true"
                style={{
                  left: `${Math.min(30, Math.max(4, activePin.x))}%`,
                  top: `${Math.min(78, activePin.y + 3)}%`,
                }}
                className="absolute z-30 w-64 sm:w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-stone-200 bg-white shadow-2xl p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-800 inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-amber-700" />
                    Ghim Note ({Math.round(activePin.x)}%,{" "}
                    {Math.round(activePin.y)}%)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await deletePageNote(activePin.id);
                        setPageNotes((prev) =>
                          prev.filter((n) => n.id !== activePin.id)
                        );
                        setActivePinId(null);
                      }}
                      className="p-1 text-stone-400 hover:text-rose-600 cursor-pointer"
                      title="Xoá ghim"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePinId(null)}
                      className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {(["amber", "sky", "emerald", "rose"] as NoteColor[]).map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPinDraftColor(c)}
                        className={`w-5 h-5 rounded-full border cursor-pointer ${
                          c === "amber"
                            ? "bg-amber-500"
                            : c === "sky"
                            ? "bg-sky-500"
                            : c === "emerald"
                            ? "bg-emerald-500"
                            : "bg-rose-500"
                        } ${
                          pinDraftColor === c
                            ? "ring-2 ring-stone-900 ring-offset-1"
                            : "border-stone-300"
                        }`}
                      />
                    )
                  )}
                </div>

                <input
                  type="text"
                  value={pinDraftTitle}
                  onChange={(e) => setPinDraftTitle(e.target.value)}
                  placeholder="Tiêu đề ghi chú..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
                <textarea
                  value={pinDraftContent}
                  onChange={(e) => setPinDraftContent(e.target.value)}
                  placeholder="Nội dung ghi chú toàn trang tại vị trí này..."
                  rows={3}
                  autoFocus
                  className="w-full px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500"
                />

                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActivePinId(null)}
                    className="px-2.5 py-1 rounded-lg text-xs text-stone-600 hover:bg-stone-100 cursor-pointer"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const saved = await upsertPageNote({
                        ...activePin,
                        title: pinDraftTitle.trim(),
                        content: pinDraftContent.trim(),
                        color: pinDraftColor,
                      });
                      setPageNotes((prev) =>
                        prev.map((n) => (n.id === saved.id ? saved : n))
                      );
                      setActivePinId(null);
                    }}
                    className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                  >
                    Lưu Note
                  </button>
                </div>
              </div>
            )}

            {rendering && (
              <div className="absolute top-3 left-3 z-20 px-2 py-1 rounded-md bg-white/90 border border-stone-200 text-[11px] text-stone-600 flex items-center gap-1.5 shadow-xs">
                <Loader2 className="w-3 h-3 animate-spin" />
                Đang tải trang...
              </div>
            )}
          </div>
        </div>

        {/* Right Sidebar (Drawer on mobile, docked on lg+) */}
        {sidebarOpen && (
          <>
            <div
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden fixed inset-0 z-30 bg-black/40"
            />
            <AnnotationSidebar
              activeTab={activeTab}
              onTabChange={setActiveTab}
              currentPage={currentPage}
              activeHighlightId={activeHighlightId}
              bookmarks={bookmarks}
              highlights={highlights}
              pageNotes={pageNotes}
              notebook={notebook}
              onGoToPage={(p) => {
                goToPage(p);
                if (typeof window !== "undefined" && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
              }}
              onSelectHighlight={(hl) => {
                if (hl.pageNumber !== currentPage) {
                  goToPage(hl.pageNumber);
                }
                setPendingSelection(null);
                setActivePinId(null);
                setActiveHighlightId(hl.id);
                if (typeof window !== "undefined" && window.innerWidth < 1024) {
                  setSidebarOpen(false);
                }
                setTimeout(() => {
                  const el = pageContainerRef.current?.querySelector(
                    `[data-highlight-id="${hl.id}"]`
                  );
                  el?.scrollIntoView({ behavior: "smooth", block: "center" });
                }, 120);
              }}
              onCloseMobile={() => setSidebarOpen(false)}
            onSaveBookmark={async (bm) => {
              const saved = await upsertBookmark(bm);
              setBookmarks((prev) =>
                prev.map((b) => (b.id === saved.id ? saved : b))
              );
            }}
            onDeleteBookmark={async (id) => {
              await deleteBookmark(id);
              setBookmarks((prev) => prev.filter((b) => b.id !== id));
            }}
            onSaveHighlight={async (hl) => {
              const saved = await upsertHighlight(hl);
              setHighlights((prev) =>
                prev.map((h) => (h.id === saved.id ? saved : h))
              );
            }}
            onDeleteHighlight={async (id) => {
              await deleteHighlight(id);
              setHighlights((prev) => prev.filter((h) => h.id !== id));
            }}
            onSavePageNote={async (pn) => {
              const saved = await upsertPageNote(pn);
              setPageNotes((prev) =>
                prev.map((n) => (n.id === saved.id ? saved : n))
              );
            }}
            onDeletePageNote={async (id) => {
              await deletePageNote(id);
              setPageNotes((prev) => prev.filter((n) => n.id !== id));
            }}
            onSaveNotebook={async (content) => {
              await updateBookNotebook(bookId, content);
              setNotebook(content);
            }}
          />
          </>
        )}
      </div>

      {/* Mobile Bottom Controls Bar (hidden in fullscreen mode) */}
      {!isFullscreen && (
      <div className="md:hidden h-13 bg-white border-t border-stone-200 px-2.5 flex items-center justify-between gap-2 shrink-0 z-20">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            className="p-2 rounded-lg border border-stone-200 bg-white active:bg-stone-100 disabled:opacity-40"
            title="Trang trước"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const num = parseInt(pageInput, 10);
              if (!Number.isNaN(num)) goToPage(num);
            }}
            className="flex items-center gap-1 text-xs text-stone-600"
          >
            <input
              type="text"
              inputMode="numeric"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const num = parseInt(pageInput, 10);
                if (!Number.isNaN(num)) goToPage(num);
                else setPageInput(String(currentPage));
              }}
              className="w-10 text-center py-1 rounded-md border border-stone-300 bg-white font-semibold text-stone-900 text-xs"
            />
            <span className="text-[11px]">/{totalPages}</span>
          </form>

          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => goToPage(currentPage + 1)}
            className="p-2 rounded-lg border border-stone-200 bg-white active:bg-stone-100 disabled:opacity-40"
            title="Trang tiếp"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.4, +(s - 0.1).toFixed(2)))}
            className="p-1.5 rounded-lg border border-stone-200 text-stone-600"
            title="Thu nhỏ"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.2, +(s + 0.1).toFixed(2)))}
            className="p-1.5 rounded-lg border border-stone-200 text-stone-600"
            title="Phóng to"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50 p-0.5">
          <button
            type="button"
            onClick={() => setToolMode("select")}
            className={`p-1.5 rounded-md ${
              toolMode === "select"
                ? "bg-white text-amber-800 shadow-xs"
                : "text-stone-600"
            }`}
            title="Highlight"
          >
            <Highlighter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setToolMode("pin");
              setPendingSelection(null);
            }}
            className={`p-1.5 rounded-md ${
              toolMode === "pin"
                ? "bg-amber-700 text-white shadow-xs"
                : "text-stone-600"
            }`}
            title="Ghim Note"
          >
            <MapPin className="w-4 h-4" />
          </button>
        </div>
      </div>
      )}

      {/* Top-right Collapsible Tool Menu in Fullscreen Mode */}
      {isFullscreen && (
        <div className="fixed top-3 right-3 z-40 flex flex-col items-end gap-2">
          <button
            type="button"
            onClick={() => setFullscreenMenuOpen((v) => !v)}
            className={`w-10 h-10 rounded-full border shadow-lg backdrop-blur flex items-center justify-center transition cursor-pointer ${
              fullscreenMenuOpen
                ? "bg-amber-700 border-amber-700 text-white"
                : "bg-white/90 border-stone-200 text-stone-700 hover:bg-white"
            }`}
            title={fullscreenMenuOpen ? "Đóng công cụ" : "Mở thanh công cụ"}
          >
            {fullscreenMenuOpen ? (
              <X className="w-4 h-4" />
            ) : (
              <SlidersHorizontal className="w-4 h-4" />
            )}
          </button>

          {fullscreenMenuOpen && (
            <div className="w-64 rounded-2xl bg-white/95 backdrop-blur border border-stone-200 shadow-2xl p-3 space-y-2.5 text-xs">
              {/* Page Navigation */}
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => goToPage(currentPage - 1)}
                  className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                  title="Trang trước (←)"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-semibold text-stone-800 tabular-nums">
                  Trang {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => goToPage(currentPage + 1)}
                  className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
                  title="Trang tiếp theo (→)"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Zoom Controls */}
              <div className="flex items-center justify-between gap-1 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() =>
                    setScale((s) => Math.max(0.4, +(s - 0.15).toFixed(2)))
                  }
                  className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700 cursor-pointer"
                  title="Thu nhỏ"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-medium text-stone-700 tabular-nums">
                  Zoom {Math.round(scale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setScale((s) => Math.min(2.2, +(s + 0.15).toFixed(2)))
                  }
                  className="p-1.5 rounded-lg border border-stone-200 hover:bg-stone-50 text-stone-700 cursor-pointer"
                  title="Phóng to"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Mode: Highlight / Pin */}
              <div className="grid grid-cols-2 gap-1 bg-stone-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setToolMode("select")}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg font-medium cursor-pointer ${
                    toolMode === "select"
                      ? "bg-white text-amber-800 shadow-2xs"
                      : "text-stone-600"
                  }`}
                >
                  <Highlighter className="w-3.5 h-3.5" />
                  Highlight
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolMode("pin");
                    setPendingSelection(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1 py-1.5 rounded-lg font-medium cursor-pointer ${
                    toolMode === "pin"
                      ? "bg-amber-700 text-white shadow-2xs"
                      : "text-stone-600"
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  Ghim Note
                </button>
              </div>

              {/* Quick Actions */}
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFullscreenMenuOpen(false);
                    openBookmarkModal();
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border font-medium cursor-pointer ${
                    currentBookmark
                      ? "bg-amber-50 border-amber-300 text-amber-800"
                      : "border-stone-200 text-stone-700 hover:bg-stone-50"
                  }`}
                >
                  <BookmarkIcon
                    className={`w-3.5 h-3.5 ${
                      currentBookmark ? "fill-amber-500 text-amber-600" : ""
                    }`}
                  />
                  <span>{currentBookmark ? "Đã dấu" : "Đánh dấu"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("notebook");
                    setSidebarOpen(true);
                    setFullscreenMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 font-medium cursor-pointer"
                >
                  <NotebookPen className="w-3.5 h-3.5" />
                  <span>Vở ghi</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen((v) => !v);
                    setFullscreenMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 font-medium cursor-pointer"
                >
                  {sidebarOpen ? (
                    <PanelRightClose className="w-3.5 h-3.5" />
                  ) : (
                    <PanelRightOpen className="w-3.5 h-3.5" />
                  )}
                  <span>{sidebarOpen ? "Ẩn ghi chú" : "Ghi chú"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFullscreenMenuOpen(false);
                    void togglePictureInPicture();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50 font-medium cursor-pointer"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                  <span>Hình/Hình</span>
                </button>
              </div>

              {/* Export + Exit Fullscreen */}
              <div className="flex items-center gap-1.5 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={handleExportAnnotations}
                  className="p-2 rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                  title="Xuất ghi chú (.json)"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-medium cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  <span>Thoát toàn màn hình</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bookmark Modal */}
      {bookmarkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white border border-stone-200 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-stone-900 flex items-center gap-2 text-sm">
                <BookmarkIcon className="w-4 h-4 text-amber-600" />
                Thẻ đánh dấu — Trang {currentPage}
              </h2>
              <button
                type="button"
                onClick={() => setBookmarkModalOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {(["amber", "sky", "emerald", "rose"] as NoteColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setBmColor(c)}
                  className={`w-6 h-6 rounded-full border cursor-pointer ${
                    c === "amber"
                      ? "bg-amber-500"
                      : c === "sky"
                      ? "bg-sky-500"
                      : c === "emerald"
                      ? "bg-emerald-500"
                      : "bg-rose-500"
                  } ${
                    bmColor === c
                      ? "ring-2 ring-stone-900 ring-offset-2"
                      : "border-stone-300"
                  }`}
                />
              ))}
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={bmTitle}
                onChange={(e) => setBmTitle(e.target.value)}
                placeholder="Tiêu đề thẻ đánh dấu..."
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <textarea
                value={bmNote}
                onChange={(e) => setBmNote(e.target.value)}
                placeholder="Ghi chú trực tiếp trên thẻ đánh dấu..."
                rows={4}
                autoFocus
                className="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              {currentBookmark ? (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteBookmark(currentBookmark.id);
                    setBookmarks((prev) =>
                      prev.filter((b) => b.id !== currentBookmark.id)
                    );
                    setBookmarkModalOpen(false);
                  }}
                  className="text-xs text-rose-600 hover:underline cursor-pointer"
                >
                  Xoá thẻ này
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBookmarkModalOpen(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-medium text-stone-600 hover:bg-stone-100 cursor-pointer"
                >
                  Huỷ
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveCurrentBookmark()}
                  className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
                >
                  Lưu thẻ đánh dấu
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Book Completion Celebration Modal + Confetti */}
      {showCompletionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]">
          <canvas
            ref={confettiCanvasRef}
            className="fixed inset-0 pointer-events-none z-50"
          />
          <div className="relative z-[51] w-full max-w-md rounded-3xl bg-white border border-amber-200 shadow-2xl p-6 text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto shadow-xs">
              <Trophy className="w-7 h-7" />
            </div>

            <div className="space-y-1.5">
              <p className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                <Sparkles className="w-3.5 h-3.5" />
                Hoàn thành 100%
              </p>
              <h2 className="text-lg font-bold text-stone-900">
                Chúc mừng bạn đã đọc xong cuốn sách!
              </h2>
              <p className="text-xs text-stone-600 line-clamp-2">
                {book.title} ({totalPages} trang)
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-2xl bg-stone-50 border border-stone-200 p-3 text-xs">
              <div>
                <p className="font-bold text-stone-900 text-base">
                  {bookmarks.length}
                </p>
                <p className="text-stone-500">Thẻ đánh dấu</p>
              </div>
              <div>
                <p className="font-bold text-stone-900 text-base">
                  {highlights.length}
                </p>
                <p className="text-stone-500">Highlight</p>
              </div>
              <div>
                <p className="font-bold text-stone-900 text-base">
                  {pageNotes.length}
                </p>
                <p className="text-stone-500">Ghim Note</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowCompletionModal(false);
                  setActiveTab("notebook");
                  setSidebarOpen(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-medium cursor-pointer"
              >
                <NotebookPen className="w-4 h-4" />
                Viết tổng kết Vở ghi
              </button>
              <Link
                href="/"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-stone-800 text-xs font-medium"
              >
                Về Tủ sách
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setShowCompletionModal(false)}
              className="text-xs text-stone-500 hover:text-stone-800 underline cursor-pointer"
            >
              Đóng để xem lại trang cuối
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

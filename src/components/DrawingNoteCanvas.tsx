"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Move,
  Pen,
  Redo2,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  CanvasData,
  CanvasImageItem,
  CanvasPoint,
  CanvasStroke,
  DrawingTool,
  PaperColor,
  PaperStyle,
  StudyNote,
} from "@/types/note";
import { generateId } from "@/lib/storage";
import { uploadNoteImage } from "@/lib/noteStorage";

const DEFAULT_PAGE_WIDTH = 1200;
const DEFAULT_PAGE_HEIGHT = 1600;
const MIN_PAGE_WIDTH = 900;
const MAX_PAGE_WIDTH = 3600;
const MIN_PAGE_HEIGHT = 900;
const MAX_PAGE_HEIGHT = 5000;
const PAGE_SIZE_STEP = 20;

const PEN_COLORS = [
  "#1c1917", // Ink Black
  "#1d4ed8", // Royal Blue
  "#dc2626", // Crimson Red
  "#059669", // Emerald
  "#d97706", // Amber
  "#7c3aed", // Violet
];

const PEN_SIZES = [3, 6, 12, 22];

const PAPER_LABELS: Record<PaperStyle, string> = {
  dotted: "Chấm bi",
  lined: "Kẻ ngang",
  grid: "Ô vuông",
  checklist: "Checklist",
  blank: "Trơn",
};

interface DrawingNoteCanvasProps {
  note: StudyNote;
  onChange: (updated: StudyNote) => void;
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  stroke: CanvasStroke
) {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.size;
  ctx.globalAlpha = stroke.tool === "highlighter" ? 0.35 : 1;

  const pts = stroke.points;
  ctx.beginPath();
  if (pts.length === 1) {
    ctx.arc(pts[0].x, pts[0].y, stroke.size / 2, 0, Math.PI * 2);
    ctx.fillStyle = stroke.color;
    ctx.fill();
  } else {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  style: PaperStyle,
  color: PaperColor,
  width: number,
  height: number
) {
  ctx.save();
  ctx.fillStyle = color === "warm" ? "#fffdf7" : "#ffffff";
  ctx.fillRect(0, 0, width, height);

  if (style === "lined") {
    ctx.strokeStyle = "#e7e5e4";
    ctx.lineWidth = 1;
    const step = 48;
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (style === "grid") {
    ctx.strokeStyle = "#e7e5e4";
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (style === "dotted") {
    ctx.fillStyle = "#d6d3d1";
    const step = 36;
    for (let x = step; x < width; x += step) {
      for (let y = step; y < height; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (style === "checklist") {
    ctx.strokeStyle = "#e7e5e4";
    ctx.lineWidth = 1;
    const step = 48;
    for (let y = step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(64, y);
      ctx.lineTo(width - 32, y);
      ctx.stroke();
      // checkbox
      ctx.strokeStyle = "#d6d3d1";
      ctx.strokeRect(28, y - 24, 18, 18);
      ctx.strokeStyle = "#e7e5e4";
    }
  }
  ctx.restore();
}

export default function DrawingNoteCanvas({
  note,
  onChange,
}: DrawingNoteCanvasProps) {
  const noteRef = useRef(note);
  noteRef.current = note;
  const canvasData = note.canvasData;
  const committedPageWidth = Math.max(
    MIN_PAGE_WIDTH,
    Math.min(MAX_PAGE_WIDTH, canvasData.pageWidth ?? DEFAULT_PAGE_WIDTH)
  );
  const committedPageHeight = Math.max(
    MIN_PAGE_HEIGHT,
    Math.min(MAX_PAGE_HEIGHT, canvasData.pageHeight ?? DEFAULT_PAGE_HEIGHT)
  );
  const [pageSizePreview, setPageSizePreview] = useState<{ width: number; height: number } | null>(null);
  const pageSizePreviewRef = useRef<{ width: number; height: number } | null>(null);
  const setPagePreview = (v: { width: number; height: number } | null) => {
    pageSizePreviewRef.current = v;
    setPageSizePreview(v);
  };
  const pageWidth = pageSizePreview?.width ?? committedPageWidth;
  const pageHeight = pageSizePreview?.height ?? committedPageHeight;

  const [tool, setTool] = useState<DrawingTool>("pen");
  const [color, setColor] = useState("#1c1917");
  const [size, setSize] = useState(4);
  const [undoStack, setUndoStack] = useState<CanvasStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<CanvasStroke[][]>([]);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeStrokeRef = useRef<CanvasStroke | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointerRef = useRef<CanvasPoint | null>(null);
  const eraseGestureSnapshotTakenRef = useRef(false);
  const strokesRef = useRef<CanvasStroke[]>(canvasData.strokes);

  useEffect(() => {
    strokesRef.current = canvasData.strokes;
  }, [canvasData.strokes]);

  useEffect(() => {
    // Reset transient history when switching notes (component is not keyed by note id).
    setUndoStack([]);
    setRedoStack([]);
    activeStrokeRef.current = null;
    isDrawingRef.current = false;
    eraseGestureSnapshotTakenRef.current = false;
    dragStateRef.current = null;
    setDragPreview(null);
    setPagePreview(null);
  }, [note.id]);

  // 2-finger pinch-to-zoom & pan state (for phone/tablet)
  const activePointersRef = useRef<
    Map<number, { clientX: number; clientY: number }>
  >(new Map());
  const pinchStateRef = useRef<{
    startDist: number;
    startZoom: number;
    anchorContentX: number;
    anchorContentY: number;
  } | null>(null);

  // Drag / resize state for images in "move" mode (local preview for smoothness)
  const dragStateRef = useRef<{
    type: "move" | "resize";
    imageId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const [dragImagePreview, setDragImagePreview] = useState<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const dragPreviewRef = useRef<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const setDragPreview = (v: { id: string; x: number; y: number; width: number; height: number } | null) => {
    dragPreviewRef.current = v;
    setDragImagePreview(v);
  };

  const updateCanvasData = useCallback(
    (patch: Partial<CanvasData>) => {
      const current = noteRef.current;
      onChange({
        ...current,
        canvasData: {
          ...current.canvasData,
          ...patch,
        },
      });
    },
    [onChange]
  );

  // Redraw vector strokes canvas whenever strokes/page size change
  const redrawStrokes = useCallback(
    (extraStroke?: CanvasStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, pageWidth, pageHeight);
      for (const s of canvasData.strokes) {
        drawSmoothStroke(ctx, s);
      }
      if (extraStroke) {
        drawSmoothStroke(ctx, extraStroke);
      }
    },
    [canvasData.strokes, pageWidth, pageHeight]
  );

  useEffect(() => {
    redrawStrokes(activeStrokeRef.current);
  }, [redrawStrokes]);

  const toLogicalPoint = (clientX: number, clientY: number): CanvasPoint => {
    const el = boardRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * pageWidth,
      y: ((clientY - rect.top) / rect.height) * pageHeight,
    };
  };

  const eraseNearPoint = (pt: CanvasPoint) => {
    const threshold = 24;
    const base = strokesRef.current;
    const remaining = base.filter((s) =>
      s.points.every((p) => Math.hypot(p.x - pt.x, p.y - pt.y) > threshold)
    );
    if (remaining.length !== base.length) {
      if (!eraseGestureSnapshotTakenRef.current) {
        setUndoStack((prev) => [...prev.slice(-49), base]);
        eraseGestureSnapshotTakenRef.current = true;
      }
      setRedoStack([]);
      strokesRef.current = remaining;
      updateCanvasData({ strokes: remaining });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.set(e.pointerId, {
      clientX: e.clientX,
      clientY: e.clientY,
    });
    e.currentTarget.setPointerCapture(e.pointerId);

    // 2 fingers down -> enter Pinch-to-Zoom + Pan mode and cancel any accidental 1-finger dot
    if (activePointersRef.current.size >= 2) {
      if (isDrawingRef.current) {
        isDrawingRef.current = false;
        activeStrokeRef.current = null;
        redrawStrokes(null);
      }
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(
        pts[0].clientX - pts[1].clientX,
        pts[0].clientY - pts[1].clientY
      );
      const midX = (pts[0].clientX + pts[1].clientX) / 2;
      const midY = (pts[0].clientY + pts[1].clientY) / 2;
      const vp = viewportRef.current;
      if (vp && dist > 0) {
        const vpRect = vp.getBoundingClientRect();
        pinchStateRef.current = {
          startDist: dist,
          startZoom: zoom,
          anchorContentX: vp.scrollLeft + (midX - vpRect.left),
          anchorContentY: vp.scrollTop + (midY - vpRect.top),
        };
      }
      return;
    }

    if (tool === "move") return;
    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (tool === "eraser") {
      isDrawingRef.current = true;
      eraseGestureSnapshotTakenRef.current = false;
      eraseNearPoint(pt);
      return;
    }

    isDrawingRef.current = true;
    const stroke: CanvasStroke = {
      id: generateId(),
      tool: tool === "highlighter" ? "highlighter" : "pen",
      color,
      size: tool === "highlighter" ? Math.max(22, size * 3) : size,
      points: [pt],
    };
    activeStrokeRef.current = stroke;
    redrawStrokes(stroke);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, {
        clientX: e.clientX,
        clientY: e.clientY,
      });
    }

    // 2-finger pinch zoom & pan centered on pinch midpoint
    if (activePointersRef.current.size >= 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(
        pts[0].clientX - pts[1].clientX,
        pts[0].clientY - pts[1].clientY
      );
      const midX = (pts[0].clientX + pts[1].clientX) / 2;
      const midY = (pts[0].clientY + pts[1].clientY) / 2;
      const pinch = pinchStateRef.current;
      const vp = viewportRef.current;
      if (vp && pinch.startDist > 0) {
        const nextZoom = Math.max(
          0.6,
          Math.min(3.0, +(pinch.startZoom * (dist / pinch.startDist)).toFixed(3))
        );
        const ratio = nextZoom / pinch.startZoom;
        const vpRect = vp.getBoundingClientRect();
        setZoom(nextZoom);
        requestAnimationFrame(() => {
          if (!viewportRef.current) return;
          viewportRef.current.scrollLeft =
            pinch.anchorContentX * ratio - (midX - vpRect.left);
          viewportRef.current.scrollTop =
            pinch.anchorContentY * ratio - (midY - vpRect.top);
        });
      }
      return;
    }

    if (!isDrawingRef.current) return;
    const pt = toLogicalPoint(e.clientX, e.clientY);

    if (tool === "eraser") {
      eraseNearPoint(pt);
      return;
    }

    if (!activeStrokeRef.current) return;
    activeStrokeRef.current.points.push(pt);
    redrawStrokes(activeStrokeRef.current);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    eraseGestureSnapshotTakenRef.current = false;

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      const base = strokesRef.current;
      setUndoStack((prev) => [...prev.slice(-49), base]);
      setRedoStack([]);
      const next = [...base, finished];
      strokesRef.current = next;
      updateCanvasData({ strokes: next });
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    const current = strokesRef.current;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, current]);
    strokesRef.current = previous;
    updateCanvasData({ strokes: previous });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = strokesRef.current;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, current]);
    strokesRef.current = next;
    updateCanvasData({ strokes: next });
  };

  const addImageToCanvas = async (files: FileList | File[]) => {
    const imageFiles = Array.from(files).filter((f) =>
      f.type.startsWith("image/")
    );
    if (imageFiles.length === 0) return;

    try {
      setUploadingImage(true);
      const newImages: CanvasImageItem[] = [];
      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        const url = await uploadNoteImage(file, note.id);

        // Measure natural aspect ratio
        const dims = await new Promise<{ w: number; h: number }>((resolve) => {
          const img = new Image();
          img.onload = () =>
            resolve({
              w: img.naturalWidth || 600,
              h: img.naturalHeight || 400,
            });
          img.onerror = () => resolve({ w: 600, h: 400 });
          img.src = url;
        });

        const targetW = Math.min(720, Math.max(360, dims.w));
        const targetH = (dims.h / dims.w) * targetW;
        const anchor = lastPointerRef.current;
        const posX = anchor
          ? Math.max(20, Math.min(pageWidth - targetW - 20, anchor.x - targetW / 2))
          : 120 + i * 30;
        const posY = anchor
          ? Math.max(20, Math.min(pageHeight - targetH - 20, anchor.y - targetH / 2))
          : 120 + i * 30;

        newImages.push({
          id: generateId(),
          url,
          x: posX,
          y: posY,
          width: targetW,
          height: targetH,
        });
      }

      updateCanvasData({
        images: [...canvasData.images, ...newImages],
      });
      if (newImages.length > 0) {
        setSelectedImageId(newImages[newImages.length - 1].id);
        setTool("move");
      }
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItems = items.filter((item) => item.type.startsWith("image/"));
    if (imageItems.length === 0) return;
    e.preventDefault();
    const files: File[] = [];
    for (const item of imageItems) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
    if (files.length > 0) {
      await addImageToCanvas(files);
    }
  };

  const handleExportPng = async () => {
    const out = document.createElement("canvas");
    out.width = pageWidth;
    out.height = pageHeight;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    drawPaperBackground(
      ctx,
      canvasData.paperStyle,
      canvasData.paperColor,
      pageWidth,
      pageHeight
    );

    for (const imgItem of canvasData.images) {
      await new Promise<void>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          ctx.drawImage(
            img,
            imgItem.x,
            imgItem.y,
            imgItem.width,
            imgItem.height
          );
          resolve();
        };
        img.onerror = () => resolve();
        img.src = imgItem.url;
      });
    }

    for (const s of canvasData.strokes) {
      drawSmoothStroke(ctx, s);
    }

    const url = out.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `${note.title.replace(/[^a-zA-Z0-9_-]/g, "_") || "note"}.png`;
    a.click();
  };

  // Handle dragging/resizing images when in "move" mode (smooth: local preview, commit on pointer up)
  const handleBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toLogicalPoint(e.clientX, e.clientY);
    lastPointerRef.current = pt;
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;

    if (drag.type === "move") {
      const x = Math.max(0, Math.min(pageWidth - drag.origW, drag.origX + dx));
      const y = Math.max(0, Math.min(pageHeight - drag.origH, drag.origY + dy));
      setDragPreview({ id: drag.imageId, x, y, width: drag.origW, height: drag.origH });
      return;
    }

    const ratio = drag.origH / drag.origW;
    const width = Math.max(120, Math.min(pageWidth - drag.origX, drag.origW + dx));
    const height = width * ratio;
    const clampedH = Math.min(height, pageHeight - drag.origY);
    const clampedW = clampedH !== height ? clampedH / ratio : width;
    setDragPreview({
      id: drag.imageId,
      x: drag.origX,
      y: drag.origY,
      width: clampedW,
      height: clampedH,
    });
  };

  const handleBoardPointerUp = () => {
    const drag = dragStateRef.current;
    const preview = dragPreviewRef.current;
    if (drag && preview && preview.id === drag.imageId) {
      updateCanvasData({
        images: canvasData.images.map((img) =>
          img.id === drag.imageId
            ? { ...img, x: preview.x, y: preview.y, width: preview.width, height: preview.height }
            : img
        ),
      });
    }
    dragStateRef.current = null;
    setDragPreview(null);
  };

  // Paper CSS background pattern for crisp live display
  const checklistSvg = encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='48'>` +
      `<line x1='64' y1='47' x2='1168' y2='47' stroke='#e7e5e4' stroke-width='1'/>` +
      `<rect x='28' y='23' width='18' height='18' fill='none' stroke='#d6d3d1' stroke-width='1'/>` +
    `</svg>`
  );
  const paperBackgroundStyle: React.CSSProperties = {
    backgroundColor: canvasData.paperColor === "warm" ? "#fffdf7" : "#ffffff",
    backgroundImage:
      canvasData.paperStyle === "dotted"
        ? "radial-gradient(#d6d3d1 1.3px, transparent 1.3px)"
        : canvasData.paperStyle === "lined"
        ? "linear-gradient(to bottom, transparent 31px, #e7e5e4 32px)"
        : canvasData.paperStyle === "grid"
        ? "linear-gradient(to right, #e7e5e4 1px, transparent 1px), linear-gradient(to bottom, #e7e5e4 1px, transparent 1px)"
        : canvasData.paperStyle === "checklist"
        ? `url("data:image/svg+xml,${checklistSvg}")`
        : undefined,
    backgroundSize:
      canvasData.paperStyle === "dotted"
        ? "24px 24px"
        : canvasData.paperStyle === "lined"
        ? "100% 32px"
        : canvasData.paperStyle === "grid"
        ? "28px 28px"
        : canvasData.paperStyle === "checklist"
        ? "100% 48px"
        : undefined,
    backgroundRepeat: canvasData.paperStyle === "checklist" ? "repeat-y" : undefined,
  };

  // Keep page height feeling consistent when widening (Samsung Notes-like horizontal expand)
  const aspect = pageWidth / pageHeight;
  const baseDisplayHeight = isFullscreen ? 920 : 760;
  const baseMaxWidth = Math.max(320, Math.round(baseDisplayHeight * aspect));

  const getContentMinWidth = () => {
    let maxX = MIN_PAGE_WIDTH;
    for (const s of canvasData.strokes) {
      for (const p of s.points) {
        if (p.x + 24 > maxX) maxX = p.x + 24;
      }
    }
    for (const img of canvasData.images) {
      const right = img.x + img.width + 24;
      if (right > maxX) maxX = right;
    }
    return Math.min(MAX_PAGE_WIDTH, Math.ceil(maxX / PAGE_SIZE_STEP) * PAGE_SIZE_STEP);
  };

  const getContentMinHeight = () => {
    let maxY = MIN_PAGE_HEIGHT;
    for (const s of canvasData.strokes) {
      for (const p of s.points) {
        if (p.y + 24 > maxY) maxY = p.y + 24;
      }
    }
    for (const img of canvasData.images) {
      const bottom = img.y + img.height + 24;
      if (bottom > maxY) maxY = bottom;
    }
    return Math.min(MAX_PAGE_HEIGHT, Math.ceil(maxY / PAGE_SIZE_STEP) * PAGE_SIZE_STEP);
  };

  const clampPageWidth = (next: number) => {
    const minW = Math.max(MIN_PAGE_WIDTH, getContentMinWidth());
    return Math.max(minW, Math.min(MAX_PAGE_WIDTH, Math.round(next / PAGE_SIZE_STEP) * PAGE_SIZE_STEP));
  };

  const clampPageHeight = (next: number) => {
    const minH = Math.max(MIN_PAGE_HEIGHT, getContentMinHeight());
    return Math.max(minH, Math.min(MAX_PAGE_HEIGHT, Math.round(next / PAGE_SIZE_STEP) * PAGE_SIZE_STEP));
  };

  const widthDragRef = useRef<{
    startClientX: number;
    startWidth: number;
    startBoardWidthPx: number;
  } | null>(null);

  const heightDragRef = useRef<{
    startClientY: number;
    startHeight: number;
    startBoardHeightPx: number;
  } | null>(null);

  const handleWidthHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    widthDragRef.current = {
      startClientX: e.clientX,
      startWidth: pageWidth,
      startBoardWidthPx: rect.width || 1,
    };
    setPagePreview({ width: pageWidth, height: pageHeight });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleWidthHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = widthDragRef.current;
    if (!drag) return;
    const logicalPerPx = drag.startWidth / drag.startBoardWidthPx;
    const dxLogical = (e.clientX - drag.startClientX) * logicalPerPx;
    const nextW = clampPageWidth(drag.startWidth + dxLogical);
    setPagePreview({ width: nextW, height: pageSizePreviewRef.current?.height ?? pageHeight });
  };

  const handleWidthHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = widthDragRef.current;
    const preview = pageSizePreviewRef.current;
    widthDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (drag && preview) {
      updateCanvasData({ pageWidth: preview.width, pageHeight: preview.height });
    }
    setPagePreview(null);
  };

  const handleHeightHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    heightDragRef.current = {
      startClientY: e.clientY,
      startHeight: pageHeight,
      startBoardHeightPx: rect.height || 1,
    };
    setPagePreview({ width: pageWidth, height: pageHeight });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeightHandlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = heightDragRef.current;
    if (!drag) return;
    const logicalPerPx = drag.startHeight / drag.startBoardHeightPx;
    const dyLogical = (e.clientY - drag.startClientY) * logicalPerPx;
    const nextH = clampPageHeight(drag.startHeight + dyLogical);
    setPagePreview({ width: pageSizePreviewRef.current?.width ?? pageWidth, height: nextH });
  };

  const handleHeightHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = heightDragRef.current;
    const preview = pageSizePreviewRef.current;
    heightDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (drag && preview) {
      updateCanvasData({ pageWidth: preview.width, pageHeight: preview.height });
    }
    setPagePreview(null);
  };

  const handleCornerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    widthDragRef.current = {
      startClientX: e.clientX,
      startWidth: pageWidth,
      startBoardWidthPx: rect.width || 1,
    };
    heightDragRef.current = {
      startClientY: e.clientY,
      startHeight: pageHeight,
      startBoardHeightPx: rect.height || 1,
    };
    setPagePreview({ width: pageWidth, height: pageHeight });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCornerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const wDrag = widthDragRef.current;
    const hDrag = heightDragRef.current;
    if (!wDrag || !hDrag) return;
    const wPerPx = wDrag.startWidth / wDrag.startBoardWidthPx;
    const hPerPx = hDrag.startHeight / hDrag.startBoardHeightPx;
    const nextW = clampPageWidth(wDrag.startWidth + (e.clientX - wDrag.startClientX) * wPerPx);
    const nextH = clampPageHeight(hDrag.startHeight + (e.clientY - hDrag.startClientY) * hPerPx);
    setPagePreview({ width: nextW, height: nextH });
  };

  const handleCornerPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const preview = pageSizePreviewRef.current;
    widthDragRef.current = null;
    heightDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (preview) updateCanvasData({ pageWidth: preview.width, pageHeight: preview.height });
    setPagePreview(null);
  };

  return (
    <div
      tabIndex={0}
      onPaste={(e) => void handlePaste(e)}
      className={
        isFullscreen
          ? "fixed inset-0 z-50 bg-stone-200 flex flex-col p-2 sm:p-4 outline-none"
          : "flex-1 flex flex-col min-h-0 outline-none"
      }
    >
      {/* Drawing Board Area (with Floating Collapsible Toolbar on the Paper) */}
      <div
        ref={viewportRef}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          const vp = viewportRef.current;
          if (!vp) return;
          const vpRect = vp.getBoundingClientRect();
          const anchorX = vp.scrollLeft + (e.clientX - vpRect.left);
          const anchorY = vp.scrollTop + (e.clientY - vpRect.top);
          const factor = e.deltaY < 0 ? 1.1 : 0.9;
          const nextZoom = Math.max(
            0.6,
            Math.min(3.0, +(zoom * factor).toFixed(3))
          );
          const ratio = nextZoom / zoom;
          setZoom(nextZoom);
          requestAnimationFrame(() => {
            if (!viewportRef.current) return;
            viewportRef.current.scrollLeft =
              anchorX * ratio - (e.clientX - vpRect.left);
            viewportRef.current.scrollTop =
              anchorY * ratio - (e.clientY - vpRect.top);
          });
        }}
        className={`flex-1 overflow-auto ${
          isFullscreen
            ? "rounded-2xl bg-stone-200"
            : "rounded-2xl border border-stone-200 bg-stone-200/60"
        } p-2 sm:p-4 relative`}
      >
        {/* Floating Collapsible Toolbar */}
        <div className="sticky top-1 left-0 z-30 mb-3 flex justify-center pointer-events-none">
          <div className="pointer-events-auto max-w-full">
          {toolbarCollapsed ? (
            <div className="inline-flex items-center gap-1.5 bg-white/95 backdrop-blur rounded-full border border-stone-200 px-2.5 py-1.5 shadow-lg">
              <span
                className="w-3.5 h-3.5 rounded-full border border-stone-300 shrink-0"
                style={{ backgroundColor: color }}
                title="Màu bút hiện tại"
              />
              <span className="text-[11px] font-medium text-stone-700 px-1">
                {tool === "pen"
                  ? "Bút"
                  : tool === "highlighter"
                  ? "Dạ quang"
                  : tool === "eraser"
                  ? "Tẩy"
                  : "Sửa ảnh"}
              </span>

              <div className="h-3.5 w-px bg-stone-200" />

              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))
                }
                className="p-1 rounded-full hover:bg-stone-100 text-stone-600 cursor-pointer"
                title="Thu nhỏ"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="text-[11px] font-medium text-stone-700 px-1 hover:text-amber-700 cursor-pointer"
                title="Đặt lại 100%"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))
                }
                className="p-1 rounded-full hover:bg-stone-100 text-stone-600 cursor-pointer"
                title="Phóng to"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>

              <div className="h-3.5 w-px bg-stone-200" />

              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                className="p-1 rounded-full hover:bg-stone-100 text-stone-700 cursor-pointer"
                title={isFullscreen ? "Thoát toàn màn hình" : "Toàn màn hình"}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setToolbarCollapsed(false)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-medium cursor-pointer"
                title="Mở rộng thanh công cụ"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Mở rộng</span>
              </button>
            </div>
          ) : (
            <div className="bg-white/95 backdrop-blur rounded-2xl border border-stone-200 px-2.5 sm:px-3 py-2 shadow-lg flex items-center justify-between flex-wrap gap-2">
        {/* Tools */}
        <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setTool("pen")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
              tool === "pen"
                ? "bg-white text-amber-800 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
            title="Bút viết"
          >
            <Pen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Bút</span>
          </button>

          <button
            type="button"
            onClick={() => setTool("highlighter")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
              tool === "highlighter"
                ? "bg-white text-amber-800 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
            title="Bút dạ quang"
          >
            <Highlighter className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Dạ quang</span>
          </button>

          <button
            type="button"
            onClick={() => setTool("eraser")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
              tool === "eraser"
                ? "bg-white text-amber-800 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
            title="Tẩy nét viết (không xoá ảnh)"
          >
            <Eraser className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Tẩy</span>
          </button>

          <button
            type="button"
            onClick={() => setTool("move")}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition ${
              tool === "move"
                ? "bg-white text-amber-800 shadow-xs"
                : "text-stone-600 hover:text-stone-900"
            }`}
            title="Di chuyển / Phóng to thu nhỏ ảnh đã dán"
          >
            <Move className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sửa ảnh</span>
          </button>
        </div>

        {/* Colors & Sizes */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setColor(c);
                  if (tool === "eraser" || tool === "move") setTool("pen");
                }}
                style={{ backgroundColor: c }}
                className={`w-5 h-5 rounded-full border cursor-pointer transition ${
                  color === c && tool !== "eraser"
                    ? "ring-2 ring-stone-900 ring-offset-1 scale-110"
                    : "border-stone-300"
                }`}
                title="Chọn màu bút"
              />
            ))}
          </div>

          <div className="h-4 w-px bg-stone-200 hidden sm:block" />

          <div className="flex items-center gap-1">
            {PEN_SIZES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSize(s)}
                className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer border ${
                  size === s
                    ? "border-amber-600 bg-amber-50"
                    : "border-transparent hover:bg-stone-100"
                }`}
                title={`Cỡ nét ${s}px`}
              >
                <span
                  className="rounded-full bg-stone-800 block"
                  style={{
                    width: Math.min(14, Math.max(3, s * 0.7)),
                    height: Math.min(14, Math.max(3, s * 0.7)),
                  }}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Paper Style, Image Upload, Undo/Redo, Export */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={canvasData.paperStyle}
            onChange={(e) =>
              updateCanvasData({ paperStyle: e.target.value as PaperStyle })
            }
            className="px-2 py-1.5 rounded-lg border border-stone-200 bg-white text-xs text-stone-700 cursor-pointer"
            title="Kiểu giấy"
          >
            {(Object.keys(PAPER_LABELS) as PaperStyle[]).map((st) => (
              <option key={st} value={st}>
                Giấy: {PAPER_LABELS[st]}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={uploadingImage}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-medium cursor-pointer"
            title="Chèn ảnh hoặc Ctrl+V dán ảnh lên bảng để viết đè lên"
          >
            {uploadingImage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ImagePlus className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Chèn ảnh</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addImageToCanvas(e.target.files);
            }}
          />

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
            title="Hoàn tác"
          >
            <Undo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 cursor-pointer"
            title="Làm lại"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void handleExportPng()}
            className="p-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 text-stone-700 cursor-pointer"
            title="Tải xuống ảnh PNG"
          >
            <Download className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-stone-200" />

          {/* Zoom Controls */}
          <div className="flex items-center gap-0.5 bg-stone-100 rounded-lg px-1 py-0.5">
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2)))
              }
              className="p-1 rounded hover:bg-white text-stone-600 cursor-pointer"
              title="Thu nhỏ trang giấy"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="text-[11px] font-medium text-stone-700 w-10 text-center hover:text-amber-700 cursor-pointer"
              title="Đặt lại 100%"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.min(2.4, +(z + 0.2).toFixed(2)))
              }
              className="p-1 rounded hover:bg-white text-stone-600 cursor-pointer"
              title="Phóng to trang giấy"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
              isFullscreen
                ? "bg-amber-700 border-amber-700 text-white"
                : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50"
            }`}
            title={
              isFullscreen
                ? "Thoát toàn màn hình (Esc)"
                : "Phóng to trang giấy toàn màn hình"
            }
          >
            {isFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setToolbarCollapsed(true)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-600 text-xs font-medium cursor-pointer"
            title="Thu gọn thanh công cụ"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Thu gọn</span>
          </button>
        </div>
            </div>
          )}
          </div>
        </div>

        {/* Paper Sheet */}
        <div
          ref={boardRef}
          onPointerMove={handleBoardPointerMove}
          onPointerUp={handleBoardPointerUp}
          style={{
            ...paperBackgroundStyle,
            width: `${zoom * 100}%`,
            maxWidth: `${Math.round(baseMaxWidth * zoom)}px`,
            aspectRatio: `${pageWidth} / ${pageHeight}`,
          }}
          className="relative mx-auto shrink-0 rounded-xl shadow-lg border border-stone-300 overflow-hidden select-none"
        >
          {/* Layer 1: Pasted / Uploaded Images (underneath strokes!) */}
          <div className="absolute inset-0">
            {canvasData.images.map((img) => {
              const isSelected = tool === "move" && selectedImageId === img.id;
              const preview = dragImagePreview?.id === img.id ? dragImagePreview : null;
              const renderX = preview?.x ?? img.x;
              const renderY = preview?.y ?? img.y;
              const renderW = preview?.width ?? img.width;
              const renderH = preview?.height ?? img.height;
              return (
                <div
                  key={img.id}
                  onPointerDown={(e) => {
                    if (tool !== "move") return;
                    e.stopPropagation();
                    setSelectedImageId(img.id);
                    const pt = toLogicalPoint(e.clientX, e.clientY);
                    dragStateRef.current = {
                      type: "move",
                      imageId: img.id,
                      startX: pt.x,
                      startY: pt.y,
                      origX: img.x,
                      origY: img.y,
                      origW: img.width,
                      origH: img.height,
                    };
                    setDragPreview({ id: img.id, x: img.x, y: img.y, width: img.width, height: img.height });
                  }}
                  style={{
                    left: `${(renderX / pageWidth) * 100}%`,
                    top: `${(renderY / pageHeight) * 100}%`,
                    width: `${(renderW / pageWidth) * 100}%`,
                    height: `${(renderH / pageHeight) * 100}%`,
                  }}
                  className={`absolute ${
                    tool === "move"
                      ? "cursor-move pointer-events-auto"
                      : "pointer-events-none"
                  } ${
                    isSelected
                      ? "ring-2 ring-amber-600 shadow-md"
                      : ""
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={img.url}
                    alt="Ảnh trên bảng vẽ"
                    draggable={false}
                    className="w-full h-full object-contain pointer-events-none"
                  />

                  {isSelected && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          updateCanvasData({
                            images: canvasData.images.filter(
                              (item) => item.id !== img.id
                            ),
                          });
                          setSelectedImageId(null);
                        }}
                        className="absolute -top-3 -right-3 w-6 h-6 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer z-20"
                        title="Xoá ảnh này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>

                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const pt = toLogicalPoint(e.clientX, e.clientY);
                          dragStateRef.current = {
                            type: "resize",
                            imageId: img.id,
                            startX: pt.x,
                            startY: pt.y,
                            origX: img.x,
                            origY: img.y,
                            origW: img.width,
                            origH: img.height,
                          };
                          setDragPreview({ id: img.id, x: img.x, y: img.y, width: img.width, height: img.height });
                        }}
                        className="absolute -bottom-2 -right-2 w-5 h-5 rounded-full bg-amber-700 border-2 border-white shadow cursor-nwse-resize z-20"
                        title="Kéo để đổi kích thước"
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Layer 2: Vector Handwriting & Highlighter Canvas (ALWAYS ON TOP of images!) */}
          <canvas
            ref={canvasRef}
            width={pageWidth}
            height={pageHeight}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className={`absolute inset-0 w-full h-full ${
              tool === "move"
                ? "pointer-events-none"
                : tool === "eraser"
                ? "cursor-cell touch-none"
                : "cursor-crosshair touch-none"
            }`}
          />

          {/* Drag handles to expand/shrink page width/height (Samsung Notes-like) */}
          <div
            onPointerDown={handleWidthHandlePointerDown}
            onPointerMove={handleWidthHandlePointerMove}
            onPointerUp={handleWidthHandlePointerUp}
            onPointerCancel={handleWidthHandlePointerUp}
            className="absolute top-0 right-0 h-full w-5 sm:w-4 cursor-ew-resize touch-none z-30 flex items-center justify-center group"
            title="Kéo để tăng/giảm độ rộng trang giấy"
            aria-label="Kéo để thay đổi độ rộng trang giấy"
          >
            <div className="h-16 w-1.5 rounded-full bg-amber-500/50 group-hover:bg-amber-600/80 group-active:bg-amber-700/90 shadow-sm" />
          </div>

          <div
            onPointerDown={handleHeightHandlePointerDown}
            onPointerMove={handleHeightHandlePointerMove}
            onPointerUp={handleHeightHandlePointerUp}
            onPointerCancel={handleHeightHandlePointerUp}
            className="absolute bottom-0 left-0 w-full h-5 sm:h-4 cursor-ns-resize touch-none z-30 flex items-center justify-center group"
            title="Kéo để tăng/giảm độ dài trang giấy"
            aria-label="Kéo để thay đổi độ dài trang giấy"
          >
            <div className="w-16 h-1.5 rounded-full bg-amber-500/50 group-hover:bg-amber-600/80 group-active:bg-amber-700/90 shadow-sm" />
          </div>

          <div
            onPointerDown={handleCornerPointerDown}
            onPointerMove={handleCornerPointerMove}
            onPointerUp={handleCornerPointerUp}
            onPointerCancel={handleCornerPointerUp}
            className="absolute bottom-0 right-0 w-7 h-7 sm:w-6 sm:h-6 cursor-nwse-resize touch-none z-40 flex items-end justify-end p-1"
            title="Kéo để tăng/giảm cả độ rộng và độ dài trang giấy"
            aria-label="Kéo để thay đổi cả độ rộng và độ dài trang giấy"
          >
            <div className="w-3.5 h-3.5 border-r-2 border-b-2 border-amber-600/70 rounded-br-[2px] bg-amber-100/40" />
          </div>

          <div className="absolute top-2 right-2 z-20 pointer-events-none rounded-full bg-white/85 border border-stone-200 px-2 py-0.5 text-[10px] text-stone-500 shadow-sm">
            {pageWidth} × {pageHeight}px
          </div>

          {canvasData.images.length === 0 && canvasData.strokes.length === 0 && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center p-6 text-center">
              <p className="text-xs sm:text-sm text-stone-400 max-w-xs">
                Viết trực tiếp bằng bút / chuột / ngón tay, hoặc bấm{" "}
                <strong className="text-stone-500">Chèn ảnh / Ctrl+V</strong> để
                dán ảnh bài học rồi viết ghi chú thẳng lên trên ảnh!
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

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

const LOGICAL_WIDTH = 1200;
const LOGICAL_HEIGHT = 1600;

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
  color: PaperColor
) {
  ctx.save();
  ctx.fillStyle = color === "warm" ? "#fffdf7" : "#ffffff";
  ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

  if (style === "lined") {
    ctx.strokeStyle = "#e7e5e4";
    ctx.lineWidth = 1;
    const step = 48;
    for (let y = step; y < LOGICAL_HEIGHT; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
  } else if (style === "grid") {
    ctx.strokeStyle = "#e7e5e4";
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = step; x < LOGICAL_WIDTH; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_HEIGHT);
      ctx.stroke();
    }
    for (let y = step; y < LOGICAL_HEIGHT; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_WIDTH, y);
      ctx.stroke();
    }
  } else if (style === "dotted") {
    ctx.fillStyle = "#d6d3d1";
    const step = 36;
    for (let x = step; x < LOGICAL_WIDTH; x += step) {
      for (let y = step; y < LOGICAL_HEIGHT; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

export default function DrawingNoteCanvas({
  note,
  onChange,
}: DrawingNoteCanvasProps) {
  const canvasData = note.canvasData;

  const [tool, setTool] = useState<DrawingTool>("pen");
  const [color, setColor] = useState("#1c1917");
  const [size, setSize] = useState(4);
  const [redoStack, setRedoStack] = useState<CanvasStroke[]>([]);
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

  // Drag / resize state for images in "move" mode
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

  const updateCanvasData = useCallback(
    (patch: Partial<CanvasData>) => {
      onChange({
        ...note,
        canvasData: {
          ...note.canvasData,
          ...patch,
        },
      });
    },
    [note, onChange]
  );

  // Redraw vector strokes canvas whenever strokes change
  const redrawStrokes = useCallback(
    (extraStroke?: CanvasStroke | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      for (const s of canvasData.strokes) {
        drawSmoothStroke(ctx, s);
      }
      if (extraStroke) {
        drawSmoothStroke(ctx, extraStroke);
      }
    },
    [canvasData.strokes]
  );

  useEffect(() => {
    redrawStrokes(activeStrokeRef.current);
  }, [redrawStrokes]);

  const toLogicalPoint = (clientX: number, clientY: number): CanvasPoint => {
    const el = boardRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * LOGICAL_WIDTH,
      y: ((clientY - rect.top) / rect.height) * LOGICAL_HEIGHT,
    };
  };

  const eraseNearPoint = (pt: CanvasPoint) => {
    const threshold = 24;
    const remaining = canvasData.strokes.filter((s) =>
      s.points.every(
        (p) => Math.hypot(p.x - pt.x, p.y - pt.y) > threshold
      )
    );
    if (remaining.length !== canvasData.strokes.length) {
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

    if (activeStrokeRef.current) {
      const finished = activeStrokeRef.current;
      activeStrokeRef.current = null;
      setRedoStack([]);
      updateCanvasData({
        strokes: [...canvasData.strokes, finished],
      });
    }
  };

  const handleUndo = () => {
    if (canvasData.strokes.length === 0) return;
    const last = canvasData.strokes[canvasData.strokes.length - 1];
    setRedoStack((prev) => [...prev, last]);
    updateCanvasData({
      strokes: canvasData.strokes.slice(0, -1),
    });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    updateCanvasData({
      strokes: [...canvasData.strokes, next],
    });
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
          ? Math.max(20, Math.min(LOGICAL_WIDTH - targetW - 20, anchor.x - targetW / 2))
          : 120 + i * 30;
        const posY = anchor
          ? Math.max(20, Math.min(LOGICAL_HEIGHT - targetH - 20, anchor.y - targetH / 2))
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
    out.width = LOGICAL_WIDTH;
    out.height = LOGICAL_HEIGHT;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    drawPaperBackground(ctx, canvasData.paperStyle, canvasData.paperColor);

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

  // Handle dragging/resizing images when in "move" mode
  const handleBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toLogicalPoint(e.clientX, e.clientY);
    lastPointerRef.current = pt;
    const drag = dragStateRef.current;
    if (!drag) return;
    const dx = pt.x - drag.startX;
    const dy = pt.y - drag.startY;

    updateCanvasData({
      images: canvasData.images.map((img) => {
        if (img.id !== drag.imageId) return img;
        if (drag.type === "move") {
          return {
            ...img,
            x: Math.max(0, Math.min(LOGICAL_WIDTH - img.width, drag.origX + dx)),
            y: Math.max(
              0,
              Math.min(LOGICAL_HEIGHT - img.height, drag.origY + dy)
            ),
          };
        }
        const ratio = drag.origH / drag.origW;
        const newW = Math.max(120, Math.min(LOGICAL_WIDTH - img.x, drag.origW + dx));
        return {
          ...img,
          width: newW,
          height: newW * ratio,
        };
      }),
    });
  };

  const handleBoardPointerUp = () => {
    dragStateRef.current = null;
  };

  // Paper CSS background pattern for crisp live display
  const paperBackgroundStyle: React.CSSProperties = {
    backgroundColor: canvasData.paperColor === "warm" ? "#fffdf7" : "#ffffff",
    backgroundImage:
      canvasData.paperStyle === "dotted"
        ? "radial-gradient(#d6d3d1 1.3px, transparent 1.3px)"
        : canvasData.paperStyle === "lined"
        ? "linear-gradient(to bottom, transparent 31px, #e7e5e4 32px)"
        : canvasData.paperStyle === "grid"
        ? "linear-gradient(to right, #e7e5e4 1px, transparent 1px), linear-gradient(to bottom, #e7e5e4 1px, transparent 1px)"
        : undefined,
    backgroundSize:
      canvasData.paperStyle === "dotted"
        ? "24px 24px"
        : canvasData.paperStyle === "lined"
        ? "100% 32px"
        : canvasData.paperStyle === "grid"
        ? "28px 28px"
        : undefined,
  };

  const baseMaxWidth = isFullscreen ? 980 : 820;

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
            disabled={canvasData.strokes.length === 0}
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
          }}
          className="relative mx-auto shrink-0 aspect-[3/4] rounded-xl shadow-lg border border-stone-300 overflow-hidden select-none"
        >
          {/* Layer 1: Pasted / Uploaded Images (underneath strokes!) */}
          <div className="absolute inset-0">
            {canvasData.images.map((img) => {
              const isSelected = tool === "move" && selectedImageId === img.id;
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
                  }}
                  style={{
                    left: `${(img.x / LOGICAL_WIDTH) * 100}%`,
                    top: `${(img.y / LOGICAL_HEIGHT) * 100}%`,
                    width: `${(img.width / LOGICAL_WIDTH) * 100}%`,
                    height: `${(img.height / LOGICAL_HEIGHT) * 100}%`,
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
            width={LOGICAL_WIDTH}
            height={LOGICAL_HEIGHT}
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

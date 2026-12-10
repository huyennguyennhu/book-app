export type StudyNoteMode = "text" | "canvas";
export type PaperStyle = "blank" | "lined" | "dotted" | "grid" | "checklist";
export type PaperColor = "white" | "warm";
export type DrawingTool = "pen" | "highlighter" | "eraser" | "move" | "select";

export interface NoteImageItem {
  id: string;
  url: string;
  caption?: string;
}

export interface CanvasPoint {
  x: number;
  y: number;
  pressure?: number;
}

export interface CanvasStroke {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  size: number;
  points: CanvasPoint[];
}

export interface CanvasImageItem {
  id: string;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasData {
  paperStyle: PaperStyle;
  paperColor: PaperColor;
  strokes: CanvasStroke[];
  images: CanvasImageItem[];
  /** Logical page width in px (default 1200). Allows widening the page like Samsung Notes. */
  pageWidth?: number;
  /** Logical page height in px (default 1600). */
  pageHeight?: number;
}

export interface NoteFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudyNote {
  id: string;
  title: string;
  folder: string;
  mode: StudyNoteMode;
  content: string;
  images: NoteImageItem[];
  canvasData: CanvasData;
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_CANVAS_DATA: CanvasData = {
  paperStyle: "dotted",
  paperColor: "warm",
  strokes: [],
  images: [],
  pageWidth: 1200,
  pageHeight: 1600,
};

export type HighlightColor = "yellow" | "green" | "blue" | "pink" | "purple";
export type NoteColor = "amber" | "sky" | "emerald" | "rose";

export interface NormalizedRect {
  /** Percentage 0..100 relative to page width */
  x: number;
  /** Percentage 0..100 relative to page height */
  y: number;
  /** Percentage 0..100 relative to page width */
  width: number;
  /** Percentage 0..100 relative to page height */
  height: number;
}

export interface Book {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  totalPages: number;
  currentPage: number;
  notebook?: string;
  storagePath?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Bookmark {
  id: string;
  bookId: string;
  pageNumber: number;
  title: string;
  note: string;
  color: NoteColor;
  createdAt: string;
  updatedAt: string;
}

export interface Highlight {
  id: string;
  bookId: string;
  pageNumber: number;
  text: string;
  note: string;
  color: HighlightColor;
  rects: NormalizedRect[];
  createdAt: string;
  updatedAt: string;
}

export interface PageNote {
  id: string;
  bookId: string;
  pageNumber: number;
  /** Percentage 0..100 relative to page width */
  x: number;
  /** Percentage 0..100 relative to page height */
  y: number;
  title: string;
  content: string;
  color: NoteColor;
  createdAt: string;
  updatedAt: string;
}

export interface BookAnnotationsExport {
  version: 1;
  exportedAt: string;
  bookTitle: string;
  currentPage: number;
  notebook?: string;
  bookmarks: Bookmark[];
  highlights: Highlight[];
  pageNotes: PageNote[];
}

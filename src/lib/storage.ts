import type { Book, Bookmark, Highlight, PageNote } from "@/types/book";
import { getSupabaseClient, isSupabaseConfigured } from "./supabase";
import {
  idbDelete,
  idbDeleteByBookId,
  idbGetAll,
  idbGetByBookId,
  idbGetById,
  idbPut,
} from "./idb";

export function getStorageMode(): "supabase" | "local" {
  return isSupabaseConfigured() ? "supabase" : "local";
}

function nowIso(): string {
  return new Date().toISOString();
}

export function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// ---------- Mappers for Supabase snake_case ----------
interface BookRow {
  id: string;
  title: string;
  file_name: string;
  file_size: number;
  total_pages: number;
  current_page: number;
  notebook?: string | null;
  storage_path: string | null;
  created_at: string;
  updated_at: string;
}

function mapBookRow(r: BookRow): Book {
  return {
    id: r.id,
    title: r.title,
    fileName: r.file_name,
    fileSize: r.file_size,
    totalPages: r.total_pages,
    currentPage: r.current_page,
    notebook: r.notebook ?? "",
    storagePath: r.storage_path ?? undefined,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface BookmarkRow {
  id: string;
  book_id: string;
  page_number: number;
  title: string;
  note: string;
  color: Bookmark["color"];
  created_at: string;
  updated_at: string;
}

function mapBookmarkRow(r: BookmarkRow): Bookmark {
  return {
    id: r.id,
    bookId: r.book_id,
    pageNumber: r.page_number,
    title: r.title,
    note: r.note,
    color: r.color,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface HighlightRow {
  id: string;
  book_id: string;
  page_number: number;
  text: string;
  note: string;
  color: Highlight["color"];
  rects: Highlight["rects"];
  created_at: string;
  updated_at: string;
}

function mapHighlightRow(r: HighlightRow): Highlight {
  return {
    id: r.id,
    bookId: r.book_id,
    pageNumber: r.page_number,
    text: r.text,
    note: r.note,
    color: r.color,
    rects: r.rects ?? [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface PageNoteRow {
  id: string;
  book_id: string;
  page_number: number;
  x: number;
  y: number;
  title: string;
  content: string;
  color: PageNote["color"];
  created_at: string;
  updated_at: string;
}

function mapPageNoteRow(r: PageNoteRow): PageNote {
  return {
    id: r.id,
    bookId: r.book_id,
    pageNumber: r.page_number,
    x: r.x,
    y: r.y,
    title: r.title,
    content: r.content,
    color: r.color,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

// ---------- Books ----------
export async function listBooks(): Promise<Book[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("books")
      .select("*")
      .order("updated_at", { ascending: false });
    if (error) throw error;
    return (data as BookRow[]).map(mapBookRow);
  }
  const books = await idbGetAll<Book>("books");
  return books.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getBook(id: string): Promise<Book | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("books")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapBookRow(data as BookRow) : null;
  }
  return (await idbGetById<Book>("books", id)) ?? null;
}

export async function uploadBook(
  file: File,
  title: string,
  totalPages: number
): Promise<Book> {
  const id = generateId();
  const now = nowIso();
  const sb = getSupabaseClient();

  if (sb) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${id}/${safeName}`;
    const { error: uploadError } = await sb.storage
      .from("books")
      .upload(storagePath, file, {
        contentType: file.type || "application/pdf",
        upsert: false,
      });
    if (uploadError) throw uploadError;

    const row: BookRow = {
      id,
      title,
      file_name: file.name,
      file_size: file.size,
      total_pages: totalPages,
      current_page: 1,
      storage_path: storagePath,
      created_at: now,
      updated_at: now,
    };
    const { error: dbError } = await sb.from("books").insert(row);
    if (dbError) {
      await sb.storage.from("books").remove([storagePath]);
      throw dbError;
    }
    return mapBookRow(row);
  }

  const buffer = await file.arrayBuffer();
  const book: Book = {
    id,
    title,
    fileName: file.name,
    fileSize: file.size,
    totalPages,
    currentPage: 1,
    createdAt: now,
    updatedAt: now,
  };
  await idbPut("book_files", { bookId: id, data: buffer });
  await idbPut("books", book);
  return book;
}

export async function getBookFileData(book: Book): Promise<Uint8Array> {
  const sb = getSupabaseClient();
  if (sb && book.storagePath) {
    const { data, error } = await sb.storage
      .from("books")
      .download(book.storagePath);
    if (error) throw error;
    const buffer = await data.arrayBuffer();
    return new Uint8Array(buffer);
  }
  const record = await idbGetById<{ bookId: string; data: ArrayBuffer }>(
    "book_files",
    book.id
  );
  if (!record) {
    throw new Error("Không tìm thấy dữ liệu file PDF trong bộ nhớ.");
  }
  return new Uint8Array(record.data);
}

export async function updateBookProgress(
  bookId: string,
  currentPage: number,
  totalPages?: number
): Promise<void> {
  const now = nowIso();
  const sb = getSupabaseClient();
  if (sb) {
    const patch: Record<string, unknown> = {
      current_page: currentPage,
      updated_at: now,
    };
    if (typeof totalPages === "number" && totalPages > 0) {
      patch.total_pages = totalPages;
    }
    const { error } = await sb.from("books").update(patch).eq("id", bookId);
    if (error) throw error;
    return;
  }

  const existing = await idbGetById<Book>("books", bookId);
  if (!existing) return;
  await idbPut<Book>("books", {
    ...existing,
    currentPage,
    totalPages: totalPages && totalPages > 0 ? totalPages : existing.totalPages,
    updatedAt: now,
  });
}

export async function updateBookNotebook(
  bookId: string,
  notebook: string
): Promise<void> {
  const now = nowIso();
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb
      .from("books")
      .update({ notebook, updated_at: now })
      .eq("id", bookId);
    if (error) throw error;
    return;
  }

  const existing = await idbGetById<Book>("books", bookId);
  if (!existing) return;
  await idbPut<Book>("books", {
    ...existing,
    notebook,
    updatedAt: now,
  });
}

export async function deleteBook(book: Book): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    if (book.storagePath) {
      await sb.storage.from("books").remove([book.storagePath]);
    }
    const { error } = await sb.from("books").delete().eq("id", book.id);
    if (error) throw error;
    return;
  }
  await idbDelete("books", book.id);
  await idbDelete("book_files", book.id);
  await idbDeleteByBookId("bookmarks", book.id);
  await idbDeleteByBookId("highlights", book.id);
  await idbDeleteByBookId("page_notes", book.id);
}

// ---------- Bookmarks ----------
export async function listBookmarks(bookId: string): Promise<Bookmark[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("bookmarks")
      .select("*")
      .eq("book_id", bookId)
      .order("page_number", { ascending: true });
    if (error) throw error;
    return (data as BookmarkRow[]).map(mapBookmarkRow);
  }
  const items = await idbGetByBookId<Bookmark>("bookmarks", bookId);
  return items.sort((a, b) => a.pageNumber - b.pageNumber);
}

export async function upsertBookmark(bookmark: Bookmark): Promise<Bookmark> {
  const updated: Bookmark = { ...bookmark, updatedAt: nowIso() };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("bookmarks").upsert({
      id: updated.id,
      book_id: updated.bookId,
      page_number: updated.pageNumber,
      title: updated.title,
      note: updated.note,
      color: updated.color,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    });
    if (error) throw error;
    return updated;
  }
  await idbPut("bookmarks", updated);
  return updated;
}

export async function deleteBookmark(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("bookmarks").delete().eq("id", id);
    if (error) throw error;
    return;
  }
  await idbDelete("bookmarks", id);
}

// ---------- Highlights ----------
export async function listHighlights(bookId: string): Promise<Highlight[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("highlights")
      .select("*")
      .eq("book_id", bookId)
      .order("page_number", { ascending: true });
    if (error) throw error;
    return (data as HighlightRow[]).map(mapHighlightRow);
  }
  const items = await idbGetByBookId<Highlight>("highlights", bookId);
  return items.sort((a, b) => a.pageNumber - b.pageNumber);
}

export async function upsertHighlight(
  highlight: Highlight
): Promise<Highlight> {
  const updated: Highlight = { ...highlight, updatedAt: nowIso() };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("highlights").upsert({
      id: updated.id,
      book_id: updated.bookId,
      page_number: updated.pageNumber,
      text: updated.text,
      note: updated.note,
      color: updated.color,
      rects: updated.rects,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    });
    if (error) throw error;
    return updated;
  }
  await idbPut("highlights", updated);
  return updated;
}

export async function deleteHighlight(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("highlights").delete().eq("id", id);
    if (error) throw error;
    return;
  }
  await idbDelete("highlights", id);
}

// ---------- Page Notes (exact x%, y% pinned notes) ----------
export async function listPageNotes(bookId: string): Promise<PageNote[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb
      .from("page_notes")
      .select("*")
      .eq("book_id", bookId)
      .order("page_number", { ascending: true });
    if (error) throw error;
    return (data as PageNoteRow[]).map(mapPageNoteRow);
  }
  const items = await idbGetByBookId<PageNote>("page_notes", bookId);
  return items.sort((a, b) => a.pageNumber - b.pageNumber);
}

export async function upsertPageNote(note: PageNote): Promise<PageNote> {
  const updated: PageNote = { ...note, updatedAt: nowIso() };
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("page_notes").upsert({
      id: updated.id,
      book_id: updated.bookId,
      page_number: updated.pageNumber,
      x: updated.x,
      y: updated.y,
      title: updated.title,
      content: updated.content,
      color: updated.color,
      created_at: updated.createdAt,
      updated_at: updated.updatedAt,
    });
    if (error) throw error;
    return updated;
  }
  await idbPut("page_notes", updated);
  return updated;
}

export async function deletePageNote(id: string): Promise<void> {
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("page_notes").delete().eq("id", id);
    if (error) throw error;
    return;
  }
  await idbDelete("page_notes", id);
}

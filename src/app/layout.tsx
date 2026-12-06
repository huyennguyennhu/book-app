import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Tủ Sách & Ghi Chú — Đọc PDF thông minh",
  description:
    "Đọc sách PDF, tự động lưu trang đang đọc, thẻ đánh dấu kèm ghi chú, highlight giải thích cụm từ và ghim note theo vị trí chính xác.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="vi"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#faf8f5] text-stone-900">
        {children}
      </body>
    </html>
  );
}

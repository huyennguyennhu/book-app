import { Suspense } from "react";
import PdfReader from "@/components/PdfReader";

async function ReaderLoader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PdfReader bookId={id} />;
}

export default function ReadBookPage({ params }: PageProps<"/read/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-stone-600 text-sm">
          Đang mở trình đọc sách...
        </div>
      }
    >
      <ReaderLoader params={params} />
    </Suspense>
  );
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, AlertCircle } from 'lucide-react';

interface ProtectedPdfViewerProps {
  fileUrl: string;
  zoom: number; // percentage, e.g. 100
}

export default function ProtectedPdfViewer({ fileUrl, zoom }: ProtectedPdfViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNumPages(0);
    setPdfDoc(null);

    (async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';

        let docSource: any = { url: fileUrl };
        if (fileUrl.startsWith('data:')) {
          const base64Part = fileUrl.split(',')[1] || '';
          const binaryString = atob(base64Part);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          docSource = { data: bytes };
        }

        const loadingTask = pdfjsLib.getDocument(docSource);
        const doc = await loadingTask.promise;
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoading(false);
      } catch (err: any) {
        if (cancelled) return;
        console.error('PDF load error:', err);
        if (fileUrl.startsWith('blob:') || err?.message?.includes('Unexpected server response (0)')) {
          setError('This file link expired after page refresh. Please re-upload it in Academic Manager Curriculum.');
        } else {
          setError(err?.message ? `Unable to render PDF: ${err.message}` : 'Unable to render PDF document.');
        }
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fileUrl]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-[#0052CC]" />
        <span className="text-xs font-semibold">Rendering document pages...</span>
      </div>
    );
  }

  if (error || !pdfDoc) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-rose-600 gap-2">
        <AlertCircle className="w-6 h-6" />
        <span className="text-xs font-semibold">{error || 'Document unavailable.'}</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full flex flex-col items-center gap-6 py-6 px-3 sm:px-6"
    >
      {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => (
        <PdfPageCard
          key={`${fileUrl}-${pageNum}`}
          pdfDoc={pdfDoc}
          pageNum={pageNum}
          totalPages={numPages}
          zoom={zoom}
        />
      ))}
    </div>
  );
}

function PdfPageCard({
  pdfDoc,
  pageNum,
  totalPages,
  zoom,
}: {
  pdfDoc: any;
  pageNum: number;
  totalPages: number;
  zoom: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: any = null;

    (async () => {
      try {
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled || !canvasRef.current) return;

        const baseScale = 1.35 * (zoom / 100);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale: baseScale });

        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        canvas.style.maxWidth = '100%';
        canvas.style.height = 'auto';

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        renderTask = page.render({
          canvasContext: context,
          viewport,
        });
        await renderTask.promise;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException') {
          console.error(`Page ${pageNum} render error:`, err);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask?.cancel) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, pageNum, zoom]);

  return (
    <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden max-w-full flex flex-col">
      <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-500">
        <span>Page {pageNum} of {totalPages}</span>
        <span className="text-[10px] text-slate-400">Protected View</span>
      </div>
      <div className="p-1 sm:p-2 bg-white flex justify-center overflow-x-auto">
        <canvas ref={canvasRef} className="block rounded-sm" />
      </div>
    </div>
  );
}

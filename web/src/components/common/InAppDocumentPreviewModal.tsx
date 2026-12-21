"use client";

import React, { useEffect, useMemo, useState } from 'react';
import JSZip from 'jszip';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileAudio,
  FileImage,
  FileSpreadsheet,
  FileText,
  Loader2,
  Presentation,
  X,
} from 'lucide-react';

export interface InAppDocumentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  fileUrl: string | null;
  fileName?: string;
  title?: string;
}

type PreviewKind = 'docx' | 'pptx' | 'pdf' | 'audio' | 'image' | 'text' | 'unsupported';

interface DocxTextRun {
  text: string;
  bold: boolean;
  italic: boolean;
  isBreak?: boolean;
}

interface DocxParagraphBlock {
  type: 'paragraph';
  style: 'title' | 'h1' | 'h2' | 'h3' | 'body';
  isListItem: boolean;
  runs: DocxTextRun[];
}

interface DocxTableBlock {
  type: 'table';
  rows: DocxParagraphBlock[][][];
}

type DocxBlock = DocxParagraphBlock | DocxTableBlock;

interface PptxSlide {
  slideNumber: number;
  title: string;
  lines: string[];
}

const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']);
const TEXT_EXTS = new Set(['txt', 'md', 'csv']);

function extractExtension(value?: string | null): string {
  if (!value) return '';
  const cleaned = value.split('#')[0].split('?')[0].trim().toLowerCase();
  const lastDot = cleaned.lastIndexOf('.');
  if (lastDot === -1 || lastDot === cleaned.length - 1) return '';
  return cleaned.slice(lastDot + 1);
}

function detectPreviewKind(fileUrl: string | null, fileName?: string): PreviewKind {
  if (!fileUrl) return 'unsupported';
  const lowerUrl = fileUrl.toLowerCase();

  if (lowerUrl.startsWith('data:audio/')) return 'audio';
  if (lowerUrl.startsWith('data:image/')) return 'image';
  if (lowerUrl.startsWith('data:application/pdf')) return 'pdf';
  if (lowerUrl.startsWith('data:text/')) return 'text';
  if (lowerUrl.includes('wordprocessingml.document')) return 'docx';
  if (lowerUrl.includes('presentationml.presentation')) return 'pptx';

  const ext = extractExtension(fileName) || extractExtension(fileUrl);
  if (ext === 'docx') return 'docx';
  if (ext === 'pptx') return 'pptx';
  if (ext === 'pdf') return 'pdf';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (TEXT_EXTS.has(ext)) return 'text';

  return 'unsupported';
}

function getAttr(el: Element, localName: string): string | null {
  for (let i = 0; i < el.attributes.length; i++) {
    const attr = el.attributes[i];
    if (attr.localName === localName || attr.name === localName || attr.name.endsWith(`:${localName}`)) {
      return attr.value;
    }
  }
  return null;
}

function findDirectChild(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName) return child;
  }
  return null;
}

function findDirectChildren(parent: Element, localName: string): Element[] {
  const result: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (child.localName === localName) result.push(child);
  }
  return result;
}

function isTruthyToggle(el: Element | null): boolean {
  if (!el) return false;
  const val = getAttr(el, 'val');
  if (val === null) return true;
  return val !== '0' && val.toLowerCase() !== 'false';
}

function parseDocxParagraph(pEl: Element): DocxParagraphBlock {
  let style: DocxParagraphBlock['style'] = 'body';
  let isListItem = false;

  const pPr = findDirectChild(pEl, 'pPr');
  if (pPr) {
    const pStyle = findDirectChild(pPr, 'pStyle');
    const styleVal = getAttr(pStyle ?? pPr, 'val')?.toLowerCase() ?? '';
    if (styleVal === 'title' || styleVal.includes('title')) {
      style = 'title';
    } else if (styleVal === 'heading1' || styleVal === 'heading 1' || styleVal === 'h1') {
      style = 'h1';
    } else if (styleVal === 'heading2' || styleVal === 'heading 2' || styleVal === 'h2') {
      style = 'h2';
    } else if (styleVal === 'heading3' || styleVal === 'heading 3' || styleVal === 'h3') {
      style = 'h3';
    }
    if (findDirectChild(pPr, 'numPr')) {
      isListItem = true;
    }
  }

  const runs: DocxTextRun[] = [];

  const collectRunsFromContainer = (container: Element) => {
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i];
      if (child.localName === 'hyperlink') {
        collectRunsFromContainer(child);
        continue;
      }
      if (child.localName !== 'r') continue;

      const rPr = findDirectChild(child, 'rPr');
      const bold = rPr ? isTruthyToggle(findDirectChild(rPr, 'b')) : false;
      const italic = rPr ? isTruthyToggle(findDirectChild(rPr, 'i')) : false;

      for (let j = 0; j < child.children.length; j++) {
        const node = child.children[j];
        if (node.localName === 't') {
          const text = node.textContent ?? '';
          if (text.length > 0) {
            runs.push({ text, bold, italic });
          }
        } else if (node.localName === 'br') {
          runs.push({ text: '\n', bold, italic, isBreak: true });
        } else if (node.localName === 'tab') {
          runs.push({ text: '    ', bold, italic });
        }
      }
    }
  };

  collectRunsFromContainer(pEl);

  return { type: 'paragraph', style, isListItem, runs };
}

function parseDocxXml(xmlString: string): DocxBlock[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('Could not parse DOCX XML content.');
  }

  const body = doc.getElementsByTagNameNS('*', 'body')[0] ?? doc.documentElement;
  const blocks: DocxBlock[] = [];

  for (let i = 0; i < body.children.length; i++) {
    const child = body.children[i];
    if (child.localName === 'p') {
      blocks.push(parseDocxParagraph(child));
    } else if (child.localName === 'tbl') {
      const trEls = findDirectChildren(child, 'tr');
      const rows: DocxParagraphBlock[][][] = trEls.map((trEl) => {
        const tcEls = findDirectChildren(trEl, 'tc');
        return tcEls.map((tcEl) => {
          const pEls = findDirectChildren(tcEl, 'p');
          return pEls.map(parseDocxParagraph);
        });
      });
      if (rows.length > 0) {
        blocks.push({ type: 'table', rows });
      }
    }
  }

  return blocks;
}

function parsePptxSlideXml(xmlString: string, slideNumber: number): PptxSlide {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error(`Could not parse Slide ${slideNumber} XML.`);
  }

  const spElements = Array.from(doc.getElementsByTagName('*')).filter(
    (el) => el.localName === 'sp'
  );

  let explicitTitle = '';
  const otherParagraphs: string[] = [];

  for (const sp of spElements) {
    const phElements = Array.from(sp.getElementsByTagName('*')).filter(
      (el) => el.localName === 'ph'
    );
    const phType = phElements.length > 0 ? (getAttr(phElements[0], 'type') ?? '').toLowerCase() : '';
    const isTitleShape = phType === 'title' || phType === 'ctrtitle';

    const pElements = Array.from(sp.getElementsByTagName('*')).filter(
      (el) => el.localName === 'p'
    );

    const shapeParagraphs: string[] = [];
    for (const pEl of pElements) {
      let line = '';
      const descendants = Array.from(pEl.getElementsByTagName('*'));
      for (const node of descendants) {
        if (node.localName === 't') {
          line += node.textContent ?? '';
        } else if (node.localName === 'br') {
          line += '\n';
        }
      }
      const trimmed = line.trim();
      if (trimmed) {
        shapeParagraphs.push(trimmed);
      }
    }

    if (shapeParagraphs.length === 0) continue;

    if (isTitleShape && !explicitTitle) {
      explicitTitle = shapeParagraphs.join(' ');
    } else {
      otherParagraphs.push(...shapeParagraphs);
    }
  }

  if (!explicitTitle && otherParagraphs.length > 0) {
    explicitTitle = otherParagraphs.shift() ?? '';
  }

  return {
    slideNumber,
    title: explicitTitle || `Slide ${slideNumber}`,
    lines: otherParagraphs,
  };
}

function renderRuns(runs: DocxTextRun[]) {
  if (runs.length === 0) return <span>&nbsp;</span>;
  return runs.map((run, idx) => {
    if (run.isBreak) {
      return <br key={idx} />;
    }
    const className = [
      run.bold ? 'font-bold text-[#0D1B3E]' : '',
      run.italic ? 'italic' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <span key={idx} className={className || undefined}>
        {run.text}
      </span>
    );
  });
}

function DocxParagraphView({ block }: { block: DocxParagraphBlock }) {
  const hasContent = block.runs.some((r) => r.text.trim().length > 0);
  if (!hasContent) {
    return <div className="h-3" />;
  }

  if (block.style === 'title') {
    return (
      <h1 className="text-2xl sm:text-3xl font-black text-[#0D1B3E] border-b-2 border-[#F59E0B] pb-2 mb-4">
        {renderRuns(block.runs)}
      </h1>
    );
  }
  if (block.style === 'h1') {
    return (
      <h2 className="text-xl sm:text-2xl font-extrabold text-[#0D1B3E] mt-5 mb-2">
        {renderRuns(block.runs)}
      </h2>
    );
  }
  if (block.style === 'h2') {
    return (
      <h3 className="text-lg sm:text-xl font-bold text-[#0D1B3E] mt-4 mb-1.5">
        {renderRuns(block.runs)}
      </h3>
    );
  }
  if (block.style === 'h3') {
    return (
      <h4 className="text-base font-bold text-[#0D1B3E] mt-3 mb-1">
        {renderRuns(block.runs)}
      </h4>
    );
  }

  if (block.isListItem) {
    return (
      <div className="flex items-start gap-2.5 pl-2 my-1 text-sm sm:text-base leading-relaxed text-[#0D1B3E]/90">
        <span className="mt-2 w-2 h-2 rounded-full bg-[#F59E0B] border border-[#0D1B3E] shrink-0" />
        <p className="whitespace-pre-wrap flex-1">{renderRuns(block.runs)}</p>
      </div>
    );
  }

  return (
    <p className="text-sm sm:text-base leading-relaxed text-[#0D1B3E]/90 whitespace-pre-wrap my-1.5">
      {renderRuns(block.runs)}
    </p>
  );
}

export function InAppDocumentPreviewModal({
  isOpen,
  onClose,
  fileUrl,
  fileName,
  title,
}: InAppDocumentPreviewModalProps) {
  const previewKind = useMemo(() => detectPreviewKind(fileUrl, fileName), [fileUrl, fileName]);
  const displayTitle = title || fileName || 'Document Preview';

  const currentKey = fileUrl ? `${previewKind}:${fileUrl}` : '';
  const isFetchKind = previewKind === 'docx' || previewKind === 'pptx' || previewKind === 'text';

  const [loadedKey, setLoadedKey] = useState<string>('');
  const [fetchError, setFetchError] = useState<{ key: string; message: string } | null>(null);
  const [imageErrorUrl, setImageErrorUrl] = useState<string | null>(null);
  const [docxBlocks, setDocxBlocks] = useState<DocxBlock[]>([]);
  const [pptxSlides, setPptxSlides] = useState<PptxSlide[]>([]);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [textContent, setTextContent] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (previewKind === 'pptx' && pptxSlides.length > 0) {
        if (e.key === 'ArrowRight') {
          setActiveSlideIndex((prev) => Math.min(prev + 1, pptxSlides.length - 1));
        } else if (e.key === 'ArrowLeft') {
          setActiveSlideIndex((prev) => Math.max(prev - 1, 0));
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, previewKind, pptxSlides.length]);

  useEffect(() => {
    if (!isOpen || !fileUrl || !isFetchKind) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    const loadDocument = async () => {
      try {
        const res = await fetch(fileUrl, { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`Failed to load file (HTTP ${res.status}).`);
        }

        if (previewKind === 'text') {
          const text = await res.text();
          if (!cancelled) {
            setTextContent(text);
            setFetchError(null);
            setLoadedKey(currentKey);
          }
          return;
        }

        const buf = await res.arrayBuffer();
        const zip = await JSZip.loadAsync(buf);

        if (previewKind === 'docx') {
          const docFile = zip.file('word/document.xml');
          if (!docFile) {
            throw new Error('Invalid DOCX archive: missing word/document.xml.');
          }
          const xml = await docFile.async('string');
          const blocks = parseDocxXml(xml);
          if (!cancelled) {
            setDocxBlocks(blocks);
            setFetchError(null);
            setLoadedKey(currentKey);
          }
        } else if (previewKind === 'pptx') {
          const slideEntries = Object.keys(zip.files)
            .map((path) => {
              const match = path.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
              return match ? { path, num: parseInt(match[1], 10) } : null;
            })
            .filter((entry): entry is { path: string; num: number } => entry !== null)
            .sort((a, b) => a.num - b.num);

          if (slideEntries.length === 0) {
            throw new Error('No slides found in this PPTX presentation.');
          }

          const slides: PptxSlide[] = [];
          for (const entry of slideEntries) {
            const xml = await zip.files[entry.path].async('string');
            slides.push(parsePptxSlideXml(xml, entry.num));
          }

          if (!cancelled) {
            setPptxSlides(slides);
            setActiveSlideIndex(0);
            setFetchError(null);
            setLoadedKey(currentKey);
          }
        }
      } catch (err: unknown) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to load or parse this document.';
        setFetchError({ key: currentKey, message });
        setLoadedKey(currentKey);
      }
    };

    loadDocument();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [isOpen, fileUrl, previewKind, isFetchKind, currentKey]);

  if (!isOpen) return null;

  const loading = Boolean(fileUrl && isFetchKind && loadedKey !== currentKey);
  const error =
    previewKind === 'unsupported' && fileUrl
      ? 'Preview is not supported for this file format. You can download it to view locally.'
      : previewKind === 'image' && fileUrl && imageErrorUrl === fileUrl
        ? 'Failed to load image preview.'
        : fetchError && fetchError.key === currentKey
          ? fetchError.message
          : null;

  const safeSlideIndex =
    pptxSlides.length > 0 ? Math.min(activeSlideIndex, pptxSlides.length - 1) : 0;
  const activeSlide = pptxSlides[safeSlideIndex];

  const renderHeaderIcon = () => {
    switch (previewKind) {
      case 'pptx':
        return <Presentation className="w-5 h-5 text-[#0D1B3E]" />;
      case 'audio':
        return <FileAudio className="w-5 h-5 text-[#0D1B3E]" />;
      case 'image':
        return <FileImage className="w-5 h-5 text-[#0D1B3E]" />;
      case 'text':
        return <FileSpreadsheet className="w-5 h-5 text-[#0D1B3E]" />;
      default:
        return <FileText className="w-5 h-5 text-[#0D1B3E]" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#0D1B3E]/70 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      {/* Modal Container */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={displayTitle}
        className="relative z-10 w-full max-w-5xl max-h-[92vh] flex flex-col bg-[#FFFDF5] border-2 border-[#0D1B3E] rounded-2xl shadow-[6px_6px_0px_#0D1B3E] overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-[#FEF9E7] border-b-2 border-[#0D1B3E] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#F59E0B] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0 shadow-[2px_2px_0px_#0D1B3E]">
              {renderHeaderIcon()}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-[#0D1B3E] truncate">
                {displayTitle}
              </h2>
              {fileName && title && fileName !== title && (
                <p className="text-xs font-medium text-[#0D1B3E]/70 truncate">
                  {fileName}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {fileUrl && (
              <a
                href={fileUrl}
                download={fileName || true}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] text-xs sm:text-sm font-bold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              title="Close (Esc)"
              className="p-1.5 sm:p-2 rounded-lg bg-[#FFFDF5] hover:bg-[#FEF9E7] text-[#0D1B3E] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#FFFDF5]">
          {!fileUrl ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <AlertCircle className="w-10 h-10 text-[#F59E0B] mb-3" />
              <p className="text-base font-bold text-[#0D1B3E]">No file URL provided</p>
              <p className="text-sm text-[#0D1B3E]/70 mt-1">
                Unable to preview because no document source was supplied.
              </p>
            </div>
          ) : loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <Loader2 className="w-9 h-9 text-[#F59E0B] animate-spin" />
              <p className="text-sm font-bold text-[#0D1B3E]">Loading document preview...</p>
            </div>
          ) : error ? (
            <div className="max-w-lg mx-auto my-10 p-6 rounded-xl bg-[#FEF9E7] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] text-center">
              <AlertCircle className="w-10 h-10 text-[#D97706] mx-auto mb-3" />
              <h3 className="text-base font-extrabold text-[#0D1B3E]">
                Unable to Preview File
              </h3>
              <p className="text-sm text-[#0D1B3E]/80 mt-1.5 break-words">{error}</p>
              {fileUrl && (
                <a
                  href={fileUrl}
                  download={fileName || true}
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] text-[#0D1B3E] text-sm font-bold border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] transition-all"
                >
                  <Download className="w-4 h-4" />
                  Download File Instead
                </a>
              )}
            </div>
          ) : previewKind === 'pdf' ? (
            <iframe
              src={fileUrl}
              className="w-full h-[70vh] rounded-xl border-2 border-[#0D1B3E] bg-white"
              title={displayTitle}
            />
          ) : previewKind === 'audio' ? (
            <div className="max-w-xl mx-auto my-10 p-6 rounded-2xl bg-[#FEF9E7] border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E]">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-11 h-11 rounded-xl bg-[#F59E0B] border-2 border-[#0D1B3E] flex items-center justify-center shrink-0">
                  <FileAudio className="w-6 h-6 text-[#0D1B3E]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#0D1B3E] truncate">
                    {displayTitle}
                  </p>
                  <p className="text-xs font-semibold text-[#0D1B3E]/70">
                    In-App Audio Player
                  </p>
                </div>
              </div>
              <audio controls autoPlay src={fileUrl} className="w-full" />
            </div>
          ) : previewKind === 'image' ? (
            <div className="flex items-center justify-center min-h-[40vh] p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl}
                alt={displayTitle}
                onError={() => setImageErrorUrl(fileUrl)}
                className="max-h-[70vh] max-w-full object-contain rounded-xl border-2 border-[#0D1B3E] shadow-[4px_4px_0px_#0D1B3E] bg-white"
              />
            </div>
          ) : previewKind === 'text' ? (
            <div className="rounded-xl border-2 border-[#0D1B3E] bg-white p-4 sm:p-6 shadow-[4px_4px_0px_#0D1B3E] overflow-x-auto">
              <pre className="whitespace-pre-wrap break-words font-mono text-xs sm:text-sm leading-relaxed text-[#0D1B3E]">
                {textContent || '(Empty file)'}
              </pre>
            </div>
          ) : previewKind === 'docx' ? (
            <div className="max-w-3xl mx-auto rounded-xl border-2 border-[#0D1B3E] bg-white p-5 sm:p-8 shadow-[4px_4px_0px_#0D1B3E]">
              {docxBlocks.length === 0 ? (
                <p className="text-sm text-[#0D1B3E]/70 text-center py-8">
                  This document appears to have no readable text content.
                </p>
              ) : (
                docxBlocks.map((block, idx) => {
                  if (block.type === 'paragraph') {
                    return <DocxParagraphView key={idx} block={block} />;
                  }
                  return (
                    <div
                      key={idx}
                      className="my-4 overflow-x-auto rounded-lg border-2 border-[#0D1B3E]"
                    >
                      <table className="w-full border-collapse text-left text-xs sm:text-sm">
                        <tbody>
                          {block.rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              className={
                                rIdx === 0
                                  ? 'bg-[#FEF9E7] font-bold border-b-2 border-[#0D1B3E]'
                                  : 'border-b border-[#0D1B3E]/25 last:border-b-0'
                              }
                            >
                              {row.map((cellParagraphs, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="px-3 py-2 align-top border-r border-[#0D1B3E]/25 last:border-r-0 text-[#0D1B3E]"
                                >
                                  {cellParagraphs.map((cp, pIdx) => (
                                    <div key={pIdx} className="whitespace-pre-wrap">
                                      {renderRuns(cp.runs)}
                                    </div>
                                  ))}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })
              )}
            </div>
          ) : previewKind === 'pptx' && activeSlide ? (
            <div className="max-w-4xl mx-auto flex flex-col gap-4">
              {/* Slide Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FEF9E7] border-2 border-[#0D1B3E] rounded-xl px-4 py-2.5 shadow-[3px_3px_0px_#0D1B3E]">
                <span className="text-xs sm:text-sm font-extrabold text-[#0D1B3E]">
                  Slide {safeSlideIndex + 1} / {pptxSlides.length}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeSlideIndex === 0}
                    onClick={() => setActiveSlideIndex((i) => Math.max(i - 1, 0))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FFFDF5] hover:bg-[#F59E0B] disabled:opacity-40 disabled:hover:bg-[#FFFDF5] text-[#0D1B3E] text-xs font-bold border-2 border-[#0D1B3E] transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={safeSlideIndex === pptxSlides.length - 1}
                    onClick={() =>
                      setActiveSlideIndex((i) => Math.min(i + 1, pptxSlides.length - 1))
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F59E0B] hover:bg-[#D97706] disabled:opacity-40 disabled:hover:bg-[#F59E0B] text-[#0D1B3E] text-xs font-bold border-2 border-[#0D1B3E] transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 16:9 Slide Card */}
              <div className="w-full sm:aspect-video min-h-[280px] rounded-2xl border-2 border-[#0D1B3E] bg-white shadow-[5px_5px_0px_#0D1B3E] p-6 sm:p-10 flex flex-col justify-between overflow-y-auto">
                <div>
                  <div className="inline-block px-2.5 py-0.5 mb-3 rounded-md bg-[#FEF9E7] border border-[#0D1B3E] text-[11px] font-extrabold text-[#0D1B3E] uppercase tracking-wide">
                    Slide {activeSlide.slideNumber}
                  </div>
                  <h3 className="text-xl sm:text-3xl font-black text-[#0D1B3E] border-b-2 border-[#F59E0B] pb-3 mb-5">
                    {activeSlide.title}
                  </h3>

                  {activeSlide.lines.length > 0 ? (
                    <ul className="space-y-2.5">
                      {activeSlide.lines.map((line, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-3 text-sm sm:text-lg text-[#0D1B3E]/90 leading-relaxed"
                        >
                          <span className="mt-2 w-2.5 h-2.5 rounded-full bg-[#F59E0B] border border-[#0D1B3E] shrink-0" />
                          <span className="whitespace-pre-wrap">{line}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-[#0D1B3E]/60 italic">
                      No additional body text on this slide.
                    </p>
                  )}
                </div>

                <div className="pt-4 mt-4 border-t border-[#0D1B3E]/15 flex items-center justify-between text-[11px] font-semibold text-[#0D1B3E]/50">
                  <span className="truncate">{displayTitle}</span>
                  <span>
                    {safeSlideIndex + 1} / {pptxSlides.length}
                  </span>
                </div>
              </div>

              {/* Clickable Slide Number Pills */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {pptxSlides.map((slide, idx) => {
                  const isActive = idx === safeSlideIndex;
                  return (
                    <button
                      key={slide.slideNumber}
                      type="button"
                      onClick={() => setActiveSlideIndex(idx)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border-2 border-[#0D1B3E] shrink-0 transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#F59E0B] text-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E]'
                          : 'bg-[#FFFDF5] hover:bg-[#FEF9E7] text-[#0D1B3E]/80'
                      }`}
                    >
                      {slide.slideNumber}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export default InAppDocumentPreviewModal;

export type UploadValidationResult =
  | { ok: true; detectedType: string }
  | { ok: false; status: number; message: string };

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_OVERALL_BYTES = 25 * 1024 * 1024;

const DANGEROUS_EXTENSIONS = new Set([
  '.html',
  '.htm',
  '.svg',
  '.js',
  '.mjs',
  '.exe',
  '.sh',
  '.bat',
  '.php',
  '.ps1',
]);

interface DetectedSignature {
  mime: string;
  category: 'image' | 'document' | 'audio' | 'video';
  allowedExtensions: readonly string[];
}

function startsWithBytes(bytes: Uint8Array, pattern: readonly number[], offset = 0): boolean {
  if (bytes.length < offset + pattern.length) {
    return false;
  }
  for (let i = 0; i < pattern.length; i += 1) {
    if (bytes[offset + i] !== pattern[i]) {
      return false;
    }
  }
  return true;
}

function startsWithAscii(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) {
    return false;
  }
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) {
      return false;
    }
  }
  return true;
}

function detectMagicSignature(bytes: Uint8Array): DetectedSignature | null {
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mime: 'image/png', category: 'image', allowedExtensions: ['.png'] };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { mime: 'image/jpeg', category: 'image', allowedExtensions: ['.jpg', '.jpeg'] };
  }

  // GIF: GIF87a / GIF89a
  if (startsWithAscii(bytes, 'GIF87a') || startsWithAscii(bytes, 'GIF89a')) {
    return { mime: 'image/gif', category: 'image', allowedExtensions: ['.gif'] };
  }

  // RIFF container: WEBP or WAVE
  if (startsWithAscii(bytes, 'RIFF', 0) && bytes.length >= 12) {
    if (startsWithAscii(bytes, 'WEBP', 8)) {
      return { mime: 'image/webp', category: 'image', allowedExtensions: ['.webp'] };
    }
    if (startsWithAscii(bytes, 'WAVE', 8)) {
      return { mime: 'audio/wav', category: 'audio', allowedExtensions: ['.wav'] };
    }
  }

  // PDF: %PDF-
  if (startsWithAscii(bytes, '%PDF-')) {
    return { mime: 'application/pdf', category: 'document', allowedExtensions: ['.pdf'] };
  }

  // MP3: ID3 or MPEG frame sync (FF FB / FF F3 / FF F2)
  if (
    startsWithAscii(bytes, 'ID3') ||
    startsWithBytes(bytes, [0xff, 0xfb]) ||
    startsWithBytes(bytes, [0xff, 0xf3]) ||
    startsWithBytes(bytes, [0xff, 0xf2])
  ) {
    return { mime: 'audio/mpeg', category: 'audio', allowedExtensions: ['.mp3'] };
  }

  // OGG: OggS
  if (startsWithAscii(bytes, 'OggS')) {
    return { mime: 'audio/ogg', category: 'audio', allowedExtensions: ['.ogg', '.oga', '.ogv'] };
  }

  // WebM / Matroska: 1A 45 DF A3
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { mime: 'video/webm', category: 'video', allowedExtensions: ['.webm', '.mkv'] };
  }

  // MP4 / M4A: ....ftyp at offset 4
  if (startsWithAscii(bytes, 'ftyp', 4)) {
    const isM4a = startsWithAscii(bytes, 'M4A ', 8);
    return {
      mime: isM4a ? 'audio/mp4' : 'video/mp4',
      category: isM4a ? 'audio' : 'video',
      allowedExtensions: isM4a ? ['.m4a', '.mp4'] : ['.mp4', '.m4v', '.m4a', '.mov'],
    };
  }

  return null;
}

function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim().toLowerCase();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return '';
  }
  return trimmed.slice(lastDot);
}

function isMimeCompatible(declaredMime: string | undefined, detected: DetectedSignature): boolean {
  if (!declaredMime) {
    return true;
  }
  const normalized = declaredMime.split(';')[0].trim().toLowerCase();
  if (!normalized || normalized === 'application/octet-stream') {
    return true;
  }

  const [major] = normalized.split('/');
  if (detected.category === 'image') {
    return major === 'image' && normalized !== 'image/svg+xml';
  }
  if (detected.category === 'document') {
    return normalized === 'application/pdf' || normalized === 'application/x-pdf';
  }
  // Audio and video containers (e.g. mp4, ogg, webm) can validly be declared as audio/* or video/*
  return major === 'audio' || major === 'video';
}

/**
 * Validates an uploaded file's size, extension, magic-byte signature, and MIME consistency.
 */
export function validateUploadedFile(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  declaredMime?: string
): UploadValidationResult {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);

  if (bytes.byteLength === 0) {
    return { ok: false, status: 400, message: 'Uploaded file is empty' };
  }

  if (bytes.byteLength > MAX_OVERALL_BYTES) {
    return {
      ok: false,
      status: 413,
      message: 'File exceeds maximum allowed size of 25MB',
    };
  }

  const ext = getFileExtension(fileName);
  if (ext && DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      status: 415,
      message: `Unsupported media type: dangerous file extension ${ext} is not allowed`,
    };
  }

  const detected = detectMagicSignature(bytes);
  if (!detected) {
    return {
      ok: false,
      status: 415,
      message: 'Unsupported media type: file signature does not match an allowed format',
    };
  }

  if (detected.category === 'image' && bytes.byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      message: 'Image exceeds maximum allowed size of 10MB',
    };
  }

  if (ext && !detected.allowedExtensions.includes(ext)) {
    return {
      ok: false,
      status: 415,
      message: `Unsupported media type: file extension ${ext} conflicts with detected type ${detected.mime}`,
    };
  }

  if (!isMimeCompatible(declaredMime, detected)) {
    return {
      ok: false,
      status: 415,
      message: `Unsupported media type: declared MIME type ${declaredMime} conflicts with detected type ${detected.mime}`,
    };
  }

  return { ok: true, detectedType: detected.mime };
}

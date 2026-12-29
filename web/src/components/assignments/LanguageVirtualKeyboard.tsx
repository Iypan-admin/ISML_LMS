"use client";

import React from "react";

const LANGUAGE_KEYBOARDS: Record<string, string[]> = {
  German: ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü", "€", "„", "“"],
  Spanish: ["á", "é", "í", "ó", "ú", "ü", "ñ", "Ñ", "¿", "¡"],
  French: ["é", "è", "ê", "ë", "à", "â", "ç", "ù", "û", "ü", "ô", "î", "ï", "œ", "«", "»"],
  Japanese: [
    "あ", "い", "う", "え", "お", "か", "き", "く", "け", "こ",
    "さ", "し", "す", "せ", "そ", "た", "ち", "つ", "て", "と",
    "な", "に", "ぬ", "ね", "の", "は", "ひ", "ふ", "へ", "ほ",
    "ま", "み", "む", "め", "も", "や", "ゆ", "よ", "ら", "り",
    "る", "れ", "ろ", "わ", "を", "ん", "ー",
  ],
  Korean: [
    "ㄱ", "ㄴ", "ㄷ", "ㄹ", "ㅁ", "ㅂ", "ㅅ", "ㅇ", "ㅈ", "ㅊ",
    "ㅋ", "ㅌ", "ㅍ", "ㅎ", "ㅏ", "ㅑ", "ㅓ", "ㅕ", "ㅗ", "ㅛ",
    "ㅜ", "ㅠ", "ㅡ", "ㅣ",
  ],
};

export function normalizeKeyboardLanguage(raw?: string): string {
  const lower = String(raw || "").toLowerCase();
  if (lower.includes("german") || lower.includes("deutsch")) return "German";
  if (lower.includes("spanish") || lower.includes("español")) return "Spanish";
  if (lower.includes("japanese") || lower.includes("nihongo")) return "Japanese";
  if (lower.includes("korean") || lower.includes("hangul")) return "Korean";
  return "French";
}

interface LanguageVirtualKeyboardProps {
  language: string;
  isOpen: boolean;
  onToggle: () => void;
  onInsertChar: (char: string) => void;
}

export default function LanguageVirtualKeyboard({
  language,
  isOpen,
  onToggle,
  onInsertChar,
}: LanguageVirtualKeyboardProps) {
  const normalizedLang = normalizeKeyboardLanguage(language);
  const chars = LANGUAGE_KEYBOARDS[normalizedLang] || LANGUAGE_KEYBOARDS.French;

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onToggle}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#0D1B3E] shadow-[2px_2px_0px_#0D1B3E] text-xs font-extrabold text-[#0D1B3E] transition-colors cursor-pointer"
      >
        <span>⌨️ Virtual Keyboard ({normalizedLang})</span>
      </button>

      {isOpen && (
        <div className="p-3 rounded-xl bg-[#FFFDF5] border-2 border-[#0D1B3E] shadow-[3px_3px_0px_#0D1B3E] flex flex-wrap gap-1.5">
          {chars.map((char) => (
            <button
              key={char}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onInsertChar(char)}
              className="min-w-[34px] h-9 px-2 rounded-lg bg-[#FEF9E7] hover:bg-[#F59E0B] border-2 border-[#0D1B3E] text-sm font-bold text-[#0D1B3E] shadow-[1px_1px_0px_#0D1B3E] active:translate-y-[1px] transition-colors cursor-pointer"
            >
              {char}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

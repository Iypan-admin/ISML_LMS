"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, CornerDownLeft, Delete, Keyboard, ArrowUp } from "lucide-react";

export type KeyboardLanguage =
  | "French"
  | "German"
  | "Spanish"
  | "Japanese"
  | "Korean";

const LANGUAGES: KeyboardLanguage[] = [
  "French",
  "German",
  "Spanish",
  "Japanese",
  "Korean",
];

interface VirtualLanguageKeyboardProps {
  onInsert: (text: string) => void;
  onBackspace: () => void;
  courseLanguage?: string;
}

const LANGUAGE_KEYS: Record<
  KeyboardLanguage,
  {
    hasShift: boolean;
    rows: string[][];
    shiftRows?: string[][];
  }
> = {
  French: {
    hasShift: true,
    rows: [
      ["é", "è", "ê", "ë", "à", "â", "ç", "ù"],
      ["û", "ü", "ô", "î", "ï", "œ", "æ", "€"],
      ["«", "»", "’", "-", "'", ",", "."],
    ],
    shiftRows: [
      ["É", "È", "Ê", "Ë", "À", "Â", "Ç", "Ù"],
      ["Û", "Ü", "Ô", "Î", "Ï", "Œ", "Æ", "€"],
      ["«", "»", "’", "-", "'", "?", "!"],
    ],
  },
  German: {
    hasShift: true,
    rows: [
      ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"],
      ["„", "“", "‚", "‘", "€", "§", "°"],
      ["-", "'", ",", ".", "!", "?"],
    ],
    shiftRows: [
      ["Ä", "Ö", "Ü", "ẞ", "ä", "ö", "ü"],
      ["„", "“", "‚", "‘", "€", "§", "°"],
      ["—", "\"", ";", ":", "!", "?"],
    ],
  },
  Spanish: {
    hasShift: true,
    rows: [
      ["á", "é", "í", "ó", "ú", "ü", "ñ"],
      ["¿", "¡", "«", "»", "€", "-", "'"],
      [",", ".", "!", "?", ":", ";"],
    ],
    shiftRows: [
      ["Á", "É", "Í", "Ó", "Ú", "Ü", "Ñ"],
      ["¿", "¡", "«", "»", "€", "—", "\""],
      [",", ".", "!", "?", ":", ";"],
    ],
  },
  Japanese: {
    hasShift: false,
    rows: [
      ["あ", "い", "う", "え", "お", "か", "き", "く", "け", "こ"],
      ["さ", "し", "す", "せ", "そ", "た", "ち", "つ", "て", "と"],
      ["な", "に", "ぬ", "ね", "の", "は", "ひ", "ふ", "へ", "ほ"],
      ["ま", "み", "む", "め", "も", "や", "ゆ", "よ", "ら", "り"],
      ["る", "れ", "ろ", "わ", "を", "ん", "っ", "ゃ", "ゅ", "ょ"],
      ["が", "ぎ", "ぐ", "げ", "ご", "ざ", "じ", "ず", "ぜ", "ぞ"],
      ["だ", "ぢ", "づ", "で", "ど", "ば", "び", "ぶ", "べ", "ぼ"],
      ["ぱ", "ぴ", "ぷ", "ぺ", "ぽ", "ー", "、", "。", "「", "」"],
    ],
  },
  Korean: {
    hasShift: false,
    rows: [
      ["ㅂ", "ㅈ", "ㄷ", "ㄱ", "ㅅ", "ㅛ", "ㅕ", "ㅑ", "ㅐ", "ㅔ"],
      ["ㅁ", "ㄴ", "ㅇ", "ㄹ", "ㅎ", "ㅗ", "ㅓ", "ㅏ", "ㅣ"],
      ["ㅋ", "ㅌ", "ㅊ", "ㅍ", "ㅠ", "ㅜ", "ㅡ"],
      ["ㅃ", "ㅉ", "ㄸ", "ㄲ", "ㅆ", "ㅒ", "ㅖ", "ㅘ", "ㅙ", "ㅚ"],
      ["ㅝ", "ㅞ", "ㅟ", "ㅢ", ",", ".", "!", "?"],
    ],
  },
};

function detectLanguage(courseLanguage?: string): KeyboardLanguage {
  if (!courseLanguage) return "French";
  const normalized = courseLanguage.trim().toLowerCase();
  const match = LANGUAGES.find((lang) => normalized.includes(lang.toLowerCase()));
  return match ?? "French";
}

export default function VirtualLanguageKeyboard({
  onInsert,
  onBackspace,
  courseLanguage,
}: VirtualLanguageKeyboardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedLang, setSelectedLang] = useState<KeyboardLanguage>(() =>
    detectLanguage(courseLanguage)
  );
  const [shiftActive, setShiftActive] = useState(false);

  useEffect(() => {
    if (courseLanguage) {
      setSelectedLang(detectLanguage(courseLanguage));
      setShiftActive(false);
    }
  }, [courseLanguage]);

  const activeConfig = useMemo(() => LANGUAGE_KEYS[selectedLang], [selectedLang]);
  const rows =
    activeConfig.hasShift && shiftActive && activeConfig.shiftRows
      ? activeConfig.shiftRows
      : activeConfig.rows;

  return (
    <div className="mt-3 rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-2.5 sm:p-3">
      {/* Collapsible Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex min-h-[38px] touch-manipulation items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-indigo-900 shadow-sm ring-1 ring-indigo-200/80 transition hover:bg-indigo-50"
          aria-expanded={isOpen}
        >
          <Keyboard className="h-4 w-4 text-indigo-600" />
          <span>Virtual Keyboard</span>
          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
            {selectedLang}
          </span>
          {isOpen ? (
            <ChevronUp className="h-3.5 w-3.5 text-indigo-500" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-indigo-500" />
          )}
        </button>

        {isOpen && (
          <span className="hidden text-[11px] font-medium text-slate-500 sm:inline">
            Tap any key to insert into your Writing answer
          </span>
        )}
      </div>

      {isOpen && (
        <div className="mt-3 space-y-2.5">
          {/* Language Selector Pills */}
          <div className="flex flex-wrap gap-1.5">
            {LANGUAGES.map((lang) => {
              const active = lang === selectedLang;
              return (
                <button
                  key={lang}
                  type="button"
                  onClick={() => {
                    setSelectedLang(lang);
                    setShiftActive(false);
                  }}
                  className={`min-h-[34px] touch-manipulation rounded-full px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? "bg-indigo-600 text-white shadow-sm"
                      : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-indigo-50 hover:text-indigo-800"
                  }`}
                >
                  {lang}
                </button>
              );
            })}
          </div>

          {/* Key Rows */}
          <div className="space-y-1.5">
            {rows.map((row, rowIdx) => (
              <div key={`${selectedLang}-row-${rowIdx}`} className="flex flex-wrap gap-1 sm:gap-1.5">
                {row.map((char, charIdx) => (
                  <button
                    key={`${selectedLang}-${rowIdx}-${charIdx}-${char}`}
                    type="button"
                    onClick={() => onInsert(char)}
                    className="min-h-[38px] min-w-[34px] flex-1 touch-manipulation rounded-lg border border-slate-200/90 bg-white px-2 py-1.5 text-sm font-medium text-slate-800 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50/70 active:scale-95 sm:flex-initial sm:min-w-[40px]"
                  >
                    {char}
                  </button>
                ))}
              </div>
            ))}
          </div>

          {/* Control Row: Shift, Space, Backspace, Enter */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {activeConfig.hasShift && (
              <button
                type="button"
                onClick={() => setShiftActive((prev) => !prev)}
                className={`inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold shadow-sm transition active:scale-95 ${
                  shiftActive
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-slate-200 bg-amber-50/80 text-amber-900 hover:bg-amber-100/80"
                }`}
                aria-pressed={shiftActive}
              >
                <ArrowUp className="h-3.5 w-3.5" />
                <span>Shift</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onInsert(" ")}
              className="min-h-[38px] flex-1 touch-manipulation rounded-lg border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-indigo-300 hover:bg-indigo-50/70 active:scale-95"
            >
              Space
            </button>

            <button
              type="button"
              onClick={onBackspace}
              className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/80 px-3 py-1.5 text-xs font-semibold text-rose-800 shadow-sm transition hover:bg-rose-100 active:scale-95"
            >
              <Delete className="h-3.5 w-3.5" />
              <span>Backspace</span>
            </button>

            <button
              type="button"
              onClick={() => onInsert("\n")}
              className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-1.5 text-xs font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100 active:scale-95"
            >
              <CornerDownLeft className="h-3.5 w-3.5" />
              <span>Enter</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

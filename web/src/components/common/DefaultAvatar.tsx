import React from "react";

interface DefaultAvatarProps {
  gender?: string | null;
  className?: string;
}

export function DefaultAvatar({ gender, className = "w-full h-full" }: DefaultAvatarProps) {
  const g = String(gender || "").trim().toUpperCase();
  const isMale = g === "MALE";
  const isFemale = g === "FEMALE";

  if (isMale) {
    return (
      <svg viewBox="0 0 120 120" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="120" height="120" rx="60" fill="#E0E7FF" />
        <circle cx="60" cy="46" r="20" fill="#6366F1" />
        <path
          d="M40 42C40 30 49 23 60 23C71 23 80 30 80 42C75 37 68 35 60 35C52 35 45 37 40 42Z"
          fill="#312E81"
        />
        <path
          d="M24 106C24 85.0132 40.1177 68 60 68C79.8823 68 96 85.0132 96 106V120H24V106Z"
          fill="#4F46E5"
        />
      </svg>
    );
  }

  if (isFemale) {
    return (
      <svg viewBox="0 0 120 120" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect width="120" height="120" rx="60" fill="#FCE7F3" />
        <path
          d="M34 54C34 33 45 22 60 22C75 22 86 33 86 54V70C86 73 82 74 79 72V50C79 40 71 34 60 34C49 34 41 40 41 50V72C38 74 34 73 34 70V54Z"
          fill="#831843"
        />
        <circle cx="60" cy="48" r="18" fill="#EC4899" />
        <path
          d="M26 106C26 85.5655 41.2223 69 60 69C78.7777 69 94 85.5655 94 106V120H26V106Z"
          fill="#DB2777"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 120" className={className} fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="120" height="120" rx="60" fill="#F1F5F9" />
      <circle cx="60" cy="46" r="19" fill="#64748B" />
      <path
        d="M25 106C25 85.5655 40.67 69 60 69C79.33 69 95 85.5655 95 106V120H25V106Z"
        fill="#475569"
      />
    </svg>
  );
}

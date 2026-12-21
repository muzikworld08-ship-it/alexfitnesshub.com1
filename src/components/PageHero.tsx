import React from "react";

interface PageHeroProps {
  title: string;
  subtitle?: string;
  description?: string;
  imageUrl?: string;
  category?: string;
  tone?: "adaptive" | "dark";
}

export default function PageHero({
  title,
  description,
}: PageHeroProps) {
  return (
    <header className="mb-3 rounded-2xl bg-[var(--surface)] dark:bg-[#111116] border border-[var(--border)] dark:border-white/10 px-4 py-3.5 text-[var(--text)] dark:text-white w-full max-w-full">
      <h1 className="text-[20px] font-bold tracking-tight text-[var(--text)] dark:text-white truncate leading-tight">
        {title}
      </h1>
      {description && (
        <p className="text-xs text-[var(--text-muted)] dark:text-[#A3A3A3] mt-1 line-clamp-2 leading-snug">
          {description}
        </p>
      )}
    </header>
  );
}

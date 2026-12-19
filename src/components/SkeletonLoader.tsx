import React from "react";

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      className={`animate-pulse rounded bg-[#E5E5E5] dark:bg-[#262626] ${className}`}
      style={{ animationDuration: "1.5s" }}
    />
  );
}

// 1. DYNAMIC CARD SKELETON
export function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] p-4 space-y-4 shadow-sm">
      <Skeleton className="h-44 w-full rounded-xl" />
      <div className="flex gap-2">
        <Skeleton className="h-4 w-12 rounded-full" />
        <Skeleton className="h-4 w-16 rounded-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-5 w-4/5 rounded" />
        <Skeleton className="h-3.5 w-11/12 rounded" />
      </div>
      <div className="flex items-center justify-between pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-4.5 w-4.5 rounded-full" />
          <Skeleton className="h-3 w-16 rounded" />
        </div>
        <Skeleton className="h-6 w-16 rounded-lg" />
      </div>
    </div>
  );
}

// 2. DASHBOARD VIEW SKELETON
export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-64 rounded" />
          <Skeleton className="h-4 w-96 max-w-full rounded" />
        </div>
        <Skeleton className="h-10 w-32 rounded-xl" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="p-4 rounded-2xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] flex items-center gap-4"
          >
            <Skeleton className="h-12 w-12 rounded-xl shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-3 w-16 rounded" />
              <Skeleton className="h-5 w-24 rounded" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="p-5 rounded-3xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-5 w-44 rounded" />
              <Skeleton className="h-4 w-20 rounded" />
            </div>
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        </div>

        <div className="space-y-6">
          <div className="p-5 rounded-3xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] space-y-4">
            <Skeleton className="h-5 w-32 rounded" />
            {[1, 2, 3].map((n) => (
              <div key={n} className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-3/4 rounded" />
                  <Skeleton className="h-3 w-1/2 rounded" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// 3. MAIN WORKOUT GRID CONTAINER
export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }).map((_, idx) => (
        <CardSkeleton key={idx} />
      ))}
    </div>
  );
}

// 4. LIST & DETAIL LINES SKELETON
export function ListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-4">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="p-4 rounded-xl border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] flex items-center justify-between gap-4"
        >
          <div className="flex items-center gap-3 flex-1">
            <Skeleton className="h-10 w-10 rounded-full shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-4.5 w-1/3 rounded" />
              <Skeleton className="h-3.5 w-2/3 rounded" />
            </div>
          </div>
          <Skeleton className="h-7 w-16 rounded-lg shrink-0" />
        </div>
      ))}
    </div>
  );
}

// 5. GLOBAL VIEW LEVEL WRAPPER
export default function GlobalSkeletonLoader() {
  return (
    <div className="min-h-screen bg-[#F7F7F7] dark:bg-[#0A0A0A] text-[#171717] dark:text-white flex flex-col font-sans">
      <header className="h-20 border-b border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#141414] px-6 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-full" />
          <Skeleton className="h-5 w-32 rounded" />
        </div>
        <div className="flex items-center gap-4">
          <Skeleton className="h-4 w-12 rounded hidden sm:inline-block" />
          <Skeleton className="h-4 w-16 rounded hidden sm:inline-block" />
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-8">
        <div className="h-60 rounded-3xl overflow-hidden relative border border-[#E5E5E5] dark:border-[#303030] bg-white dark:bg-[#1C1C1C] p-6 sm:p-8 flex flex-col justify-end gap-3 shadow-sm">
          <Skeleton className="h-3.5 w-32 rounded" />
          <Skeleton className="h-8 w-64 rounded" />
          <Skeleton className="h-4.5 w-96 max-w-full rounded" />
        </div>

        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <Skeleton className="h-6 w-48 rounded" />
            <div className="flex gap-2">
              <Skeleton className="h-8 w-20 rounded-lg" />
              <Skeleton className="h-8 w-20 rounded-lg" />
            </div>
          </div>

          <CardGridSkeleton count={3} />
        </div>
      </main>
    </div>
  );
}

// 6. CHALLENGES HUB HORIZONTAL LIST SKELETON
export function ChallengeListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-label="Loading challenges and programs">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-row items-center gap-3.5 sm:gap-4 rounded-2xl border border-[#E5E5E5] dark:border-[#242424] bg-white dark:bg-[#141414] p-3.5 sm:p-4"
        >
          <Skeleton className="w-[76px] h-[76px] sm:w-[88px] sm:h-[88px] rounded-xl shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <Skeleton className="h-4.5 w-3/4 rounded" />
            <Skeleton className="h-3.5 w-full rounded" />
            <Skeleton className="h-3 w-2/5 rounded" />
          </div>
          <Skeleton className="w-8 h-8 rounded-full shrink-0" />
        </div>
      ))}
    </div>
  );
}

// 7. PROGRAM DETAIL HERO BANNER SKELETON
export function ProgramHeroSkeleton() {
  return (
    <div className="rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-[#242424] bg-white dark:bg-[#141414]">
      <Skeleton className="h-52 sm:h-64 w-full rounded-none" />
      <div className="p-5 sm:p-6 space-y-3">
        <Skeleton className="h-7 w-2/3 rounded" />
        <Skeleton className="h-4 w-full rounded" />
        <Skeleton className="h-11 w-44 rounded-xl" />
      </div>
    </div>
  );
}


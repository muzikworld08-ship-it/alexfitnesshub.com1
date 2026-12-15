import React from "react";
import { Sparkles, Shield, ChevronRight } from "lucide-react";
import { OptimizedImage } from "./OptimizedImage";
import { GymHeroBackdrop } from "./GymBackgroundStage";

interface PageHeroProps {
  title: string;
  subtitle: string;
  description: string;
  imageUrl: string;
  category: string;
  tone?: "adaptive" | "dark";
}

export default function PageHero({
  title,
  subtitle,
  description,
  imageUrl,
  category,
  tone = "adaptive",
}: PageHeroProps) {
  const isDark = tone === "dark";
  return (
    <div
      className={`relative overflow-hidden rounded-3xl sm:rounded-[2rem] border shadow-lg dark:shadow-2xl mb-8 sm:mb-12 grid grid-cols-1 md:grid-cols-12 min-h-0 md:min-h-[480px] w-full max-w-full ${
        isDark
          ? "bg-[#121216] border-[#2B2B32] text-white"
          : "bg-white dark:bg-[#1C1C1C] border-[#E5E5E5] dark:border-[#303030]"
      }`}
    >
      <GymHeroBackdrop
        opacityClassName={isDark ? "opacity-25" : "opacity-15 dark:opacity-25"}
        overlayClassName={
          isDark
            ? "bg-gradient-to-r from-[#121216] via-[#121216]/90 to-[#121216]/70"
            : "bg-gradient-to-r from-white/95 via-white/90 to-white/75 dark:from-[#141414] dark:via-[#141414]/90 dark:to-[#141414]/70"
        }
      />

      {/* Left side text column */}
      <div className="md:col-span-6 lg:col-span-7 p-5 sm:p-10 lg:p-16 flex flex-col justify-center space-y-4 sm:space-y-6 text-left relative z-10 bg-transparent w-full min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-[9px] font-mono font-black tracking-widest bg-[#D4AF37]/10 border border-[#D4AF37]/30 px-3 py-1.5 rounded-full uppercase ${
              isDark ? "text-[#D4AF37]" : "text-[#9A7B1C] dark:text-[#D4AF37]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            {category}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 text-[9px] font-mono font-black tracking-widest bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-full uppercase ${
              isDark ? "text-emerald-400" : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            <Shield className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600 dark:text-emerald-400"}`} />
            Verified Elite
          </span>
        </div>

        <div className="space-y-2 sm:space-y-3">
          <p className="text-[11px] sm:text-xs font-mono font-black tracking-[0.2em] text-[#E10600] uppercase">
            {subtitle}
          </p>
          <h1
            className={`text-xl sm:text-3xl lg:text-4xl font-sans font-black tracking-tight leading-snug sm:leading-tight uppercase ${
              isDark ? "text-white" : "text-[#171717] dark:text-white"
            }`}
          >
            {title.split(" ").map((word, i) => (
              <span
                key={i}
                className={
                  i % 2 === 1
                    ? "text-[#E10600]"
                    : isDark
                      ? "text-white"
                      : "text-[#171717] dark:text-white"
                }
              >
                {word}{" "}
              </span>
            ))}
          </h1>
          <div className="h-1.5 w-16 sm:w-24 bg-[#E10600] rounded-full" />
        </div>

        <p
          className={`text-xs sm:text-base font-sans leading-relaxed max-w-xl font-medium ${
            isDark ? "text-[#BDBDBD]" : "text-[#666666] dark:text-[#BDBDBD]"
          }`}
        >
          {description}
        </p>

        <div
          className={`flex items-center gap-2 text-[10px] font-bold font-mono pt-3 border-t min-w-0 ${
            isDark
              ? "text-neutral-400 border-[#2B2B32]"
              : "text-[#666666] dark:text-neutral-400 border-[#E5E5E5] dark:border-[#303030]"
          }`}
        >
          <span
            className={`transition-colors cursor-pointer shrink-0 ${
              isDark ? "hover:text-white" : "hover:text-[#171717] dark:hover:text-white"
            }`}
          >
            Home
          </span>
          <ChevronRight className={`w-3 h-3 shrink-0 ${isDark ? "text-neutral-600" : "text-neutral-400 dark:text-neutral-600"}`} />
          <span className="text-[#E10600] font-black truncate">{title}</span>
        </div>
      </div>

      {/* Right side vertical full-height image column */}
      <div
        className={`md:col-span-6 lg:col-span-5 relative h-[240px] sm:h-[320px] md:h-full overflow-hidden select-none border-t md:border-t-0 md:border-l w-full ${
          isDark
            ? "bg-[#0A0A0A] border-[#2B2B32]"
            : "bg-[#F7F7F7] dark:bg-[#0A0A0A] border-[#E5E5E5] dark:border-[#303030]"
        }`}
      >
        <OptimizedImage
          src={imageUrl}
          alt={title}
          priority={true}
          loading="eager"
          fetchPriority="high"
          width={800}
          height={600}
          quality={85}
          format="webp"
          className="w-full h-full object-cover object-center contrast-105"
        />
        <div
          className={`absolute inset-0 bg-gradient-to-t via-transparent to-transparent pointer-events-none ${
            isDark
              ? "from-[#121216]/75 md:bg-gradient-to-r md:from-[#121216]/65"
              : "from-white/50 md:bg-gradient-to-r md:from-white/50 md:via-transparent md:to-transparent dark:from-[#141414]/70 dark:md:from-[#141414]/60"
          }`}
        />
      </div>
    </div>
  );
}

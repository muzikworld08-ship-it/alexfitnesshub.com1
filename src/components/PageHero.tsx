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
}

export default function PageHero({
  title,
  subtitle,
  description,
  imageUrl,
  category,
}: PageHeroProps) {
  return (
    <div className="relative overflow-hidden rounded-3xl sm:rounded-[2rem] bg-[#121216] border border-neutral-800 shadow-2xl mb-8 sm:mb-12 grid grid-cols-1 md:grid-cols-12 min-h-0 md:min-h-[480px] w-full max-w-full">
      <GymHeroBackdrop opacityClassName="opacity-25" overlayClassName="bg-gradient-to-r from-[#121216] via-[#121216]/90 to-[#121216]/70" />
      
      {/* Left side text column */}
      <div className="md:col-span-6 lg:col-span-7 p-5 sm:p-10 lg:p-16 flex flex-col justify-center space-y-4 sm:space-y-6 text-left relative z-10 bg-transparent w-full min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[9px] font-mono font-black tracking-widest text-[#D4AF37] bg-[#D4AF37]/10 border border-[#D4AF37]/30 px-3 py-1.5 rounded-full uppercase">
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            {category}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[9px] font-mono font-black tracking-widest text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-3 py-1.5 rounded-full uppercase">
            <Shield className="w-3.5 h-3.5 text-emerald-400" />
            Verified Elite
          </span>
        </div>

        <div className="space-y-2 sm:space-y-3">
          <p className="text-[11px] sm:text-xs font-mono font-black tracking-[0.2em] text-[#E53935] uppercase">
            {subtitle}
          </p>
          <h1 className="text-xl sm:text-3xl lg:text-4xl font-sans font-black tracking-tight text-white leading-snug sm:leading-tight uppercase">
            {title.split(" ").map((word, i) => (
              <span key={i} className={i % 2 === 1 ? "text-[#E53935]" : "text-white"}>
                {word}{" "}
              </span>
            ))}
          </h1>
          <div className="h-1.5 w-16 sm:w-24 bg-[#E53935] rounded-full" />
        </div>

        <p className="text-xs sm:text-base text-neutral-300 font-sans leading-relaxed max-w-xl font-medium">
          {description}
        </p>

        <div className="flex items-center gap-2 text-[10px] font-bold text-neutral-400 font-mono pt-3 border-t border-neutral-800 min-w-0">
          <span className="hover:text-white transition-colors cursor-pointer shrink-0">Home</span>
          <ChevronRight className="w-3 h-3 text-neutral-600 shrink-0" />
          <span className="text-[#E53935] font-black truncate">{title}</span>
        </div>
      </div>

      {/* Right side vertical full-height image column */}
      <div className="md:col-span-6 lg:col-span-5 relative h-[240px] sm:h-[320px] md:h-full overflow-hidden select-none bg-[#0B0B0F] border-t md:border-t-0 md:border-l border-neutral-800 w-full">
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
        <div className="absolute inset-0 bg-gradient-to-t from-[#121216]/70 via-transparent to-transparent md:bg-gradient-to-r md:from-[#121216]/60 md:via-transparent md:to-transparent pointer-events-none" />
      </div>

    </div>
  );
}

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useApp } from "../context/AppContext";
import {
  Shield, CheckCircle, ArrowRight, Zap, Flame,
  Play, HelpCircle, Clipboard, ChevronDown, ChevronLeft, Star, Lock,
  Sparkles, Activity, Crown, Clock, Target, ShoppingBag, FileText
} from "lucide-react";
import { motion } from "motion/react";
import { NewsletterSubscription } from "./NewsletterSubscription";
import Logo from "./Logo";
import { OptimizedImage } from "./OptimizedImage";
import ContinueProgramTracker from "./ContinueProgramTracker";
import MorningWorkoutBanner from "./MorningWorkoutBanner";
import { PROGRAMS } from "../data/exercises";
import { calculateProgramWorkoutDuration } from "../data/workoutsData";
import SocialLinksBar from "./SocialLinksBar";
import { BRAND_CONTACTS } from "../constants/socialLinks";
import { GymPageBackdrop } from "./GymBackgroundStage";

const workoutCategories = [
  {
    id: "chest",
    title: "Chest Isolation",
    desc: "Sculpt upper chest divisions using premium cable flyes & barbell press alignments.",
    exercises: "45 Drills",
    image: "https://workoutguru.fit/wp-content/uploads/2024/02/african-bodybuilder-posing-gym-1-edited.jpg",
    tag: "Upper Body",
  },
  {
    id: "back",
    title: "Lat & Back Columns",
    desc: "Build high flare lats and thick upper rhomboids with rows & pullup layouts.",
    exercises: "38 Drills",
    image: "https://generationiron.com/wp-content/uploads/2022/02/How-To-Do-Wide-grip-Lat-Pulldown-1200x675-1-1024x576.jpg",
    tag: "V-Taper",
  },
  {
    id: "biceps",
    title: "Bicep Peak Triggers",
    desc: "Engage peak brachialis fibers under supreme tension with seated dumbbell curls.",
    exercises: "24 Drills",
    image: "https://learn.athleanx.com/wp-content/uploads/2024/06/HOW-TO-BICEPS.jpg",
    tag: "Hypertrophy",
  },
  {
    id: "triceps",
    title: "Tricep Horseshoe",
    desc: "Isolate lateral push heads utilizing heavy overhead rope extensions.",
    exercises: "28 Drills",
    image: "https://learn.athleanx.com/wp-content/uploads/2021/09/MAIN-IMAGE.png",
    tag: "Push Power",
  },
  {
    id: "shoulders",
    title: "Deltoid Cap Boulder",
    desc: "Target anterior and posterior caps with scapular plane stability guides.",
    exercises: "35 Drills",
    image: "https://i.ytimg.com/vi/yS80o90nm_k/maxresdefault.jpg",
    tag: "Symmetry",
  },
  {
    id: "legs",
    title: "Quad & Leg Pillars",
    desc: "Stimulate depth hypertrophy using back squats and clean hamstring curls.",
    exercises: "50 Drills",
    image: "https://guycounseling.com/wp-content/uploads/2014/10/leg-workout.jpg",
    tag: "Lower Body",
  },
  {
    id: "abs",
    title: "Abdominal Shred",
    desc: "Slam abdominal walls utilizing leg raises and controlled core compression.",
    exercises: "22 Drills",
    image: "https://learn.athleanx.com/wp-content/uploads/2021/08/MAIN-MAGE.png",
    tag: "Core Core",
  }
];

const FEATURED_SHOWCASE_PROGRAMS = [
  {
    id: "immortal-90",
    title: "90 Days Immortal Challenge",
    tagline: "Train Harder. Live Stronger.",
    image: "/images/cards/immortal-90.jpg",
    badge: "90-DAY FLAGSHIP",
    targetView: "immortal-90",
  },
  {
    id: "home-workout-challenge",
    title: "180 Days Home Workout",
    tagline: "Get Fit Anywhere. No Gym Needed.",
    image: "/images/cards/home-workout.jpg",
    badge: "MEN & WOMEN",
    targetView: "home-workout-challenge",
  },
  {
    id: "belly-fat-shred",
    title: "5 Months Belly Fat Shred",
    tagline: "Lose Fat. Reveal Your Core.",
    image: "/images/cards/belly-fat-shred.jpg",
    badge: "5-MONTH MELT",
    targetView: "belly-fat-shred",
  },
  {
    id: "posture-vitality",
    title: "Posture Correction",
    tagline: "Stand Tall. Move Better.",
    image: "/images/cards/posture-correction.jpg",
    badge: "MOBILITY & SPINE",
    targetView: "posture-vitality",
  },
];

const verifiedUserReviews = [
  {
    name: "Amara K.",
    location: "Lagos Resident",
    period: "12 Weeks",
    achievement: "Lost 18.6 KG • 34% to 21% Body Fat",
    content: "The 12-30-3 cardio walk saved my knees! Combined with the local diet calibrator to substitute yams for lean fish and egg whites, I lost substantial belly fat without going hungry. The AI coach guided my macros every single Sunday.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Tobi S.",
    location: "Abuja Athlete",
    period: "16 Weeks",
    achievement: "Lost 19.8 KG • 29% to 13% Body Fat",
    content: "My absolute objective was to expose my abdominal muscles and rebuild a deep chest alignment. Tracking slow eccentric sets and training compound lifts with the custom barbell routines helped me gain muscle while shredding 20 kg.",
    rating: 5,
    goal: "Muscle Building"
  },
  {
    name: "David O.",
    location: "Port Harcourt",
    period: "8 Weeks",
    achievement: "Lost 9.5 KG • 26% to 17% Body Fat",
    content: "Needed to drop weight rapidly to secure a military physical fitness score. The targeted ab isolation guides and zero-fluff nutrition matrix got me there in only two months. Absolute clinical standard programs.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Chioma A.",
    location: "Enugu Executive",
    period: "10 Weeks",
    achievement: "Lost 12.1 KG • 30% to 18% Body Fat",
    content: "Balancing long corporate hours meant I needed extreme efficiency. Executing the 12% treadmill incline walks while tracking my routines kept me disciplined daily. Unbeatable layout and superb mobile-friendly flow.",
    rating: 5,
    goal: "General Journey"
  },
  {
    name: "Babajide Y.",
    location: "Ibadan Trainee",
    period: "6 Weeks",
    achievement: "Gained 4 KG Muscle • Re-composed Frame",
    content: "The local meal plans are the best part. Substituting high-carb processed foods with localized portions of beans, chicken breast, and green vegetables gave me constant energy for my compound lifts.",
    rating: 5,
    goal: "Muscle Building"
  },
  {
    name: "Fatima B.",
    location: "Kano",
    period: "14 Weeks",
    achievement: "Lost 15.2 KG • Improved Cardio",
    content: "Highly safe and private home routines. I followed the bodyweight core plans in my living room. The step-by-step videos make correct forms incredibly easy to learn without standard gym stress.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Emeka N.",
    location: "Onitsha Strongman",
    period: "20 Weeks",
    achievement: "Bench Press +35 KG • Squat +50 KG",
    content: "Barbell coaching is pristine. Learning the correct biomechanics for progressive overload completely resolved my shoulder discomfort. The absolute gold standard of online strength tracking.",
    rating: 5,
    goal: "Muscle Building"
  },
  {
    name: "Yetunde O.",
    location: "Lekki Practitioner",
    period: "12 Weeks",
    achievement: "Lost 14.0 KG • Shredded Obliques",
    content: "The interface is exceptionally polished! Tracking my water intake and following the low-carb guidelines was seamless. Lowered my resting heart rate significantly.",
    rating: 5,
    goal: "General Journey"
  },
  {
    name: "Chinedu E.",
    location: "Asaba Elite",
    period: "8 Weeks",
    achievement: "Lost 8.2 KG • Enhanced Stamina",
    content: "No unnecessary features or annoying popups. The plan builder lets me log custom repetitions and weight curves. My strength endurance has quadrupled over the past two months.",
    rating: 5,
    goal: "General Journey"
  },
  {
    name: "Amina U.",
    location: "Kaduna Scholar",
    period: "10 Weeks",
    achievement: "Lost 11.0 KG • Postpartum Recovery",
    content: "Perfect low-impact routines that didn't stress my joints. The customized advice and simple steps tracker helped me get back to my active weight safely and consistently.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Osas I.",
    location: "Benin Builder",
    period: "12 Weeks",
    achievement: "Gained 5.5 KG Muscle • Reduced Fat",
    content: "Simple instructions and highly realistic local diet advice without any expensive imported supplements. I highly recommend the high tension bicep isolation splits.",
    rating: 5,
    goal: "Muscle Building"
  },
  {
    name: "Kelechi O.",
    location: "Owerri",
    period: "12 Weeks",
    achievement: "Lost 13.5 KG • Waist -5 Inches",
    content: "I love the clean, modern look of the app. Checking off daily water and step targets has become an automatic habit. Highly responsive UI and zero friction.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Funmi A.",
    location: "Akure Executive",
    period: "16 Weeks",
    achievement: "Blood Pressure Normalized • Lost 16 KG",
    content: "Helped me prioritize long term cardio health. The pacing guidelines for inclined walks and daily physical routine checks completely transformed my physical state.",
    rating: 5,
    goal: "General Journey"
  },
  {
    name: "Tari Q.",
    location: "Yenagoa Dancer",
    period: "6 Weeks",
    achievement: "Improved Mobility • Core Flex Strength",
    content: "The lateral delt and glute programs are extremely optimized. Every exercise has clear instruction targets that ensure absolute safety during eccentric movements.",
    rating: 5,
    goal: "General Journey"
  },
  {
    name: "Ibrahim M.",
    location: "Jos Runner",
    period: "12 Weeks",
    achievement: "5K Run time -6 Mins • Lost 10 KG",
    content: "Finally broke my fat loss plateau with progressive overload sets. The custom barbell routines are incredibly effective and perfectly timed for busy schedules.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Blessing E.",
    location: "Calabar Gymnast",
    period: "14 Weeks",
    achievement: "Gained Lean Definition • Flex Level Up",
    content: "The absolute focus on hamstring and knee health is amazing. My balance has improved, and I feel vastly stronger in daily functional movements.",
    rating: 5,
    goal: "Muscle Building"
  },
  {
    name: "Yusuf T.",
    location: "Ilorin Athlete",
    period: "10 Weeks",
    achievement: "Lost 12.5 KG • Sculpted Deltoids",
    content: "I save thousands of Naira using these home barbell splits instead of paying for expensive gym coaches. The app serves as a perfect pocket personal trainer.",
    rating: 5,
    goal: "General Journey"
  },
  {
    name: "Ngozi P.",
    location: "Aba Retailer",
    period: "8 Weeks",
    achievement: "Lost 7.8 KG • Cardio Restored",
    content: "Excellent mobile view. I can easily log my daily steps and calorie count while on the move. Super clean layout and very encouraging flow.",
    rating: 5,
    goal: "Weight Loss"
  },
  {
    name: "Victor C.",
    location: "Warri Engineer",
    period: "12 Weeks",
    achievement: "Squat Depth Peak • Gained 6 KG Muscle",
    content: "Zero fluff. The local dietary guidelines actually fit the local foods I eat every day. Bench, squat, and curl isolation guides are top tier.",
    rating: 5,
    goal: "Muscle Building"
  },
  {
    name: "Aisha K.",
    location: "Sokoto Teacher",
    period: "18 Weeks",
    achievement: "Lost 17.5 KG • Body Fat -12%",
    content: "Excellent high-contrast design that is easy on the eyes. Following the structured body weight cardiorespiratory program has made me incredibly consistent.",
    rating: 5,
    goal: "Weight Loss"
  }
];

const getGenderForName = (name: string, content?: string): "female" | "male" | "neutral" => {
  const norm = name.trim().toLowerCase();
  const femaleNames = ["amara", "chioma", "fatima", "yetunde", "amina", "funmi", "blessing", "ngozi", "aisha", "sarah", "emma", "olivia", "sophia", "mia", "grace", "lily", "chloe", "ava", "isabella", "amelia", "charlotte", "ella", "harper", "evelyn", "clara"];
  const maleNames = ["tobi", "david", "babajide", "emeka", "chinedu", "osas", "kelechi", "tari", "ibrahim", "yusuf", "victor", "john", "michael", "james", "daniel", "noah", "ethan", "ryan", "lucas", "benjamin", "henry", "jack", "william", "mason", "sam", "samuel", "alex"];

  for (const fn of femaleNames) {
    if (norm.startsWith(fn)) return "female";
  }
  for (const mn of maleNames) {
    if (norm.startsWith(mn)) return "male";
  }

  const text = (content || "").toLowerCase();
  if (/\b(she|her|hers)\b/.test(text)) return "female";
  if (/\b(he|his|him)\b/.test(text)) return "male";
  return "neutral";
};

const HERO_SLIDES = [
  {
    eyebrow: "PHYSIQUE SPECIALIZATION",
    wordOne: "FORGE",
    wordTwo: "ATHLETICISM",
    desc: "Experience world-class body sculpting. Unified by certified clinical kinesiologists, interactive progress logs, and advanced multi-modal Gemini AI coaching. Track actual metric goals with absolute precision.",
    imageUrl: "/images/hero-athlete-shred.png"
  },
  {
    eyebrow: "NUTRITIONAL METRICS",
    wordOne: "SHRED",
    wordTwo: "PLATEAUS",
    desc: "Calibrate localized macronutrient diet plans tailored precisely for high protein staples, tracking absolute body weight goals daily with the assistance of interactive progress reports.",
    imageUrl: "/images/nutrition-meal-calibrator.png"
  },
  {
    eyebrow: "AI POWERED SOLUTIONS",
    wordOne: "COMMAND",
    wordTwo: "INTELLIGENCE",
    desc: "Unlock server-side Gemini intelligence models to consult your lifting technique, optimize water ratios, and design recovery splits tailored for performance athletes.",
    imageUrl: "/images/alex-fitness-coach.png"
  }
];

const EducationHeroAndSpotlight = React.memo(function EducationHeroAndSpotlight({ setView }: { setView: (view: string) => void }) {
  const [currentSlide, setCurrentSlide] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleNextSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev + 1) % HERO_SLIDES.length);
  }, []);

  const handlePrevSlide = useCallback(() => {
    setCurrentSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length);
  }, []);

  return (
    <>
      {/* 1.2 INTERACTIVE ENGINE & PREMIUM SLIDESHOW */}
      <section id="hero-carousel-segment" className="py-12 sm:py-16 lg:py-20 bg-[#F7F7F7] dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10 relative overflow-hidden">
        <div className="absolute top-1/4 -left-32 w-80 h-80 bg-[#E53935]/5 rounded-full filter blur-3xl pointer-events-none select-none" />
        <div className="absolute bottom-1/4 -right-32 w-80 h-80 bg-[#D4AF37]/5 rounded-full filter blur-3xl pointer-events-none select-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="flex flex-col items-center">
            <div className="w-full max-w-4xl bg-white dark:bg-white/[0.04] rounded-[2rem] border border-[#E5E5E5] dark:border-white/10 p-6 sm:p-10 lg:p-12 shadow-2xl flex flex-col justify-center items-center text-center text-[#171717] dark:text-white relative backdrop-blur-xl">
              <div className="relative min-h-[340px] sm:min-h-[260px] md:min-h-[220px] lg:min-h-[180px] w-full">
                {HERO_SLIDES.map((slide, idx) => {
                  const isActive = idx === currentSlide;
                  return (
                    <div
                      key={idx}
                      className={`transition-all duration-[350ms] ease-out space-y-5 flex flex-col items-center ${
                        isActive
                          ? "opacity-100 translate-y-0 scale-100"
                          : "opacity-0 translate-y-4 scale-98 absolute inset-0 pointer-events-none"
                      }`}
                    >
                      <span className="text-[10px] font-mono font-black tracking-[0.25em] text-[#D4AF37] uppercase inline-block">
                        {slide.eyebrow}
                      </span>

                      <h2 className="text-3xl sm:text-4xl md:text-5xl font-sans font-black tracking-tight leading-tight uppercase select-none">
                        <span className="bg-gradient-to-r from-[#E53935] to-[#D4AF37] bg-clip-text text-transparent">
                          {slide.wordOne}
                        </span>{" "}
                        <span className="text-[#171717] dark:text-white">
                          {slide.wordTwo}
                        </span>
                      </h2>

                      <p className="text-xs sm:text-sm text-[#555555] dark:text-[#A3A3A3] max-w-2xl leading-relaxed font-sans font-medium">
                        {slide.desc}
                      </p>

                      <div className="flex flex-wrap justify-center gap-4 pt-1">
                        <motion.button
                          whileHover={{ scale: 1.03, y: -1 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setView("library")}
                          className="px-6 py-3 afh-btn-red-glow text-white font-sans font-extrabold text-xs uppercase rounded-xl transition-all duration-200 cursor-pointer"
                        >
                          Start Training
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.03, y: -1 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setView("pricing")}
                          className="px-6 py-3 bg-[#F7F7F7] dark:bg-white/[0.06] hover:bg-[#EFEFEF] dark:hover:bg-white/[0.1] text-[#171717] dark:text-white font-sans font-black text-xs uppercase rounded-xl border border-[#D4AF37]/40 shadow-md transition-all duration-200 cursor-pointer"
                        >
                          View Pricing
                        </motion.button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Carousel Navigation Mechanics */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-8 pt-6 border-t border-[#E5E5E5] dark:border-white/10 w-full">
                <div className="flex items-center gap-3">
                  {HERO_SLIDES.map((_, idx) => (
                    <button
                      key={idx}
                      onClick={() => setCurrentSlide(idx)}
                      className={`transition-all duration-300 cursor-pointer ${
                        idx === currentSlide
                          ? "bg-[#E53935] w-8 h-2 rounded-full shadow-[0_0_10px_rgba(229,57,53,0.45)]"
                          : "bg-neutral-300 dark:bg-neutral-700 w-3 h-2 rounded-full hover:bg-neutral-500"
                      }`}
                      aria-label={`Go to slide ${idx + 1}`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handlePrevSlide}
                    className="p-3 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] text-[#171717] dark:text-white hover:bg-[#E53935] hover:text-white transition-colors duration-200 shadow-sm cursor-pointer border border-[#E5E5E5] dark:border-white/10"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleNextSlide}
                    className="p-3 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] text-[#171717] dark:text-white hover:bg-[#E53935] hover:text-white transition-colors duration-200 shadow-sm cursor-pointer border border-[#E5E5E5] dark:border-white/10"
                    aria-label="Next slide"
                  >
                    <ArrowRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1.1 ELITE PERFORMANCE GALLERY & DEMONSTRATION */}
      <section id="elite-gallery-segment" className="py-16 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 relative w-full flex flex-col justify-center">
              <div className="mb-4 text-left">
                <span className="text-[10px] font-mono font-black tracking-widest text-[#E53935] uppercase">
                  Elite Live Demonstration
                </span>
                <h3 className="text-xl font-sans font-black text-[#171717] dark:text-white uppercase mt-1.5">
                  Alex Fitness Hub Live Session
                </h3>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] mt-1">
                  Witness real-time training biomechanics and dynamic feedback in action.
                </p>
              </div>
              <div className="relative w-full aspect-[16/10] rounded-3xl p-2 bg-gradient-to-tr from-[#D4AF37] to-amber-500 shadow-xl group overflow-hidden border border-[#D4AF37]/40">
                <div className="w-full h-full rounded-[1.4rem] overflow-hidden bg-black relative">
                  <OptimizedImage
                    src="https://builtwithscience.com/wp-content/uploads/2026/01/F3-8.webp"
                    alt="Alex Fitness Hub Live Session"
                    aspectRatio="16/9"
                    className="w-full h-full object-cover opacity-100 scale-100 transition-transform duration-150 ease-out group-hover:scale-105 will-change-transform"
                  />

                  <div className="absolute top-4 left-4 bg-[#D32F2F] text-white text-[9px] font-sans font-black tracking-wider uppercase px-3 py-1 rounded-full shadow-lg flex items-center gap-1.5 z-10 animate-pulse">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-400 inline-block"></span>
                    LIVE SESSIONS
                  </div>

                  <div className="absolute bottom-4 right-4 bg-black/70 backdrop-blur-md text-white text-[9px] font-mono tracking-widest px-3 py-1.5 rounded-lg border border-white/10 z-10">
                    HD 1080P | ACTIVE FORM RECON
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="mb-4 text-left">
                <span className="text-[10px] font-mono font-black tracking-widest text-[#D4AF37] uppercase">
                  Specialization Spotlights
                </span>
                <h3 className="text-xl font-sans font-black text-[#171717] dark:text-white uppercase mt-1.5">
                  Training & Nutrition Curriculums
                </h3>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] mt-1">
                  Explore our core visual pillars from the active training guide programs.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {HERO_SLIDES.map((slide, idx) => (
                  <motion.div
                    whileHover={{ y: -2, scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    key={idx}
                    className={`rounded-2xl overflow-hidden border transition-all duration-150 relative group bg-white dark:bg-white/[0.04] h-40 cursor-pointer shadow-sm ${
                      idx === currentSlide
                        ? "border-[#D4AF37] ring-2 ring-[#D4AF37]/40 shadow-md"
                        : "border-[#E5E5E5] dark:border-white/10 hover:border-neutral-600"
                    }`}
                    onClick={() => setCurrentSlide(idx)}
                  >
                    <OptimizedImage
                      src={slide.imageUrl}
                      alt={slide.eyebrow}
                      aspectRatio="16/9"
                      className="w-full h-full object-cover transition-transform duration-150 filter brightness-105 will-change-transform"
                    />

                    <div className="absolute inset-x-0 bottom-0 p-2.5 bg-black/90 backdrop-blur-xs border-t border-white/10 text-left">
                      <p className="text-[8px] font-mono font-black tracking-widest text-[#E53935] uppercase">
                        {slide.wordOne}
                      </p>
                      <h4 className="text-[11px] font-sans font-black text-white uppercase mt-0.5 leading-tight">
                        {slide.wordTwo} Suite
                      </h4>
                    </div>

                    {idx === currentSlide && (
                      <span className="absolute top-2 right-2 text-[8px] font-mono font-black tracking-wider text-black bg-[#D4AF37] px-2 py-0.5 rounded-md uppercase">
                        Active
                      </span>
                    )}
                  </motion.div>
                ))}
              </div>

              <div className="mt-4 p-4 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 text-left">
                <div className="flex items-center justify-between gap-2 text-[9px] font-mono font-black uppercase">
                  <span className="text-[#E53935]">
                    {HERO_SLIDES[currentSlide]?.eyebrow || "PHYSIQUE SPECIALIZATION"}
                  </span>
                  <span className="text-[#D4AF37] tracking-wider">
                    PRO CLINICAL TRACKER
                  </span>
                </div>
                <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-2">
                  {HERO_SLIDES[currentSlide]?.wordOne || "FORGE"} {HERO_SLIDES[currentSlide]?.wordTwo || "ATHLETICISM"}
                </h4>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] mt-1 leading-relaxed">
                  {HERO_SLIDES[currentSlide]?.desc || "Experience world-class body sculpting."}
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </section>
    </>
  );
});

interface EducationViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

export default function EducationView({ setView }: EducationViewProps) {
  const { user, getActiveEnrolledPrograms, exercises } = useApp();

  const activeJoinedPrograms = (getActiveEnrolledPrograms ? getActiveEnrolledPrograms() : []).filter((p) =>
    Boolean(
      p &&
        p.enrolled &&
        (p.hasJoined ||
          p.enrolledByUser ||
          (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) ||
          (p.progressPercent && p.progressPercent > 0))
    )
  );

  const sortedVerifiedReviews = useMemo(() => {
    return [...verifiedUserReviews].sort((a, b) => {
      const genA = getGenderForName(a.name, a.content);
      const genB = getGenderForName(b.name, b.content);
      if (genA !== genB) {
        return genA.localeCompare(genB);
      }
      return a.name.localeCompare(b.name);
    });
  }, []);

  const programDurations = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateProgramWorkoutDuration>>();
    for (const p of PROGRAMS) {
      map.set(p.id, calculateProgramWorkoutDuration(p.id, exercises));
    }
    return map;
  }, [exercises]);

  const [openFAQ, setOpenFAQ] = useState<number | null>(null);
  const [reviewFilter, setReviewFilter] = useState("All");
  const [showAllReviews, setShowAllReviews] = useState(false);

  const [contactName, setContactName] = useState(user?.displayName || "");
  const [contactEmail, setContactEmail] = useState(user?.email || "");
  const [contactGoal, setContactGoal] = useState("hypertrophy");
  const [contactMessage, setContactMessage] = useState("");
  const [isSubmittingContact, setIsSubmittingContact] = useState(false);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactEmail || !contactName) {
      setContactError("Please provide valid name and email targets.");
      return;
    }
    setContactError(null);
    setIsSubmittingContact(true);
    setTimeout(() => {
      setIsSubmittingContact(false);
      setContactSubmitted(true);
      setContactMessage("");
    }, 950);
  };

  useEffect(() => {
    if (user?.email || user?.displayName) {
      setContactEmail(user.email || "");
      setContactName(user.displayName || user.email?.split("@")[0] || "");
    }
  }, [user?.uid, user?.email, user?.displayName]);

  const faqsList = [
    {
      q: "How does the Treadmill Walk 12-30-3 function?",
      a: "Treadmill Walk 12-30-3 is a globally verified protocol: 12% incline gradient, 3.0 mph speed pace, for 30 minutes continuous. This targets local fat oxidation directly, bypassing standard systemic glycogen burn while protecting knee joints from impact damage."
    },
    {
      q: "How secure is my subscription status and account data?",
      a: "All subscription and training history is securely saved within our cloud infrastructure using standard industrial AES-256 equivalent socket layers. We do not hold or process any billing credentials directly on our platforms. Your profile is kept entirely private and can be closed or cleared anytime."
    },
    {
      q: "What is the differences between Free and Premium memberships?",
      a: "Free members have standard access to base movements and basic progress logging. Premium members unlock our full 1,200+ scaled fitness database, complete HD anatomical movement loops with 0.5x Slow and 3s Eccentric coaching models, custom V-Taper curriculums, and unlimited AI coach calibrations."
    },
    {
      q: "Can I cancel or alter my multi-month selections?",
      a: "Absolutely. Standard multi-month selections are valid for the selected calendar span and are not bound by long-term legal liabilities. You can upgrade, downgrade, or return to the free athlete tier without any extra administrative penalties."
    },
    {
      q: "Are meal recommendation profiles customizable for local foods?",
      a: "Yes! Our intelligence systems understand regional food databases (including high-protein staples such as egg whites, plantains, lean beef, beans, local greens, and fish). The macros are calibrated dynamically onto your current biological weight targets."
    }
  ];

  return (
    <div id="education-view-root" className="bg-transparent text-foreground min-h-screen relative font-sans">
      <GymPageBackdrop />

      <MorningWorkoutBanner
        onNavigateToProgram={(progId) => {
          if (progId === "belly_fat_shred") setView("belly-fat-shred");
          else if (progId === "lifestyle_academy") setView("lifestyle-academy");
          else if (progId === "women_confidence_180") setView("women-confidence");
          else setView("home-workout-challenge");
        }}
      />

      {/* CONTINUATION SECTION (IF ENROLLED) */}
      {activeJoinedPrograms.length > 0 && (
        <section id="continue-program-section" className="py-6 sm:py-8 bg-background border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <ContinueProgramTracker onNavigate={setView} />
          </div>
        </section>
      )}

      {/* COMPACT LINK STRIP TO OFFICIAL STORE & PRINTABLE PDF JOURNALS (REPLACES REMOVED MERCHANDISE GRID) */}
      <section className="py-4 bg-white dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-[#666666] dark:text-[#A3A3A3]">
            Looking for official lifting gear or printable workout journals?
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setView("store")}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/60 text-xs font-black uppercase text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#E53935]" />
              <span>Visit Official Store</span>
              <ArrowRight className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => setView("printable-pdfs")}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.06] border border-[#E5E5E5] dark:border-white/10 hover:border-[#D4AF37]/60 text-xs font-black uppercase text-[#171717] dark:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Printable PDF Journals</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      </section>

      <EducationHeroAndSpotlight setView={setView} />

      {/* 1.2 HD WORKOUT COACHING STREAM */}
      <section id="hd-video-stream" className="py-20 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-3xl mx-auto mb-16 space-y-3">
            <span className="text-[10px] font-sans font-black tracking-[0.25em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase inline-block">
              HD WORKOUT PREVIEW
            </span>
            <h2 className="text-3xl sm:text-4xl font-sans font-black tracking-tight text-[#171717] dark:text-white uppercase">
              ALEXFITNESSHUB <span className="text-[#E53935]">HD TRAINING STREAM</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#666666] dark:text-[#A3A3A3] max-w-lg mx-auto leading-relaxed font-sans">
              Examine real-time biomechanics under perfect studio lighting. Learn correct hip hinge depth, chest contraction lines, and eccentric deceleration ratios.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-8 bg-[#F7F7F7] dark:bg-white/[0.04] rounded-3xl p-4 border border-[#E5E5E5] dark:border-white/10 shadow-lg dark:shadow-2xl flex flex-col justify-between">
              <div>
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black shadow-inner border border-[#E5E5E5] dark:border-white/10">
                  <OptimizedImage
                    src="/images/hero-athlete-shred.png"
                    alt="AlexFitnessHub HD Training Stream"
                    aspectRatio="16/9"
                    className="w-full h-full object-cover opacity-100"
                  />

                  <div className="absolute top-4 left-4 bg-[#E53935] text-white text-[9px] font-sans font-black tracking-widest px-3 py-1 rounded-md uppercase shadow">
                    ACTIVE INSTRUCTOR FEED
                  </div>

                  <div className="absolute bottom-4 left-4 bg-black/80 backdrop-blur-md p-3 rounded-xl border border-white/10 text-white text-[10px] space-y-1 text-left">
                    <p className="font-black uppercase tracking-wider text-white">CURRENT FOCUS: SLOW LATERAL SHIFT</p>
                    <div className="flex gap-4 font-mono text-[9px] text-neutral-300">
                      <span>TIME: 00:14 / 00:30</span>
                      <span>TEMPO: 3-0-1-1</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 text-left space-y-2">
                  <h3 className="text-lg font-sans font-black text-[#E53935] uppercase">
                    ECCENTRIC TENSION OVERVIEW: LATERAL CARDIO KETTLEBELL
                  </h3>
                  <p className="text-xs text-[#444444] dark:text-[#A3A3A3] leading-relaxed font-sans">
                    Watch the hips shift backward cleanly to maximize hamstring leverage and posterior chain load distribution. This specific form safely locks the lumbar spine to target core stabilization while accelerating local heart-rate fat oxidation.
                  </p>
                </div>
              </div>

              <div className="mt-6 pt-5 border-t border-[#E5E5E5] dark:border-white/10 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
                <div className="p-3 bg-white dark:bg-white/[0.04] rounded-xl border border-[#E5E5E5] dark:border-white/10 text-left">
                  <span className="block text-[8px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-wider">HEART RATE GOAL</span>
                  <p className="text-sm font-sans font-black text-[#E53935] uppercase">135 - 155 BPM</p>
                </div>
                <div className="p-3 bg-white dark:bg-white/[0.04] rounded-xl border border-[#E5E5E5] dark:border-white/10 text-left">
                  <span className="block text-[8px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-wider">TARGET MUSCLE</span>
                  <p className="text-sm font-sans font-black text-emerald-600 dark:text-emerald-400 uppercase">VISCERAL GLUTE / CORES</p>
                </div>
                <div className="p-3 bg-white dark:bg-white/[0.04] rounded-xl border border-[#E5E5E5] dark:border-white/10 text-left">
                  <span className="block text-[8px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-wider">EST. FAT SHRED RATIO</span>
                  <p className="text-sm font-sans font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase">94% CAL / HR</p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-[#F7F7F7] dark:bg-white/[0.04] rounded-3xl p-6 border border-[#E5E5E5] dark:border-white/10 shadow-lg flex flex-col justify-between">
              <div className="space-y-4">
                <h4 className="text-xs font-sans font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37] tracking-wider pb-3 border-b border-[#E5E5E5] dark:border-white/10 text-left">
                  RECOMMENDED HD LIFT CHANNELS
                </h4>

                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 flex items-center gap-3 text-left">
                    <div className="w-8 h-8 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white fill-current" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-emerald-700 dark:text-emerald-400">12-30-3 LIPOLYSIS WALK</p>
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-200/80 leading-none mt-0.5">Cardio Zone 2 | Target Belly Adipose</p>
                    </div>
                  </div>

                  <div onClick={() => setView("workout-videos")} className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 bg-white dark:bg-white/[0.04] flex items-center gap-3 text-left transition cursor-pointer">
                    <div className="w-8 h-8 rounded-full bg-[#171717] dark:bg-black hover:bg-[#E53935] border border-neutral-700 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">CHEST FLYES ISOLATION</p>
                      <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-none mt-0.5">Continuous Cable Tension | 3s Hold</p>
                    </div>
                  </div>

                  <div onClick={() => setView("workout-videos")} className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 bg-white dark:bg-white/[0.04] flex items-center gap-3 text-left transition cursor-pointer">
                    <div className="w-8 h-8 rounded-full bg-[#171717] dark:bg-black hover:bg-[#E53935] border border-neutral-700 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">LAT COLUMNS DEEP ROW</p>
                      <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-none mt-0.5">Rhomboid Flexion | Strict Elbow Sweep</p>
                    </div>
                  </div>

                  <div onClick={() => setView("workout-videos")} className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/50 bg-white dark:bg-white/[0.04] flex items-center gap-3 text-left transition cursor-pointer">
                    <div className="w-8 h-8 rounded-full bg-[#171717] dark:bg-black hover:bg-[#E53935] border border-neutral-700 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">DEPTH SQUATS ALIGNMENT</p>
                      <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-none mt-0.5">Full Hip Crease Clearance | Safe Quadriceps</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-[#E5E5E5] dark:border-white/10">
                <button
                  onClick={() => setView("workout-videos")}
                  className="w-full py-3 afh-btn-red-glow text-white font-sans font-black text-xs uppercase rounded-xl transition duration-200 cursor-pointer"
                >
                  EXPLORE FULL VIDEO ARCHIVE
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 1.3 INTERACTIVE LIFESTYLE & EXERCISE DIRECTORY */}
      <section id="lifestyle-exercise-directory" className="py-24 bg-[#F7F7F7] dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-16 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              NAVIGATIONAL HUB
            </span>
            <h2 className="text-3xl sm:text-4xl font-sans font-black tracking-tight text-[#171717] dark:text-white uppercase">
              CHOOSE YOUR <span className="text-[#E53935]">ATHLETIC PATHWAY</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#666666] dark:text-[#A3A3A3] max-w-lg mx-auto leading-relaxed">
              Click on any directory target below to instantly redirect to targeted training libraries, nutrition macro profiles, or physical video walkthroughs.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div
              onClick={() => setView("library")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-white/10 bg-white dark:bg-white/[0.04] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#101014] border-b border-[#E5E5E5] dark:border-white/10">
                <OptimizedImage
                  src="/images/hero-gym-facility.png"
                  alt="Elite Exercise Library"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-transparent text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-[#E53935] uppercase">
                    1,200+ DRILLS
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    EXERCISE LIBRARY
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-normal line-clamp-2">
                    Complete muscle contraction drills, equipment targets, and slow tempo setups.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  EXPLORE DRILLS <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>

            <div
              onClick={() => setView("nutrition")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-white/10 bg-white dark:bg-white/[0.04] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#101014] border-b border-[#E5E5E5] dark:border-white/10">
                <OptimizedImage
                  src="/images/nutrition-meal-calibrator.png"
                  alt="Macro & Meal Planner"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-transparent text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-emerald-600 dark:text-emerald-400 uppercase">
                    LOCAL INGREDIENTS
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    NUTRITION PORTAL
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-normal line-clamp-2">
                    Calibrate plantains, beans, egg whites, and clean fish for macro targets.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  CALIBRATE DIET <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>

            <div
              onClick={() => setView("workout-videos")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-white/10 bg-white dark:bg-white/[0.04] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#101014] border-b border-[#E5E5E5] dark:border-white/10">
                <OptimizedImage
                  src="/images/belly-fat-shred-hero.png"
                  alt="Form Technique Videos"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-transparent text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-[#9A7B1C] dark:text-[#D4AF37] uppercase">
                    HD VISUALS
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    TECHNIQUE SHOWCASE
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-normal line-clamp-2">
                    0.5x slow-motion loops demonstrating exact eccentric biomechanics.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  LAUNCH CHANNEL <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>

            <div
              onClick={() => setView("coach")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-white/10 bg-white dark:bg-white/[0.04] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#101014] border-b border-[#E5E5E5] dark:border-white/10">
                <OptimizedImage
                  src="/images/alex-fitness-coach.png"
                  alt="AI Coach Consultation"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-transparent text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-emerald-600 dark:text-emerald-400 uppercase">
                    GEMINI CALIBRATED
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    GEMINI AI CHAT
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-[#A3A3A3] leading-normal line-clamp-2">
                    Acquire direct posture tuning, customized cardio plans, and meal corrections instantly.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  CHAT WITH COACH <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 1.5 INTERACTIVE PLATFORM TECHNIQUE GUIDE */}
      <section id="technique-walkthrough" className="py-24 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-16 space-y-3">
            <span className="text-[10px] font-mono font-bold tracking-[0.25em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase inline-block">
              MASTER YOUR MECHANICS
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              How to Use <span className="text-[#E53935]">AlexFitnessHub</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#666666] dark:text-[#A3A3A3] max-w-lg mx-auto leading-relaxed font-sans">
              Unlock the secrets of perfect lifting technique and whole-body biomechanical accuracy in three simple steps.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid md:grid-cols-3 gap-8 relative">
            <div className="bg-[#F7F7F7] dark:bg-white/[0.04] p-8 rounded-3xl border border-[#E5E5E5] dark:border-white/10 relative shadow-sm dark:shadow-lg hover:border-[#D4AF37]/40 transition-all duration-300 flex flex-col justify-between group">
              <div className="absolute top-6 right-8 text-4xl font-black text-[#E5E5E5] dark:text-neutral-800 font-mono group-hover:text-[#E53935]/20 transition-colors font-sans">01</div>
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E53935]/15 text-[#E53935] flex items-center justify-center border border-[#E53935]/30">
                  <Flame className="w-6 h-6" />
                </div>
                <h3 className="text-base font-black uppercase text-[#171717] dark:text-white tracking-tight font-display">Search for Exercises</h3>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                  Head over to our <strong className="text-[#171717] dark:text-white">Workout Library</strong> to search and filter over 1,200+ specific kinesis exercises and muscle group isolation drills curated by our clinical experts.
                </p>
              </div>
              <button
                onClick={() => setView("library")}
                className="mt-6 w-full py-2.5 bg-[#E53935] hover:bg-[#D50000] text-white rounded-xl text-[10px] font-bold tracking-wider uppercase transition-colors font-mono cursor-pointer"
              >
                Go to Library
              </button>
            </div>

            <div className="bg-[#F7F7F7] dark:bg-white/[0.04] p-8 rounded-3xl border border-[#E5E5E5] dark:border-white/10 relative shadow-sm dark:shadow-lg hover:border-[#D4AF37]/40 transition-all duration-300 flex flex-col justify-between group">
              <div className="absolute top-6 right-8 text-4xl font-black text-[#E5E5E5] dark:text-neutral-800 font-mono group-hover:text-[#D4AF37]/20 transition-colors font-sans">02</div>
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 text-[#9A7B1C] dark:text-[#D4AF37] flex items-center justify-center border border-[#D4AF37]/30">
                  <Play className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black uppercase text-[#171717] dark:text-white tracking-tight font-display">Study the Video Technique</h3>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                  Watch ultra-clear, high-definition motion loops demonstrating exact physical setup, muscle activation points, and tempo rules on our dedicated video page.
                </p>
              </div>
              <button
                onClick={() => setView("workout-videos")}
                className="mt-6 w-full py-2.5 bg-white dark:bg-white/[0.06] hover:bg-[#D4AF37] hover:text-black text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-white/15 rounded-xl text-[10px] font-bold tracking-wider uppercase transition-colors font-mono cursor-pointer"
              >
                Watch Videos
              </button>
            </div>

            <div className="bg-[#F7F7F7] dark:bg-white/[0.04] p-8 rounded-3xl border border-[#E5E5E5] dark:border-white/10 relative shadow-sm dark:shadow-lg hover:border-[#D4AF37]/40 transition-all duration-300 flex flex-col justify-between group">
              <div className="absolute top-6 right-8 text-4xl font-black text-[#E5E5E5] dark:text-neutral-800 font-mono group-hover:text-emerald-500/20 transition-colors font-sans">03</div>
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black uppercase text-[#171717] dark:text-white tracking-tight font-display">Lock Form &amp; Track Progress</h3>
                <p className="text-xs text-[#666666] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                  Apply advanced coaching tips during your lifting sessions. Save exercises, monitor slow eccentric phases, and track training targets in real-time.
                </p>
              </div>
              <button
                onClick={() => setView("saved-exercises")}
                className="mt-6 w-full py-2.5 bg-white dark:bg-white/[0.06] hover:bg-emerald-600 hover:text-white text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-white/15 rounded-xl text-[10px] font-bold tracking-wider uppercase transition-colors font-mono cursor-pointer"
              >
                Saved Exercises
              </button>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 2. ALTERNATING ROW SECTIONS: CLINICAL METHODOLOGY */}
      <section id="why-choose-us" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-16 sm:mb-20 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              CLINICAL STANDARDS
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              REVOLUTIONIZING <span className="text-[#E53935]">PERFORMANCE</span>
            </h2>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="space-y-16 sm:space-y-20">
            <div className="flex flex-col md:flex-row items-center gap-8 md:gap-16">
              <div className="w-20 h-20 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#E53935]/20">
                <Flame className="w-10 h-10 text-white" />
              </div>
              <div className="space-y-3 text-center md:text-left">
                <h3 className="text-xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  1,200+ <span className="text-[#E53935]">Kinesis Blueprints</span>
                </h3>
                <p className="text-sm text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                  Deploy targeted kinesis movements charted with high-resolution anatomical guides, custom equipment splits, and precise intensity thresholds. Perfect for breaking physical plateaus.
                </p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row-reverse items-center gap-8 md:gap-16">
              <div className="w-20 h-20 rounded-full bg-white dark:bg-white/[0.06] border border-[#D4AF37]/40 text-[#9A7B1C] dark:text-white flex items-center justify-center shrink-0 shadow-lg">
                <Zap className="w-10 h-10 text-[#9A7B1C] dark:text-[#D4AF37]" />
              </div>
              <div className="space-y-3 text-center md:text-left">
                <h3 className="text-xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Smart <span className="text-[#E53935]">Diet Calibration</span>
                </h3>
                <p className="text-sm text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                  Our precision nutrition systems understand localized African staples (plantains, boiled yams, beans, fish indexes) and calibrate them perfectly matching your physical weight targets.
                </p>
              </div>
            </div>

            <div className="flex flex-col md:flex-row items-center gap-8 md:gap-16">
              <div className="w-20 h-20 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#E53935]/20">
                <Shield className="w-10 h-10 text-white" />
              </div>
              <div className="space-y-3 text-center md:text-left">
                <h3 className="text-xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Industrial-Grade <span className="text-[#E53935]">Account Security</span>
                </h3>
                <p className="text-sm text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                  Seamless premium subscription activations guarded by standard enterprise security. Cancel, extend, or alter settings instantly with total transparent local management.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 3. SHOWCASE OF CATEGORIES SECTION */}
      <section id="categories-segment" className="py-20 sm:py-24 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-14 sm:mb-16 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              PHYSIQUE INDEX
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              TRAINING <span className="text-[#E53935]">SPECIALIZATION</span>
            </h2>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {workoutCategories.map((cat) => (
              <div
                key={cat.id}
                className="group relative rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-white/10 bg-white dark:bg-white/[0.04] shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300 flex flex-col justify-between h-[360px]"
              >
                <div className="h-44 w-full overflow-hidden relative bg-[#F0F0F2] dark:bg-[#101014]">
                  <OptimizedImage
                    src={cat.image}
                    alt={cat.title}
                    aspectRatio="16/9"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 filter brightness-105"
                  />
                  <span className="absolute top-3 left-3 bg-black/90 border border-white/15 text-[#D4AF37] text-[9px] font-sans font-black tracking-wider px-2.5 py-1 rounded-md uppercase z-20 shadow-sm">
                    {cat.tag}
                  </span>
                  <span className="absolute bottom-3 right-3 bg-[#E53935] text-white text-[10px] font-sans font-black px-2.5 py-1 rounded-md z-20 shadow-sm">
                    {cat.exercises}
                  </span>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div className="space-y-1 text-left">
                    <h4 className="font-display font-black text-sm text-[#171717] dark:text-white uppercase leading-snug">
                      {cat.title}
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-normal line-clamp-2">
                      {cat.desc}
                    </p>
                  </div>

                  <button
                    onClick={() => setView("library")}
                    className="mt-4 w-full min-h-[44px] py-2.5 bg-[#F7F7F7] dark:bg-white/[0.06] hover:bg-[#E53935] text-[#171717] dark:text-white hover:text-white border border-[#E5E5E5] dark:border-white/10 rounded-xl text-[10px] font-sans font-black uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>Deploy Routine</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* 3.5 CLINICALLY STRUCTURED TRAINING PROGRAMS & FEATURED CHALLENGES */}
      <section id="programs-curriculum" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-3xl mx-auto mb-12 space-y-3">
            <span className="text-[10px] font-sans font-black tracking-[0.25em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase inline-block">
              COMPLETE ROADMAP DIRECTORY
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              STRUCTURED PROGRAMS <span className="text-[#E53935]">&amp; HOW THEY WORK</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-[#A3A3A3] max-w-2xl mx-auto leading-relaxed font-sans font-normal">
              Every body has distinct physiological demands. Explore our certified curriculums designed to eliminate guesswork, accelerate fat oxidation, and build lasting strength safely.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          {/* Flagship Challenge Visual Showcase (Reusing Section 5.2 card artwork with safe fallbacks) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-12">
            {FEATURED_SHOWCASE_PROGRAMS.map((prog) => (
              <button
                key={prog.id}
                type="button"
                onClick={() => setView(prog.targetView)}
                className="group relative h-[132px] rounded-2xl overflow-hidden bg-white dark:bg-[#101014] border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]/70 text-left shadow-md transition-all cursor-pointer"
              >
                <div className="absolute inset-y-0 right-0 w-[56%] overflow-hidden">
                  <OptimizedImage
                    src={prog.image}
                    fallbackSrc=""
                    alt={prog.title}
                    width={800}
                    height={500}
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-white via-white/75 dark:from-[#101014] dark:via-[#101014]/70 to-transparent pointer-events-none" />
                </div>
                <div className="relative z-10 h-full p-4 flex flex-col justify-between max-w-[66%]">
                  <span className="text-[9px] font-mono font-black uppercase tracking-wider text-[#E53935]">
                    {prog.badge}
                  </span>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-tight leading-tight text-[#171717] dark:text-white line-clamp-2">
                      {prog.title}
                    </h3>
                    <p className="text-[11px] text-[#666666] dark:text-[#A3A3A3] mt-1 line-clamp-1">
                      {prog.tagline}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {PROGRAMS.map((program) => {
              const totalDays = (program.schedule && program.schedule.length) || 7;
              const isBellyFat = program.id === "5-month-belly-fat" || program.id === "belly_fat_shred";

              const programBenefits: Record<string, { label: string; desc: string }[]> = {
                "immortal_90": [
                  { label: "Continuous 7-Day Split", desc: "Push, Pull, Legs, Cardio/Mobility, Upper Body, Conditioning & Active Recovery." },
                  { label: "Hypertrophy & Strength", desc: "Targeted progressive overload for complete athletic muscle definition." },
                  { label: "Zero Guesswork Architecture", desc: "Standardized cycle with integrated 5-10km cardio intervals." }
                ],
                "women_confidence": [
                  { label: "Glute & Posterior Chain Focus", desc: "Dedicated glute, hamstring, and quad sculpting without bulky fatigue." },
                  { label: "Hourglass & Core Tightening", desc: "Transverse abdominal bracing, posture restoration, and waist sculpting." },
                  { label: "Progressive Stamina & Vitality", desc: "Integrated mobility and low-impact cardiovascular conditioning." }
                ],
                "belly_fat_shred": [
                  { label: "Visceral Fat Oxidation", desc: "Systematically targets stubborn deep organ fat and lower pouch." },
                  { label: "Transverse Core Strength", desc: "Flattens waistline and reinforces abdominal wall bracing." },
                  { label: "Zone 2 Incline Protocol", desc: "Maximizes metabolic burn while preserving joint integrity." }
                ],
                "home_180": [
                  { label: "Zero-Equipment Calisthenics", desc: "Push-up progressions, squats, lunges, and full-body athletic conditioning." },
                  { label: "Dedicated Men & Women Tracks", desc: "Tailored movement variations for upper body push/pull or glute/posture focus." },
                  { label: "Unbreakable 180-Day Habit", desc: "Structured 7-day cyclical split built for maximum compliance at home." }
                ],
                "posture_vitality": [
                  { label: "Scapular & Thoracic Mobility", desc: "Reverses desk slouch, forward head posture, and rounded shoulders." },
                  { label: "Pelvic & Lumbar Stability", desc: "Decompresses lower back, strengthens deep transverse abdominals." },
                  { label: "Systemic Decompression", desc: "Deep diaphragmatic breathing, spinal flows, and joint preservation." }
                ],
                "lifestyle_academy": [
                  { label: "Desk Bound Antidote", desc: "Specific counter-movements to eliminate chronic sitting stiffness." },
                  { label: "Cardio & Circulation Baseline", desc: "Brisk walking protocols and dynamic flows to elevate energy." },
                  { label: "Joint Longevity & Resilience", desc: "Strengthens stabilizing muscles for pain-free daily living." }
                ],
                "5-month-belly-fat": [
                  { label: "Visceral Fat Oxidation", desc: "Systematically targets stubborn deep organ fat and lower pouch." },
                  { label: "Transverse Core Strength", desc: "Flattens waistline and reinforces abdominal wall bracing." },
                  { label: "Zone 2 Incline Protocol", desc: "Maximizes metabolic burn while preserving joint integrity." }
                ],
                "30-day-challenge": [
                  { label: "Daily Habit Consistency", desc: "Builds unbreakable 30-day exercise discipline." },
                  { label: "Cardiovascular Stamina", desc: "Elevates VO2 max, lung capacity, and daily energy." },
                  { label: "Zero Equipment Friction", desc: "High-adherence home routines tailored for rapid compliance." }
                ],
                "7-day-quick-burn": [
                  { label: "Rapid Calorie Deficit", desc: "High-intensity bursts in just 15 minutes a day." },
                  { label: "EPOC Afterburn Effect", desc: "Elevates resting metabolic rate for hours post-workout." },
                  { label: "Time-Optimized Structure", desc: "Engineered for busy professionals with packed schedules." }
                ],
                "women-confidence-180": [
                  { label: "Glute & Hip Shaping", desc: "Progressive overload targeting gluteus maximus & medius." },
                  { label: "Hourglass Waist Toning", desc: "Stomach vacuums and deep transverse core compression." },
                  { label: "Scapular Alignment", desc: "Opens tight chest, pulls back shoulders, and elevates posture." }
                ],
                "athletic-conditioning-hybrid": [
                  { label: "Explosive Power & Torque", desc: "Kettlebell swings, cleans, and rotational velocity." },
                  { label: "Unbreakable Work Capacity", desc: "Blends sprint conditioning with functional structural carries." },
                  { label: "Real-World Athleticism", desc: "Prevents sport-related injuries and corrects muscular imbalances." }
                ],
                "bodyweight-training": [
                  { label: "Relative Strength Mastery", desc: "Progressions for push-ups, dips, levers, and pull-ups." },
                  { label: "Zero Equipment Needed", desc: "Transform anywhere leveraging bodyweight physics." },
                  { label: "Tendon & Scapular Health", desc: "Strengthens connective tissues and stabilizing joints." }
                ],
                "core-strength": [
                  { label: "Spinal Decompression", desc: "Protects lower back, stabilizes lumbar, and corrects tilt." },
                  { label: "Transverse Wall Bracing", desc: "Forms a rigid, functional anatomical weight belt." },
                  { label: "Posture & Pelvic Balance", desc: "Eliminates anterior pelvic tilt and slouching habits." }
                ],
                "functional-mobility-longevity": [
                  { label: "Hip & Thoracic Mobility", desc: "Unlocks stiff desk-bound hips and rigid thoracic spines." },
                  { label: "Pain-Free Movement", desc: "Eliminates morning stiffness and reduces joint friction." },
                  { label: "Parasympathetic Recovery", desc: "Lowers cortisol, relieves stress, and boosts sleep quality." }
                ],
                "beginner-muscle-building": [
                  { label: "Foundational Hypertrophy", desc: "Constructs dense muscle tissue with proven compound lifts." },
                  { label: "Kinetic Motor Patterns", desc: "Ingrains proper barbell and dumbbell lifting technique." },
                  { label: "Joint & Tendon Armor", desc: "Safely strengthens connective tissues for heavy lifting." }
                ],
                "advanced-hypertrophy": [
                  { label: "Maximum Fiber Recruitment", desc: "Slow eccentrics and mechanical tension to trigger growth." },
                  { label: "Metabolic Stress & Pump", desc: "Dropsets and controlled fatigue for peak sarcoplasmic volume." },
                  { label: "Symmetric Muscle Balance", desc: "Eliminates side-to-side imbalances and weaknesses." }
                ],
                "fat-loss": [
                  { label: "Accelerated Caloric Burn", desc: "High metabolic output circuits to melt excess adipose tissue." },
                  { label: "Lean Muscle Retention", desc: "Ensures weight loss comes strictly from body fat, not muscle." },
                  { label: "Insulin Sensitivity", desc: "Optimizes nutrient partitioning and glucose handling." }
                ],
                "strength": [
                  { label: "Neural Drive & Power", desc: "Maximizes motor unit recruitment on squat, bench, and deadlift." },
                  { label: "Absolute 1RM Progression", desc: "Systematic percentage-based overload for elite personal records." },
                  { label: "Bone Density & Rigidity", desc: "Heavy axial loading strengthens skeletal framework." }
                ],
                "womens-fitness": [
                  { label: "Full Body Curve Toning", desc: "Sculpts athletic glutes, toned arms, and core definition." },
                  { label: "Core & Pelvic Floor Strength", desc: "Functional stabilization for daily vitality." },
                  { label: "Joint-Friendly Low Impact", desc: "Protects knees and lower back while sculpting shape." }
                ],
                "home-workouts": [
                  { label: "Living Room Convenience", desc: "100% executable anywhere with zero equipment barriers." },
                  { label: "Full Body Conditioning", desc: "Total body engagement in condensed, efficient sessions." },
                  { label: "Metabolic Agility", desc: "Boosts cardiovascular capacity and day-to-day stamina." }
                ],
                "gym-workouts": [
                  { label: "Machine & Free-Weight Mastery", desc: "Optimal joint setups for cables, barbells, and machines." },
                  { label: "Progressive Overload Tracking", desc: "Calibrated micro-loading for continuous strength gains." },
                  { label: "Comprehensive Muscle Split", desc: "Targeted push, pull, and leg divisions for complete build." }
                ],
                "military-training": [
                  { label: "Tactical Combat Fitness", desc: "High-rep pull-ups, sprint drills, and endurance conditioning." },
                  { label: "Mental Toughness & Grit", desc: "Builds unyielding psychological stamina under physical stress." },
                  { label: "Aerobic & Anaerobic Mastery", desc: "Performs at peak across both sprints and long-duration rucks." }
                ]
              };

              const currentBenefits = programBenefits[program.id] || [
                { label: "Physiological Adaptation", desc: "Engineered for progressive overload and metabolic optimization." },
                { label: "Joint Safety Protocol", desc: "Biomechanically verified movement angles prevent injury." },
                { label: "Sustainable Habit Loop", desc: "Phased rotations ensure consistent, measurable weekly progress." }
              ];

              return (
                <div
                  key={program.id}
                  className="bg-white dark:bg-white/[0.04] rounded-3xl border border-[#E5E5E5] dark:border-white/10 overflow-hidden shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300 flex flex-col justify-between group text-left"
                >
                  <div className="p-6 sm:p-7 space-y-5">
                    <div className="flex items-center justify-between gap-2 border-b border-[#E5E5E5] dark:border-white/10 pb-4">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-md text-[9px] font-mono font-black uppercase tracking-wider bg-[#F7F7F7] dark:bg-white/[0.06] text-[#444444] dark:text-neutral-300 border border-[#E5E5E5] dark:border-white/10">
                          {program.category}
                        </span>
                        {program.isPremium ? (
                          <span className="px-2 py-1 rounded-md text-[9px] font-mono font-black uppercase tracking-wider bg-[#E53935] text-white flex items-center gap-1 shadow-xs">
                            <Crown className="w-3 h-3 fill-current" />
                            Premium
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded-md text-[9px] font-mono font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs">
                            Free Access
                          </span>
                        )}
                      </div>

                      {(() => {
                        const dur = programDurations.get(program.id) || calculateProgramWorkoutDuration(program.id, exercises);
                        return (
                          <div className="flex items-center gap-2 text-[#666666] dark:text-[#A3A3A3] font-mono text-[10px]" title={dur.calculationSummary}>
                            <span className="font-bold flex items-center gap-1 text-[#171717] dark:text-white">
                              <Clock className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                              {dur.formatted}
                            </span>
                            <span>•</span>
                            <span className="font-bold text-[#E53935]">
                              {dur.totalSets} Sets
                            </span>
                            <span>•</span>
                            <span className="font-bold uppercase text-[#666666] dark:text-[#A3A3A3]">
                              {program.difficulty}
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="font-display font-black text-xl text-[#171717] dark:text-white uppercase leading-tight group-hover:text-[#E53935] transition-colors">
                        {program.name}
                      </h4>
                      <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                        {program.description}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 space-y-3">
                      <div className="flex items-center gap-1.5 text-[#9A7B1C] dark:text-[#D4AF37] text-[10px] font-mono font-black uppercase tracking-wider">
                        <Target className="w-3.5 h-3.5" />
                        <span>Primary Outcomes &amp; Benefits</span>
                      </div>
                      <ul className="space-y-2 text-xs text-[#444444] dark:text-neutral-300 font-sans">
                        {currentBenefits.map((b, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                            <span className="leading-snug">
                              <strong className="text-[#171717] dark:text-white font-bold">{b.label}:</strong> {b.desc}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5 pt-1">
                      <div className="text-[10px] font-mono text-[#666666] dark:text-[#A3A3A3] font-bold uppercase">
                        Curriculum Structure ({totalDays} Phased Rotations):
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-[#444444] dark:text-neutral-300">
                        {(program.schedule || []).slice(0, 3).map((sch, sIdx) => (
                          <span
                            key={sIdx}
                            className="px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-white/[0.05] text-[#444444] dark:text-neutral-300 border border-[#E5E5E5] dark:border-white/10"
                          >
                            {(sch.focus || sch.day || "Day").split(":")[0]}
                          </span>
                        ))}
                        {totalDays > 3 && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-white/[0.05] text-[#666666] dark:text-[#A3A3A3] border border-[#E5E5E5] dark:border-white/10">
                            +{totalDays - 3} more phases
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="p-6 sm:p-7 pt-0">
                    <button
                      onClick={() => {
                        if (isBellyFat || program.id === "belly_fat_shred") {
                          setView("belly-fat-shred");
                        } else if (program.id === "women-confidence-180" || program.id === "women_confidence") {
                          setView("women-confidence");
                        } else if (program.id === "home-workout-challenge-180" || program.id === "home_180" || program.id === "home-workout-challenge") {
                          setView("home-workout-challenge");
                        } else if (program.id === "immortal_90" || program.id === "challenges" || program.id === "30-day-challenge" || program.id === "7-day-quick-burn" || program.id === "athletic-conditioning-hybrid") {
                          setView("immortal-90");
                        } else if (program.id === "lifestyle_academy" || program.id === "lifestyle-academy") {
                          setView("lifestyle-academy");
                        } else {
                          setView("library");
                        }
                      }}
                      className={`w-full min-h-[44px] py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
                        isBellyFat || program.id === "belly_fat_shred"
                          ? "afh-btn-red-glow text-white"
                          : "bg-[#F7F7F7] dark:bg-white/[0.06] hover:bg-[#E53935] text-[#171717] dark:text-white hover:text-white border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935]"
                      }`}
                    >
                      <span>{isBellyFat || program.id === "belly_fat_shred" ? "Launch 5-Month Melt" : "Start This Program"}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-16 p-8 rounded-3xl bg-gradient-to-r from-[#0A0A0A] via-[#121216] to-[#0A0A0A] text-white border border-white/10 flex flex-col md:flex-row items-center justify-between gap-6 text-left shadow-xl relative overflow-hidden">
            <div className="absolute right-0 top-0 w-72 h-72 bg-[#E53935]/10 rounded-full blur-3xl pointer-events-none" />

            <div className="space-y-2 max-w-2xl relative z-10">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-mono font-bold uppercase tracking-wider">
                <Shield className="w-4 h-4 text-emerald-400" />
                <span>100% Biomechanically Verified</span>
              </div>
              <h4 className="text-xl sm:text-2xl font-display font-black uppercase tracking-tight text-white">
                Not Sure Which Program Matches Your Goal?
              </h4>
              <p className="text-xs sm:text-sm text-[#A3A3A3] font-sans leading-relaxed">
                Take our AI-assisted Physique Assessment or chat with our automated Gemini coach to formulate your ideal nutrition deficit, macro ratios, and program schedule.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0 relative z-10 w-full md:w-auto">
              <button
                onClick={() => setView("bmiCalculator")}
                className="w-full sm:w-auto py-3.5 px-6 rounded-2xl afh-btn-red-glow text-white font-sans font-black text-xs uppercase tracking-wider transition duration-200 cursor-pointer flex items-center justify-center gap-2 border-0"
              >
                <Activity className="w-4 h-4" />
                <span>Calculate Body Stats &amp; Macros</span>
              </button>
              <button
                onClick={() => setView("coach")}
                className="w-full sm:w-auto py-3.5 px-5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-mono font-bold text-xs uppercase tracking-wider transition duration-200 cursor-pointer flex items-center justify-center gap-2 border border-white/10"
              >
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                <span>Ask AI Coach</span>
              </button>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 4. PREMIUM INSTRUMENTS SECTION */}
      <section className="py-20 sm:py-24 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-14 sm:mb-16 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              PREMIUM UTILITIES
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              HIGH PERFORMANCE <span className="text-[#E53935]">FEATURES</span>
            </h2>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="p-6 bg-[#F7F7F7] dark:bg-white/[0.04] rounded-2xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-[#E53935] flex items-center justify-center text-white mb-5">
                <Play className="w-4 h-4 fill-current" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">0.5x Slow Biomechanics</h4>
              <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                Observe precision muscle insertions with ultra-slow performance playback. Lock perfect concentric angles easily.
              </p>
            </div>

            <div className="p-6 bg-[#F7F7F7] dark:bg-white/[0.04] rounded-2xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#D4AF37] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-white/[0.06] border border-[#D4AF37]/40 flex items-center justify-center text-[#9A7B1C] dark:text-[#D4AF37] mb-5">
                <Flame className="w-4 h-4" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">3s Eccentric Guidance</h4>
              <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                Focus on high-tension eccentric phases with dynamic countdown tools. Maximize motor unit recruitment safely.
              </p>
            </div>

            <div className="p-6 bg-[#F7F7F7] dark:bg-white/[0.04] rounded-2xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#E53935] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-[#E53935] flex items-center justify-center text-white mb-5">
                <Clipboard className="w-4 h-4 text-white" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">Anatomical Guides</h4>
              <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                Prevent joints from heavy strain. See crystal clear muscle activation layouts for back, legs, and shoulder splits.
              </p>
            </div>

            <div className="p-6 bg-[#F7F7F7] dark:bg-white/[0.04] rounded-2xl border border-[#E5E5E5] dark:border-white/10 hover:border-[#D4AF37] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-white/[0.06] border border-[#D4AF37]/40 flex items-center justify-center text-[#9A7B1C] dark:text-[#D4AF37] mb-5">
                <Shield className="w-4 h-4" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">Secured Access System</h4>
              <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans">
                Direct clearances with completely transparent renewals management. Start or change subscription terms instantly.
              </p>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 4.6 THE SCIENCE OF BELLY FAT OXIDATION & WEIGHT REDUCTION */}
      <section id="fat-loss-blueprint" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-16 space-y-3">
            <span className="text-[10px] font-sans font-black tracking-[0.25em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase inline-block">
              SCIENTIFIC METABOLIC TRUTH
            </span>
            <h2 className="text-3xl sm:text-4xl font-sans font-black tracking-tight text-[#171717] dark:text-white uppercase">
              HOW TO BURN BELLY FAT <span className="text-[#E53935]">&amp; LOSE WEIGHT</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-[#A3A3A3] max-w-lg mx-auto leading-relaxed font-sans font-normal">
              Banish useless fitness myths. Explore the clinical biochemistry of lipid mobilization and learn exactly how to shred deep visceral belly fat safely.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-7 bg-white dark:bg-white/[0.04] p-6 sm:p-10 rounded-3xl border border-[#E5E5E5] dark:border-white/10 text-left space-y-8">
              <h3 className="text-xl font-sans font-black uppercase text-[#171717] dark:text-white pb-3 border-b border-[#E5E5E5] dark:border-white/10">
                THE 4-PHASE LIPID MOBILIZATION PROTOCOL
              </h3>

              <div className="space-y-6">
                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    1
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Establish a Caloric Deficit Defensible Line
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                      Fat loss is governed by thermodynamics. You must consume 15% to 20% fewer calories than your Total Daily Energy Expenditure (TDEE). Our smart nutrition calibrator helps you customize this margin seamlessly using regional whole food staples.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    2
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Trigger Lipolysis with 12-30-3 Incline Cardio
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                      Walking at a 12% incline gradient, at 3.0 mph speed pace, for 30 minutes continuous, pushes your cardiovascular system into Heart Rate Zone 2 (approx. 65% of max HR). This maximizes fat oxidation rates while preserving knee and joint cartilage.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    3
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Prioritize High Eccentric-Tension Compound Lifts
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                      Isolating abs does not &quot;spot-reduce&quot; belly fat. Spot reduction is a biological impossibility. Instead, deploy heavy rows, depth squats, and chest presses. These activate major skeletal muscle groups, keeping insulin sensitivity high and resting metabolic rate elevated.
                    </p>
                  </div>
                </div>

                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    4
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Manage Cortisol, Satiety &amp; Sleep Cycles
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                      High cortisol stress levels force the endocrine system to store visceral fat in the lower stomach area. Protect your sleep schedule, focus on high-volume high-satiety foods (spinach, local beans, lean beef, boiled plantains), and hydrate with 3.5L of water daily.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-white/[0.04] p-8 sm:p-10 rounded-3xl border border-[#E5E5E5] dark:border-white/10 text-left flex flex-col justify-between relative overflow-hidden shadow-lg">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#E53935]/10 rounded-full blur-2xl" />

              <div className="space-y-6">
                <div className="flex items-center gap-2">
                  <Flame className="w-6 h-6 text-[#E53935]" />
                  <span className="font-sans font-black text-xs uppercase tracking-widest text-[#9A7B1C] dark:text-[#D4AF37]">FAT RECON PROFILE</span>
                </div>

                <div className="space-y-3">
                  <h4 className="text-lg font-sans font-black text-[#171717] dark:text-white uppercase leading-snug">
                    UNDERSTANDING VISCERAL ADIPOSE TISSUE
                  </h4>
                  <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-normal">
                    Visceral belly fat wraps around your inner organs. It is highly active metabolically but can be systematically metabolized by following a sustained deficit coupled with incline compound cardio.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 space-y-3">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-[#555555] dark:text-[#A3A3A3] font-sans font-normal">Cardio Incline Target:</span>
                    <span className="font-mono text-[#E53935] font-black">12% Gradient</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] border-t border-[#E5E5E5] dark:border-white/10 pt-2">
                    <span className="text-[#555555] dark:text-[#A3A3A3] font-sans font-normal">Protein Intake Minimum:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">2.0g per kg BW</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] border-t border-[#E5E5E5] dark:border-white/10 pt-2">
                    <span className="text-[#555555] dark:text-[#A3A3A3] font-sans font-normal">Lifting Session Goal:</span>
                    <span className="font-mono text-[#9A7B1C] dark:text-[#D4AF37] font-bold">3s Eccentric Sets</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 4.5 SOCIAL PROOF TESTIMONIALS */}
      <section id="social-proof" className="py-20 sm:py-24 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-14 sm:mb-16 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              SOCIAL PROOF • ATHLETE VERIFICATION
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
              Real Results From <span className="text-[#E53935]">Dedicated Athletes</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-[#A3A3A3] font-sans max-w-lg mx-auto font-semibold">
              Join 3,400+ members who have successfully re-engineered their body weight, athletic stamina, and muscle definition.
            </p>
          </div>

          <div className="flex flex-wrap justify-center items-center gap-2.5 mb-10">
            {["All", "Weight Loss", "Muscle Building", "General Journey"].map((filter) => (
              <button
                key={filter}
                onClick={() => {
                  setReviewFilter(filter);
                  setShowAllReviews(false);
                }}
                className={`px-4 py-2 min-h-[40px] rounded-xl text-[10px] font-mono font-bold uppercase tracking-wider transition cursor-pointer ${
                  reviewFilter === filter
                    ? "bg-[#E53935] text-white"
                    : "bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 text-[#555555] dark:text-[#A3A3A3] hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                {filter}
              </button>
            ))}
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {sortedVerifiedReviews
              .filter((r) => reviewFilter === "All" || r.goal === reviewFilter)
              .slice(0, showAllReviews ? undefined : 6)
              .map((review, idx) => (
                <div
                  key={idx}
                  className="bg-[#F7F7F7] dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 p-6 rounded-2xl flex flex-col justify-between space-y-6 hover:border-[#D4AF37]/40 transition duration-150"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex gap-0.5 text-[#D4AF37]">
                        {[...Array(Math.max(1, Math.min(5, Math.round(Number(review.rating) || 5))))].map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-current" />
                        ))}
                      </div>
                      <span className="text-[9px] font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                        {review.goal}
                      </span>
                    </div>

                    <p className="text-xs text-[#444444] dark:text-neutral-300 font-sans leading-relaxed italic font-medium">
                      &quot;{review.content}&quot;
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#E5E5E5] dark:border-white/10 flex items-center justify-between">
                    <div>
                      <h4 className="font-sans font-bold text-xs text-[#171717] dark:text-white leading-tight">
                        {review.name}
                      </h4>
                      <p className="text-[9px] text-[#666666] dark:text-[#A3A3A3] font-mono">
                        {review.location} • {review.period}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-mono font-black text-[#E53935] uppercase block">
                        RESULT
                      </span>
                      <span className="text-[9px] font-sans font-bold text-[#444444] dark:text-neutral-300 max-w-[150px] inline-block">
                        {review.achievement}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {sortedVerifiedReviews.filter((r) => reviewFilter === "All" || r.goal === reviewFilter).length > 6 && (
            <div className="text-center mt-12">
              <button
                onClick={() => setShowAllReviews(!showAllReviews)}
                className="px-6 py-3 min-h-[44px] bg-[#F7F7F7] dark:bg-white/[0.04] hover:bg-[#E53935] border border-[#E5E5E5] dark:border-white/10 text-[#171717] dark:text-white hover:text-white font-mono text-[10px] font-black uppercase tracking-widest rounded-xl transition cursor-pointer"
              >
                {showAllReviews ? "SHOW FEWER STORIES" : "EXPLORE ALL VERIFIED STORIES"}
              </button>
            </div>
          )}
        </motion.div>
      </section>

      {/* 4.5 PREMIUM TRANSLATION SHOWCASE: 5-MONTH BELLY FAT SHRED PROGRAM */}
      <section className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10 overflow-hidden relative">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-full opacity-15 pointer-events-none">
          <div className="absolute top-1/4 right-10 w-96 h-96 rounded-full bg-[#E53935] filter blur-[150px]" />
          <div className="absolute bottom-1/4 left-10 w-96 h-96 rounded-full bg-[#D4AF37] filter blur-[150px]" />
        </div>

        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10"
        >
          <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-16 space-y-3">
            <span className="text-[10px] font-mono font-black tracking-[0.25em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase inline-block">
              ELITE CORE TRANSFORMATION
            </span>
            <h2 className="text-3xl sm:text-5xl font-sans font-black tracking-tight text-[#171717] dark:text-white uppercase leading-none">
              5 Month <span className="text-[#E53935]">Belly Fat Shred</span> Program
            </h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-[#A3A3A3] max-w-xl mx-auto leading-relaxed font-sans font-semibold">
              Deploy our masterfully sequenced, science-first transformation suite. Accelerate metabolic conditioning and target sustainable deep visceral fat loss.
            </p>
            <div className="h-1 w-20 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 bg-white dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 p-8 rounded-3xl space-y-6 text-left shadow-lg">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 bg-[#E53935]/15 border border-[#E53935]/30 rounded-2xl flex items-center justify-center text-[#E53935] shrink-0">
                  <Shield className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase text-[#171717] dark:text-white font-display">Biomechanical Fact Check</h3>
                  <p className="text-xs text-[#555555] dark:text-[#A3A3A3] mt-1 leading-relaxed font-medium">
                    Spot reduction is a biological myth. Adipose tissue breakdown is systemic. Our program centers on maximizing full-body metabolic output, compound mechanical tension, and calorie-deficit preservation. As total body fat decreases, your midsection defines itself permanently.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-[#E5E5E5] dark:border-white/10">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <Flame className="w-4 h-4 text-[#E53935]" />
                    <h4 className="text-xs font-black uppercase text-[#E53935]">Metabolic Conditioning</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-medium">
                    Progressive core isolation mixed with compound calorie crushers (Day 1, 3, 5, 7).
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <Zap className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
                    <h4 className="text-xs font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37]">Aerobic Runs (2-3x/Wk)</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-medium">
                    Sequenced 3-5 KM steady-state cardio to maximize lipid transport and oxidation.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h4 className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400">Thermal Post-Meal Walks</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-medium">
                    Activating 10-20 minute walks after major meals to elevate immediate caloric dispersion.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <CheckCircle className="w-4 h-4 text-[#E53935]" />
                    <h4 className="text-xs font-black uppercase text-[#E53935]">Fluid Balance Ring</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-medium">
                    Hourly calculated hydration targets combined with 3x weekly Lemon-Cucumber water infusions.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-white/[0.04] border border-[#D4AF37]/30 p-8 rounded-3xl text-center flex flex-col justify-between h-full min-h-[380px] relative overflow-hidden group shadow-lg">
              <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full bg-[#E53935]/10 group-hover:bg-[#E53935]/15 transition-colors duration-500" />

              <div className="space-y-4 relative z-10 text-left">
                <span className="text-[9px] font-mono font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase tracking-widest">
                  PREMIUM GOLD LABEL
                </span>
                <h3 className="text-lg font-black uppercase text-[#171717] dark:text-white font-display">
                  Interactive Dashboard Included
                </h3>

                <p className="text-xs text-[#555555] dark:text-[#A3A3A3] leading-relaxed font-sans font-medium">
                  Gain a persistent, premium dashboard to track your 20-week milestones, log weight/waist metrics, upload progress diaries, calculate daily scores, and configure alert schedules.
                </p>

                <div className="bg-[#F7F7F7] dark:bg-white/[0.04] p-4 rounded-2xl border border-[#E5E5E5] dark:border-white/10 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between text-[10px] text-[#666666] dark:text-[#A3A3A3] font-bold uppercase">
                    <span>Program Duration</span>
                    <span className="text-[#171717] dark:text-white font-black">5 Months (20 Weeks)</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#666666] dark:text-[#A3A3A3] font-bold uppercase">
                    <span>Target Frequency</span>
                    <span className="text-[#171717] dark:text-white font-black">3-4 Workouts / Week</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#666666] dark:text-[#A3A3A3] font-bold uppercase">
                    <span>Nutrition Framework</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-black">Caloric Deficit Matrix</span>
                  </div>
                </div>
              </div>

              <div className="pt-8 relative z-10">
                {user && (user.subscriptionStatus === "premium" || user.role === "admin") ? (
                  <button
                    onClick={() => setView("belly-fat-shred")}
                    className="w-full min-h-[48px] py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-sans font-black text-xs uppercase tracking-widest rounded-xl transition shadow-lg flex items-center justify-center gap-2 cursor-pointer border-0"
                  >
                    <span>LAUNCH MY TRANSFORMATION DASHBOARD</span>
                    <ArrowRight className="w-4 h-4 text-white" />
                  </button>
                ) : (
                  <button
                    onClick={() => setView("pricing")}
                    className="w-full min-h-[48px] py-4 afh-btn-red-glow text-white font-sans font-black text-xs uppercase tracking-widest rounded-xl transition flex items-center justify-center gap-2 cursor-pointer border-0"
                  >
                    <Lock className="w-4 h-4 text-white" />
                    <span>UNLOCK WITH PREMIUM ACTIVE</span>
                  </button>
                )}
                <p className="text-[9px] text-[#666666] dark:text-[#A3A3A3] font-mono mt-3 uppercase font-semibold">
                  Zero additional cost for Premium Subscriptions.
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* 6. DYNAMIC ACCORDION FAQS SYSTEM */}
      <section id="faqs-segment" className="py-20 sm:py-24 bg-white dark:bg-[#050505] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-14 sm:mb-16 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              GET RESPONSES
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              FREQUENTLY ASKED <span className="text-[#E53935]">QUESTIONS</span>
            </h2>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="space-y-4">
            {faqsList.map((item, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-xl border border-[#E5E5E5] dark:border-white/10 bg-[#F7F7F7] dark:bg-white/[0.04]"
              >
                <button
                  type="button"
                  onClick={() => setOpenFAQ(openFAQ === idx ? null : idx)}
                  className="w-full text-left p-5 flex items-center justify-between gap-4 font-sans font-extrabold text-[#171717] dark:text-white text-xs uppercase cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <HelpCircle className="w-4.5 h-4.5 text-[#E53935] shrink-0" />
                    {item.q}
                  </span>
                  <ChevronDown className={`w-4 h-4 text-[#666666] dark:text-[#A3A3A3] shrink-0 transition-transform duration-300 ${openFAQ === idx ? "rotate-180" : ""}`} />
                </button>

                <div
                  className={`transition-all duration-300 ease-in-out overflow-hidden ${
                    openFAQ === idx ? "max-h-[300px] border-t border-[#E5E5E5] dark:border-white/10 p-5 bg-white dark:bg-[#0A0A0A]" : "max-h-0"
                  }`}
                >
                  <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed font-sans">
                    {item.a}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      </section>

      {/* 7. CONTACT / PREMIUM CONSULTATION FORM */}
      <section id="contact" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0A0A0A] border-b border-[#E5E5E5] dark:border-white/10">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          <div className="text-center max-w-2xl mx-auto mb-14 sm:mb-16 space-y-2">
            <span className="text-[10px] font-sans font-black tracking-[0.2em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase block">
              SUPPORT CHANNELS
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              CONNECT WITH <span className="text-[#E53935]">COACHES</span>
            </h2>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="max-w-2xl mx-auto bg-white dark:bg-white/[0.04] border border-[#E5E5E5] dark:border-white/10 p-8 sm:p-10 rounded-2xl shadow-lg relative overflow-hidden">
            {contactSubmitted ? (
              <div className="text-center py-8 space-y-4">
                <div className="mx-auto w-12 h-12 bg-[#E53935]/15 text-[#E53935] rounded-full flex items-center justify-center">
                  <CheckCircle className="w-6 h-6" />
                </div>
                <h4 className="text-base font-display font-black text-[#171717] dark:text-white uppercase text-center">Inquiry Received</h4>
                <p className="text-xs text-[#444444] dark:text-neutral-300 max-w-md mx-auto leading-relaxed text-center">
                  Thank you, <strong className="text-[#171717] dark:text-white">{contactName}</strong>! Your inquiry regarding <strong className="text-[#9A7B1C] dark:text-[#D4AF37]">{contactGoal.toUpperCase()}</strong> has been captured. The coaching desk will evaluate your requirements and follow up via <span className="underline">{contactEmail}</span> within 24 working hours.
                </p>
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setContactSubmitted(false)}
                    className="mt-4 px-5 py-2.5 min-h-[44px] bg-[#E53935] hover:bg-[#D50000] text-white rounded-xl text-[10px] font-sans font-black uppercase tracking-wider transition inline-block mx-auto text-center cursor-pointer"
                  >
                    Send another message
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="space-y-6 text-left">
                <div className="grid sm:grid-cols-2 gap-6">
                  <div className="space-y-1.5">
                    <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-widest">YOUR FULL NAME</label>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-white/10 bg-[#F7F7F7] dark:bg-white/[0.04] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs font-sans"
                      placeholder="e.g. Alex Johnson"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-widest">EMAIL ADDRESS</label>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-white/10 bg-[#F7F7F7] dark:bg-white/[0.04] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs font-sans"
                      placeholder="e.g. alex@domain.com"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-widest">PRIMARY PHYSICAL GOAL</label>
                  <select
                    value={contactGoal}
                    onChange={(e) => setContactGoal(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-white/10 bg-[#F7F7F7] dark:bg-[#101014] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs font-sans uppercase font-bold"
                  >
                    <option value="hypertrophy">Hypertrophy (Anabolic Muscle Gain)</option>
                    <option value="fat_loss">Fat Shred Cycles (Metabolic Burn)</option>
                    <option value="calisthenics">Bodyweight Leverage stability</option>
                    <option value="rehabilitation">Joint Posture Rehabilitation</option>
                    <option value="nutrition">Custom Macronutrient profiling</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-[#A3A3A3] uppercase tracking-widest">SPECIFIC ATHLETIC ENQUIRY</label>
                  <textarea
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-white/10 bg-[#F7F7F7] dark:bg-white/[0.04] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs leading-relaxed"
                    placeholder="Describe your current lifting stats, weekly training splits, and any dietary requirements..."
                  />
                </div>

                {contactError && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300">
                    {contactError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingContact}
                  className="w-full min-h-[48px] py-4 afh-btn-red-glow text-white font-sans font-black text-xs uppercase cursor-pointer rounded-xl transition duration-200 flex items-center justify-center gap-2 tracking-widest active:scale-98"
                >
                  {isSubmittingContact ? "TRANSMITTING INQUIRY..." : "SEND SIGNAL MESSAGE"}
                </button>
              </form>
            )}
          </div>
        </motion.div>
      </section>

      {/* 10. SYSTEM FOOTER */}
      <footer className="bg-[#050505] text-neutral-300 border-t border-white/10 py-16 font-sans text-left transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-12">
          <div className="space-y-4 col-span-1 sm:col-span-2 lg:col-span-1">
            <Logo variant="dark" size="sm" showSubtext={true} />
            <p className="text-xs text-[#A3A3A3] leading-relaxed font-sans">
              Deploying elite exercise kinesis benchmarks, absolute macronutrient nutrition tracking, and unified AI-powered consultation.
            </p>
          </div>

          <div>
            <h4 className="text-[10px] font-sans font-black uppercase tracking-widest text-[#D4AF37] mb-3">Training Solutions</h4>
            <ul className="space-y-1.5 text-xs text-[#A3A3A3] font-sans">
              <li><button onClick={() => setView("library")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Treadmill Walk 12-30-3</button></li>
              <li><button onClick={() => setView("library")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Chest Isolation Press</button></li>
              <li><button onClick={() => setView("library")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Home Shred Workouts</button></li>
              <li><button onClick={() => setView("store")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Official Apparel Store</button></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[10px] font-sans font-black uppercase tracking-widest text-[#D4AF37] mb-3">Premium Features</h4>
            <ul className="space-y-1.5 text-xs text-[#A3A3A3] font-sans">
              <li><button onClick={() => setView("challenges")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Challenges Hub</button></li>
              <li><button onClick={() => setView("daily-plan")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Daily Training Schedule</button></li>
              <li><button onClick={() => setView("coach")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Gemini AI Assistant</button></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[10px] font-sans font-black uppercase tracking-widest text-[#D4AF37] mb-3">Customer Support</h4>
            <div className="text-xs text-[#A3A3A3] leading-relaxed font-sans space-y-2">
              <p>Have questions or inquiries? Contact Coach Alex directly:</p>
              <div>
                <span className="font-bold text-[#E53935] uppercase text-[9px] block">Email Address</span>
                <a href={`mailto:${BRAND_CONTACTS.email}`} className="text-[10px] text-white bg-[#E53935] px-2.5 py-1 rounded inline-block font-mono hover:bg-[#D50000] transition-colors mt-0.5">{BRAND_CONTACTS.email}</a>
              </div>
              <div className="pt-1">
                <span className="font-bold text-[#E53935] uppercase text-[9px] block">WhatsApp Support Desk</span>
                <a href={BRAND_CONTACTS.whatsapp.url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-white bg-emerald-600 px-2.5 py-1 rounded inline-flex items-center gap-1 font-mono hover:bg-emerald-700 transition-colors mt-0.5">
                  <span>{BRAND_CONTACTS.whatsapp.formatted}</span>
                </a>
              </div>
              <div className="pt-2">
                <span className="font-bold text-neutral-300 uppercase text-[9px] block mb-1">Official Channels (@alexfitnesshub)</span>
                <SocialLinksBar variant="dark" className="gap-1.5" />
              </div>
            </div>
          </div>

          <div className="col-span-1 sm:col-span-2 lg:col-span-1">
            <NewsletterSubscription />
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 mt-8 border-t border-white/10 text-left text-xs text-neutral-500">
          <p>© 2026 Alex Fitness Inc. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

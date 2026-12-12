import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useApp } from "../context/AppContext";
import { useStore } from "../context/StoreContext";
import { Product } from "../types";
import { 
  Shield, CheckCircle, ArrowRight, Zap, Flame, 
  Play, Users, X, HelpCircle, Clipboard, ChevronDown, Star, Lock, MessageCircle, ChevronLeft,
  Mail, Bell, Heart, Sparkles, Activity, Crown,
  Scale, Clock, Plus, TrendingUp, Droplet, ChevronRight, Target, Award, Dumbbell, Compass,
  ShoppingBag, Eye, RotateCcw, Truck, Check, FileText
} from "lucide-react";
import { motion } from "motion/react";
import { NewsletterSubscription } from "./NewsletterSubscription";
import Logo from "./Logo";
import { OptimizedImage } from "./OptimizedImage";
import ContinueProgramTracker from "./ContinueProgramTracker";
import MorningWorkoutBanner from "./MorningWorkoutBanner";
import { PROGRAMS } from "../data/exercises";
import { calculateProgramWorkoutDuration } from "../data/workoutsData";
import { printablePdfService, getClientDeletedPdfIds } from "../services/printablePdfService";
import { PrintablePdfProduct } from "../types/printablePdf";
import SocialLinksBar from "./SocialLinksBar";
import { BRAND_CONTACTS } from "../constants/socialLinks";
import { GymPageBackdrop, GymHeroBackdrop } from "./GymBackgroundStage";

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

const HomeHeroAndSpotlight = React.memo(function HomeHeroAndSpotlight({ setView }: { setView: (view: string) => void }) {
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
      {/* 1.2 INTERACTIVE ENGINE & PREMIUM SLIDESHOW - PLACED DIRECTLY BELOW THE HERO */}
      <section id="hero-carousel-segment" className="py-12 sm:py-16 lg:py-20 bg-background border-b border-border relative overflow-hidden">
        {/* Decorative background visual accents */}
        <div className="absolute top-1/4 -left-32 w-80 h-80 bg-red-500/5 rounded-full filter blur-3xl pointer-events-none select-none" />
        <div className="absolute bottom-1/4 -right-32 w-80 h-80 bg-amber-500/5 rounded-full filter blur-3xl pointer-events-none select-none" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="flex flex-col items-center">
            <div className="w-full max-w-4xl bg-[#121216] rounded-[2rem] border border-neutral-800 p-6 sm:p-10 lg:p-12 shadow-2xl flex flex-col justify-center items-center text-center text-white relative">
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

                      <h1 className="text-3xl sm:text-4xl md:text-5xl font-sans font-black tracking-tight leading-tight uppercase select-none">
                        <span className="bg-gradient-to-r from-[#E53935] to-[#D4AF37] bg-clip-text text-transparent">
                          {slide.wordOne}
                        </span>{" "}
                        <span className="text-white">
                          {slide.wordTwo}
                        </span>
                      </h1>

                      <p className="text-xs sm:text-sm text-neutral-300 max-w-2xl leading-relaxed font-sans font-medium">
                        {slide.desc}
                      </p>

                      <div className="flex flex-wrap justify-center gap-4 pt-1">
                        <motion.button
                          whileHover={{ scale: 1.03, y: -1 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setView("library")}
                          className="px-6 py-3 bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-extrabold text-xs uppercase rounded-xl shadow-lg transition-all duration-200 cursor-pointer"
                        >
                          Start Training
                        </motion.button>
                        <motion.button
                          whileHover={{ scale: 1.03, y: -1 }}
                          whileTap={{ scale: 0.97 }}
                          onClick={() => setView("pricing")}
                          className="px-6 py-3 bg-[#18181D] hover:bg-neutral-800 text-white font-sans font-black text-xs uppercase rounded-xl border border-[#D4AF37]/40 shadow-md transition-all duration-200 cursor-pointer"
                        >
                          View Pricing
                        </motion.button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Carousel Navigation Mechanics */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-8 pt-6 border-t border-neutral-800 w-full">
                <div className="flex items-center gap-3">
                  {HERO_SLIDES.map((_, idx) => (
                    <button
                      key={idx}
                      onClick={() => setCurrentSlide(idx)}
                      className={`transition-all duration-300 cursor-pointer ${
                        idx === currentSlide
                          ? "bg-[#E53935] w-8 h-2 rounded-full shadow-[0_0_10px_rgba(229,57,53,0.45)]"
                          : "bg-neutral-700 w-3 h-2 rounded-full hover:bg-neutral-500"
                      }`}
                      aria-label={`Go to slide ${idx + 1}`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handlePrevSlide}
                    className="p-3 rounded-xl bg-[#18181D] text-white hover:bg-[#E53935] transition-colors duration-200 shadow-sm cursor-pointer border border-neutral-800"
                    aria-label="Previous slide"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={handleNextSlide}
                    className="p-3 rounded-xl bg-[#18181D] text-white hover:bg-[#E53935] transition-colors duration-200 shadow-sm cursor-pointer border border-neutral-800"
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
      <section id="elite-gallery-segment" className="py-16 bg-black border-b border-neutral-800">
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
                <h3 className="text-xl font-sans font-black text-white uppercase mt-1.5">
                  Alex Fitness Hub Live Session
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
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
                <h3 className="text-xl font-sans font-black text-white uppercase mt-1.5">
                  Training & Nutrition Curriculums
                </h3>
                <p className="text-xs text-neutral-400 mt-1">
                  Explore our core visual pillars from the active training guide programs.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {HERO_SLIDES.map((slide, idx) => (
                  <motion.div
                    whileHover={{ y: -2, scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    key={idx}
                    className={`rounded-2xl overflow-hidden border transition-all duration-150 relative group bg-[#121216] h-40 cursor-pointer shadow-sm ${
                      idx === currentSlide
                        ? "border-[#D4AF37] ring-2 ring-[#D4AF37]/40 shadow-md"
                        : "border-neutral-800 hover:border-neutral-600"
                    }`}
                    onClick={() => setCurrentSlide(idx)}
                  >
                    <OptimizedImage
                      src={slide.imageUrl}
                      alt={slide.eyebrow}
                      aspectRatio="16/9"
                      className="w-full h-full object-cover transition-transform duration-150 filter brightness-105 will-change-transform"
                    />

                    <div className="absolute inset-x-0 bottom-0 p-2.5 bg-black/90 backdrop-blur-xs border-t border-neutral-800 text-left">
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

              <div className="mt-4 p-4 rounded-2xl bg-[#121216] border border-neutral-800 text-left">
                <div className="flex items-center justify-between gap-2 text-[9px] font-mono font-black uppercase">
                  <span className="text-[#E53935]">
                    {HERO_SLIDES[currentSlide]?.eyebrow || "PHYSIQUE SPECIALIZATION"}
                  </span>
                  <span className="text-[#D4AF37] tracking-wider">
                    PRO CLINICAL TRACKER
                  </span>
                </div>
                <h4 className="text-sm font-sans font-black text-white uppercase mt-2">
                  {HERO_SLIDES[currentSlide]?.wordOne || "FORGE"} {HERO_SLIDES[currentSlide]?.wordTwo || "ATHLETICISM"}
                </h4>
                <p className="text-xs text-neutral-400 mt-1 leading-relaxed">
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

interface HomeViewProps {
  setView: (view: string) => void;
  onOpenAuth: () => void;
}

export default function HomeView({ setView, onOpenAuth }: HomeViewProps) {
  const { 
    user, 
    upgradeWithPaystack,
    weightLogs, 
    activityLogs,
    addWeightLogAction, 
    communityPosts, 
    addCommunityPost, 
    likePost, 
    commentOnPost,
    getActiveEnrolledPrograms,
    exercises
  } = useApp();

  const activeJoinedPrograms = (getActiveEnrolledPrograms ? getActiveEnrolledPrograms() : []).filter(p => 
    Boolean(p && p.enrolled && (p.hasJoined || p.enrolledByUser || (p.completedWorkoutIds && p.completedWorkoutIds.length > 0) || (p.progressPercent && p.progressPercent > 0)))
  );

  const { products, setSelectedProductForDetail, setIsCartOpen, addToCart, buyNow } = useStore();
  const [storeFlipState, setStoreFlipState] = useState<Record<string, boolean>>({});
  const [homeStoreSizes, setHomeStoreSizes] = useState<Record<string, string>>({});
  const [homeStoreAdded, setHomeStoreAdded] = useState<Record<string, boolean>>({});

  // Dynamic Printable PDFs State - Automatically updates & removes permanently deleted products
  const [homePdfProducts, setHomePdfProducts] = useState<PrintablePdfProduct[]>([]);
  const [isLoadingPdfs, setIsLoadingPdfs] = useState(true);

  const loadHomePdfs = useCallback(async () => {
    try {
      const list = await printablePdfService.getProducts();
      const deletedIds = getClientDeletedPdfIds();
      setHomePdfProducts(list.filter(p => p.isActive !== false && !(p as any).isDeleted && !deletedIds.has(p.id)));
    } catch {
      setHomePdfProducts([]);
    } finally {
      setIsLoadingPdfs(false);
    }
  }, []);

  useEffect(() => {
    loadHomePdfs();
    const handleStorageChange = () => {
      loadHomePdfs();
    };
    window.addEventListener("fit-pdf-catalog-changed", loadHomePdfs);
    window.addEventListener("fit-store-products-changed", loadHomePdfs);
    window.addEventListener("storage", handleStorageChange);
    return () => {
      window.removeEventListener("fit-pdf-catalog-changed", loadHomePdfs);
      window.removeEventListener("fit-store-products-changed", loadHomePdfs);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, [loadHomePdfs]);

  // Strictly filter out any deleted products or deleted PDFs from display on Home page
  const visibleHomeProducts = useMemo(() => {
    const deletedIds = getClientDeletedPdfIds();
    return (products || []).filter(p => !(p as any).isDeleted && !deletedIds.has(p.id));
  }, [products]);

  const visibleHomePdfProducts = useMemo(() => {
    const deletedIds = getClientDeletedPdfIds();
    return (homePdfProducts || []).filter(p => p.isActive !== false && !(p as any).isDeleted && !deletedIds.has(p.id));
  }, [homePdfProducts]);

  const handleSelectProduct = (product: Product) => {
    setSelectedProductForDetail(product);
    setView("product-detail");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Sort the verified user reviews according to their name gender
  const sortedVerifiedReviews = React.useMemo(() => {
    return [...verifiedUserReviews].sort((a, b) => {
      const genA = getGenderForName(a.name, a.content);
      const genB = getGenderForName(b.name, b.content);
      if (genA !== genB) {
        return genA.localeCompare(genB); // Grouping females first, then males, then neutrals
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

  // States for reviews/testimonials
  const [reviewFilter, setReviewFilter] = useState("All");
  const [showAllReviews, setShowAllReviews] = useState(false);

  // Contact Form state engines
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

  const primaryActiveProgram = activeJoinedPrograms[0] || null;
  const firstName =
    user?.displayName?.trim().split(" ")[0] ||
    user?.email?.split("@")[0] ||
    "Athlete";
  const totalLoggedWorkouts = activityLogs?.length || 0;
  const latestWeight =
    weightLogs && weightLogs.length > 0
      ? weightLogs[weightLogs.length - 1]?.weight
      : user?.weight;

  const recentCardioCount = useMemo(() => {
    try {
      const saved = localStorage.getItem(`alexfit_cardio_logs_${user?.uid || "guest"}`);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }, [user?.uid]);

  if (user) {
    const isPrem = user.subscriptionStatus === "premium" || user.role === "admin" || Boolean(user.isPremium);
    const todayTargetTitle = primaryActiveProgram
      ? primaryActiveProgram.lastStoppedWorkoutName || `Day ${primaryActiveProgram.currentDay || 1}`
      : "Today's Scheduled Training";
    const todayProgramLabel = primaryActiveProgram
      ? primaryActiveProgram.programTitle
      : "My Daily Plan";
    const continueView = primaryActiveProgram?.viewName || "daily-plan";

    return (
      <div
        id="home-view-root"
        className="min-h-screen w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-5 text-[#171717] dark:text-white font-sans"
      >
        <GymPageBackdrop tone="adaptive" />

        <MorningWorkoutBanner
          onNavigateToProgram={(progId) => {
            if (progId === "belly_fat_shred") setView("belly-fat-shred");
            else if (progId === "lifestyle_academy") setView("lifestyle-academy");
            else if (progId === "women_confidence_180") setView("women-confidence");
            else setView("home-workout-challenge");
          }}
        />

        {/* 1. Personalized Greeting + Profile Shortcut */}
        <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-4 sm:p-6 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#E10600] block">
              {isPrem ? "Premium Athlete Workspace" : "Athlete Home"}
            </span>
            <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-[#171717] dark:text-white truncate">
              Welcome back, {firstName}
            </h1>
            <p className="text-xs text-[#666666] dark:text-[#BDBDBD] truncate">
              {user.fitnessGoals || "Ready for today's focused training session."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setView("profile")}
            aria-label="Open athlete profile"
            className="shrink-0 flex items-center gap-2.5 p-1.5 pr-3 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/60 transition cursor-pointer"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={firstName}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-xl object-cover border border-[#E10600]"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-[#E10600] text-white flex items-center justify-center font-black text-sm uppercase">
                {firstName.charAt(0)}
              </div>
            )}
            <div className="hidden sm:block text-left">
              <span className="text-xs font-bold text-[#171717] dark:text-white block leading-tight">
                Profile
              </span>
              <span className="text-[10px] text-[#666666] dark:text-[#BDBDBD] block leading-tight">
                {isPrem ? "Premium" : "Free Tier"}
              </span>
            </div>
          </button>
        </section>

        {/* 2. Today's Assigned Activity + Direct Continue Workout Action */}
        <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#B58F1D] dark:text-[#D4AF37]">
                Today&apos;s Assigned Workout
              </span>
              <h2 className="text-lg sm:text-xl font-black uppercase tracking-tight text-[#171717] dark:text-white truncate">
                {todayProgramLabel}
              </h2>
              <p className="text-xs sm:text-sm text-[#666666] dark:text-[#BDBDBD] truncate">
                {todayTargetTitle}
                {primaryActiveProgram ? ` · Day ${primaryActiveProgram.currentDay || 1}` : ""}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                try {
                  window.sessionStorage.setItem("afh_focus_gif_player", "1");
                } catch {}
                setView(continueView);
              }}
              className="min-h-[48px] px-6 py-3 rounded-2xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition cursor-pointer shrink-0"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>Continue Workout</span>
            </button>
          </div>

          {primaryActiveProgram && (
            <div className="space-y-1.5 pt-2 border-t border-[#E5E5E5] dark:border-[#303030]">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[#666666] dark:text-[#BDBDBD] font-semibold">
                  Active Challenge Progress
                </span>
                <span className="font-black text-[#171717] dark:text-white tabular-nums">
                  {Math.round(primaryActiveProgram.progressPercent || 0)}%
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#F1F1F4] dark:bg-[#141414] overflow-hidden">
                <div
                  className="h-full bg-[#E10600] rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.max(4, primaryActiveProgram.progressPercent || 0))}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* 3. Small Transformation Progress Indicator (Real Data Only) */}
        <section className="grid grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => setView("progress-tracker")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-left transition cursor-pointer"
          >
            <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
              Completed Drills
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-0.5 block">
              {totalLoggedWorkouts}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("cardio")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-left transition cursor-pointer"
          >
            <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
              Cardio Logs
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-0.5 block">
              {recentCardioCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setView("progress-tracker")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/40 text-left transition cursor-pointer"
          >
            <span className="text-[10px] font-mono font-bold uppercase text-[#666666] dark:text-[#BDBDBD] block">
              Current Weight
            </span>
            <span className="text-xl sm:text-2xl font-black font-mono text-[#171717] dark:text-white tabular-nums mt-0.5 block">
              {latestWeight ? `${latestWeight} kg` : "—"}
            </span>
          </button>
        </section>

        {/* 4. Focused Quick Actions */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            {
              title: "Cardio Center",
              subtitle: "Run, Walk, HIIT timer",
              icon: Activity,
              target: "cardio"
            },
            {
              title: "Progress Tracker",
              subtitle: "Logs & measurements",
              icon: TrendingUp,
              target: "progress-tracker"
            },
            {
              title: "Workout Library",
              subtitle: "Muscle & GIF directory",
              icon: Dumbbell,
              target: "library"
            },
            {
              title: "AI Coach",
              subtitle: "Form & meal advice",
              icon: Sparkles,
              target: "coach"
            }
          ].map((card) => {
            const IconComp = card.icon;
            return (
              <button
                key={card.target}
                type="button"
                onClick={() => setView(card.target)}
                className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/60 text-left space-y-2 transition cursor-pointer"
              >
                <span className="w-9 h-9 rounded-xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] text-[#E10600] flex items-center justify-center">
                  <IconComp className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs font-black uppercase text-[#171717] dark:text-white">
                    {card.title}
                  </div>
                  <div className="text-[11px] text-[#666666] dark:text-[#BDBDBD] mt-0.5">
                    {card.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </section>

        {/* 5. Active & Upcoming Training Programs */}
        <section className="bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] rounded-3xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-black uppercase tracking-wider text-[#171717] dark:text-white">
              Training Programs &amp; Challenges
            </h2>
            <button
              type="button"
              onClick={() => setView("challenges")}
              className="text-xs font-bold text-[#E10600] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {[
              { id: "challenges", title: "Immortal 90-Day Challenge", sub: "Flagship strength & hypertrophy split" },
              { id: "home-workout-challenge", title: "180-Day Home Workout", sub: "Men & Women zero-equipment tracks" },
              { id: "belly-fat-shred", title: "5-Month Belly Fat Shred", sub: "Core, HIIT & metabolic conditioning" },
              { id: "women-confidence", title: "Women Confidence Program", sub: "180-Day glute, tone & mobility system" }
            ].map((prog) => (
              <button
                key={prog.id}
                type="button"
                onClick={() => setView(prog.id)}
                className="p-3.5 rounded-2xl bg-[#F7F7F7] dark:bg-[#141414] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50 flex items-center justify-between gap-3 text-left transition cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-xs font-black uppercase text-[#171717] dark:text-white truncate">
                    {prog.title}
                  </div>
                  <div className="text-[11px] text-[#666666] dark:text-[#BDBDBD] truncate">
                    {prog.sub}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#666666] dark:text-neutral-500 shrink-0" />
              </button>
            ))}
          </div>
        </section>

        {/* 6. Store, Printable PDFs & Daily Plan Shortcuts */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 pb-4">
          <button
            type="button"
            onClick={() => setView("daily-plan")}
            className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-xs font-black uppercase text-[#171717] dark:text-white">My Daily Plan</div>
              <div className="text-[11px] text-[#666666] dark:text-[#BDBDBD]">Today&apos;s personalized drills</div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#E10600] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setView("store")}
            className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-xs font-black uppercase text-[#171717] dark:text-white">Official Gear Store</div>
              <div className="text-[11px] text-[#666666] dark:text-[#BDBDBD]">Apparel &amp; pump covers</div>
            </div>
            <ShoppingBag className="w-4 h-4 text-[#E10600] shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => setView("printable-pdfs")}
            className="p-4 rounded-2xl bg-white dark:bg-[#1C1C1C] border border-[#E5E5E5] dark:border-[#303030] hover:border-[#E10600]/50 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div>
              <div className="text-xs font-black uppercase text-[#171717] dark:text-white">Printable PDFs</div>
              <div className="text-[11px] text-[#666666] dark:text-[#BDBDBD]">Training &amp; meal journals</div>
            </div>
            <FileText className="w-4 h-4 text-[#D4AF37] shrink-0" />
          </button>
        </section>
      </div>
    );
  }

  return (
    <div id="home-view-root" className="bg-transparent text-foreground min-h-screen relative font-sans">
      <GymPageBackdrop />
      
      {/* MORNING / SCHEDULED WORKOUT NOTIFICATION BANNER - DELIVERS TO USER EMAIL */}
      <MorningWorkoutBanner 
        onNavigateToProgram={(progId) => {
          if (progId === "belly_fat_shred") setView("belly-fat-shred");
          else if (progId === "lifestyle_academy") setView("lifestyle-academy");
          else if (progId === "women_confidence_180") setView("women-confidence");
          else setView("home-workout-challenge");
        }} 
      />

      {/* 1. HERO SECTION - COMPELLING SOLO VISUAL BANNER */}
      <section id="hero-segment" className="relative h-[46vh] sm:h-[60vh] lg:h-[70vh] w-full overflow-hidden bg-black border-b border-border">
        <GymHeroBackdrop
          imageUrl="/images/hero-gym-facility.png"
          alt="Alex Fitness Hub Elite Training Facility"
          opacityClassName="opacity-85"
          overlayClassName="bg-gradient-to-b from-black/20 via-transparent to-black/55"
          brightnessClassName="brightness-105 contrast-105"
        />

        {/* Compact Mobile-First Guest Action Overlay */}
        <div className="absolute inset-x-0 bottom-5 px-4 sm:px-8 z-10 flex flex-col sm:flex-row sm:items-end justify-between gap-3 max-w-7xl mx-auto">
          <div className="space-y-1 text-left">
            <h1 className="text-2xl sm:text-4xl font-black uppercase tracking-tight text-white drop-shadow-md">
              Train With Purpose
            </h1>
            <p className="text-xs sm:text-sm text-neutral-200 max-w-md drop-shadow-xs">
              Structured programs, guided exercise GIFs, cardio tracking, and real transformation logs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E10600] hover:bg-[#B80500] text-white text-xs font-black uppercase tracking-wider shadow-lg cursor-pointer"
            >
              Sign In / Start
            </button>
            <button
              type="button"
              onClick={() => setView("library")}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white/95 text-[#171717] hover:bg-white text-xs font-black uppercase tracking-wider shadow-lg cursor-pointer"
            >
              Browse Workouts
            </button>
          </div>
        </div>
      </section>

      {/* CONTINUATION SECTION - RESUME WHERE YOU LEFT OFF (ONLY SHOWN IF USER HAS JOINED) */}
      {activeJoinedPrograms.length > 0 && (
        <section id="continue-program-section" className="py-6 sm:py-8 bg-background border-b border-border">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <ContinueProgramTracker onNavigate={setView} />
          </div>
        </section>
      )}

      {/* NEW PROMOTIONAL ADVERT BANNER - LIFESTYLE FITNESS ACADEMY */}
      <section id="academy-promo-advert" className="py-8 bg-[#F7F7F7] dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div 
            whileHover={{ y: -2 }}
            className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 shadow-lg dark:shadow-2xl overflow-hidden flex flex-col md:flex-row items-center justify-between p-6 sm:p-8 gap-8 text-left relative"
          >
            {/* Background absolute highlights */}
            <div className="absolute top-0 right-0 w-24 h-24 bg-[#E53935]/10 rounded-full filter blur-xl pointer-events-none" />
            
            {/* Left side: Premium Image */}
            <div className="w-full md:w-1/3 h-52 sm:h-60 rounded-2xl overflow-hidden relative shadow-inner shrink-0 bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800">
              <img 
                src="/images/lifestyle-academy-stretch.png" 
                alt="Lifestyle Fitness Academy Stretching & Mobility Coaching"
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-center filter brightness-105 contrast-105"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "https://raw.githubusercontent.com/muzikmail2-arch/Git/main/ChatGPT%20Image%20Jul%2018%2C%202026%2C%2007_10_59%20PM.png";
                }}
              />
              <div className="absolute top-3 left-3 bg-[#E53935] text-white font-mono font-black text-[9px] uppercase tracking-wider px-3 py-1 rounded-md shadow-md">
                Coaching Course
              </div>
            </div>

            {/* Middle: Content */}
            <div className="flex-grow space-y-4">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[#9A7B1C] dark:text-[#D4AF37] text-[10px] font-black uppercase tracking-wider">
                  <Sparkles className="w-3.5 h-3.5" />
                  FREE TRIAL AVAILABLE
                </div>
                <h3 className="text-2xl sm:text-3xl font-black uppercase text-[#171717] dark:text-white tracking-tight leading-tight">
                  LIFESTYLE FITNESS ACADEMY
                </h3>
                <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-300 font-medium leading-relaxed max-w-xl">
                  Learn to prevent and overcome modern health challenges. From <strong className="text-[#171717] dark:text-white uppercase font-bold">AI Desk Body Syndrome</strong> to <strong className="text-[#171717] dark:text-white uppercase font-bold">Sitting Disease</strong> and <strong className="text-[#171717] dark:text-white uppercase font-bold">Stress Burnout</strong>, build ironclad habits with Alex's structured corrective protocols.
                </p>
              </div>

              {/* Quick Perks Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-md pt-1">
                <div className="flex items-center gap-2 text-xs text-[#171717] dark:text-neutral-200 font-bold">
                  <CheckCircle className="w-4 h-4 text-[#E53935] shrink-0" />
                  <span>10 Core Wellness Programs</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#171717] dark:text-neutral-200 font-bold">
                  <CheckCircle className="w-4 h-4 text-[#E53935] shrink-0" />
                  <span>Interactive Habit Sync</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#171717] dark:text-neutral-200 font-bold">
                  <CheckCircle className="w-4 h-4 text-[#E53935] shrink-0" />
                  <span>Adaptive Training Plans</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-[#171717] dark:text-neutral-200 font-bold">
                  <CheckCircle className="w-4 h-4 text-[#E53935] shrink-0" />
                  <span>Stretching Routines</span>
                </div>
              </div>
            </div>

            {/* Right: CTA Button */}
            <div className="shrink-0 w-full md:w-auto flex flex-col items-center sm:items-start md:items-end gap-2">
              <button
                onClick={() => setView("lifestyle-academy")}
                className="w-full md:w-auto px-8 py-4 bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-black text-xs uppercase rounded-xl shadow-lg hover:-translate-y-0.5 transition duration-200 cursor-pointer text-center whitespace-nowrap inline-flex items-center justify-center gap-2"
              >
                <span>ENTER THE ACADEMY</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-[10px] text-[#666666] dark:text-neutral-400 font-mono font-bold uppercase tracking-wider">
                First 2 challenges 100% Free
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* NEW PROMOTIONAL ADVERT BANNER - IMMORTAL 90-DAY PREMIUM CHALLENGE */}
      <section id="immortal-challenge-promo-advert" className="py-8 bg-background border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div 
            whileHover={{ y: -2 }}
            className="bg-gradient-to-br from-slate-900 via-red-950 to-slate-950 rounded-3xl border border-red-900/40 shadow-xl overflow-hidden flex flex-col md:flex-row items-center justify-between p-6 sm:p-8 gap-8 text-left relative"
          >
            {/* Background absolute highlights */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/10 rounded-full filter blur-2xl pointer-events-none" />
            <div className="absolute bottom-0 left-1/4 w-32 h-32 bg-red-500/10 rounded-full filter blur-2xl pointer-events-none" />
            
            {/* Left side: Premium Image */}
            <div className="w-full md:w-1/3 h-52 sm:h-60 rounded-2xl overflow-hidden relative shadow-inner shrink-0 bg-slate-900 border border-red-900/30">
              <img 
                src="/images/hero-athlete-shred.png" 
                alt="Immortal 90-Day Challenge Athletic Training"
                loading="eager"
                decoding="async"
                className="w-full h-full object-cover object-center filter brightness-110 contrast-110 saturate-100"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = "https://raw.githubusercontent.com/muzikmail2-arch/Git/main/ChatGPT%20Image%20Jul%2018%2C%202026%2C%2007_15_20%20PM.png";
                }}
              />
              <div className="absolute top-3 left-3 bg-amber-500 text-slate-950 font-mono font-black text-[9px] uppercase tracking-wider px-3 py-1 rounded-full shadow-md">
                PREMIUM FLAGSHIP
              </div>
            </div>

            {/* Middle: Content */}
            <div className="flex-grow space-y-4 text-white">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-amber-500/10 text-amber-400 text-[10px] font-black uppercase tracking-wider rounded-lg border border-amber-500/20">
                  <Crown className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  IMMORTAL ELITE BLUEPRINT
                </div>
                <h3 className="text-2xl sm:text-3xl font-black uppercase tracking-tight leading-tight text-white">
                  Immortal 90-Day Challenge
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 font-semibold leading-relaxed max-w-xl">
                  Unlock our ultimate 90-day athletic transformation system. Complete with daily progressive overload kinesiologist guides, interactive biological metrics tracking, official trophy cabinets, and live personal coach assignment.
                </p>
              </div>

              {/* Quick Perks Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-md pt-1 text-slate-200">
                <div className="flex items-center gap-2 text-xs font-bold">
                  <CheckCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>90 Days Custom Workouts</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <CheckCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Personal Coach Assigned</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <CheckCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Interactive Bio-Metrics</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold">
                  <CheckCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Official Graduation PDF</span>
                </div>
              </div>
            </div>

            {/* Right: CTA Button */}
            <div className="shrink-0 w-full md:w-auto flex flex-col items-center sm:items-start md:items-end gap-2">
              <button
                onClick={() => {
                  if (!user) {
                    onOpenAuth();
                    return;
                  }
                  if (user.subscriptionStatus === "premium" || user.role === "admin") {
                    setView("home-workout-challenge");
                  } else {
                    setView("pricing");
                  }
                }}
                className="w-full md:w-auto px-8 py-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-sans font-black text-xs uppercase rounded-full shadow-lg hover:shadow-amber-500/20 hover:-translate-y-0.5 transition duration-200 cursor-pointer text-center whitespace-nowrap inline-flex items-center justify-center gap-2"
              >
                <span>JOIN 90-DAY CHALLENGE</span>
                <ArrowRight className="w-4 h-4 text-slate-950" />
              </button>
              <span className="text-[10px] text-slate-400 font-mono font-bold uppercase tracking-wider">
                {user && (user.subscriptionStatus === "premium" || user.role === "admin") ? "Unlocked for Premium" : "Requires Premium Upgrade"}
              </span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 1.1 OFFICIAL ALEXFITNESSHUB APPAREL STORE SHOWCASE - INTEGRATED DIRECTLY ON HOMEPAGE */}
      <section id="official-store-showcase" className="py-10 sm:py-12 bg-white dark:bg-slate-950 text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          {/* Section Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-red-500/10 dark:bg-red-950/80 border border-red-500/40 text-[#E53935] text-[10px] font-black uppercase tracking-wider">
                <Flame className="w-3.5 h-3.5 fill-current" />
                <span>Official Athletic Apparel & Store</span>
              </div>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
                ALEXFITNESSHUB <span className="text-[#E53935]">MERCHANDISE</span>
              </h2>
              <p className="text-xs sm:text-sm text-[#666666] dark:text-slate-400 font-medium max-w-xl">
                High-performance pump covers, seamless contour leggings & squat-proof gear engineered for intense lifting.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-[#F7F7F7] dark:bg-slate-800 hover:bg-[#EAEAEA] dark:hover:bg-slate-700 text-[#171717] dark:text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 border border-[#E5E5E5] dark:border-slate-700 shadow-sm"
              >
                <ShoppingBag className="w-4 h-4 text-red-500" />
                <span>Cart</span>
              </button>
              <button
                type="button"
                onClick={() => setView("store")}
                className="px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 shadow-md"
              >
                <span>Shop All Store Gear</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Value Highlights */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-6 text-[11px] font-bold text-[#444444] dark:text-slate-300">
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
              <Truck className="w-4 h-4 text-red-500 shrink-0" />
              <span>Free Delivery &gt; ₦25,000</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
              <Shield className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>100% Squat-Proof Tested</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
              <RotateCcw className="w-4 h-4 text-amber-500 shrink-0" />
              <span>7-Day Sizing Exchanges</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F7F7F7] dark:bg-slate-900 border border-[#E5E5E5] dark:border-slate-800">
              <Zap className="w-4 h-4 text-indigo-500 shrink-0" />
              <span>Dispatched within 24h</span>
            </div>
          </div>

          {/* Showcase Cards Grid (Top 4 Flagship Items) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {visibleHomeProducts.slice(0, 4).map((product) => {
              const isFlipped = storeFlipState[product.id];
              const displayImage = (isFlipped && product.backImage) ? product.backImage : product.frontImage;
              const discountPercent = product.originalPrice && product.originalPrice > product.price
                ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
                : null;

              return (
                <div
                  key={product.id}
                  onClick={() => handleSelectProduct(product)}
                  className="group bg-[#F7F7F7] dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300 flex flex-col cursor-pointer text-[#171717] dark:text-white select-none"
                >
                  {/* Image Stage */}
                  <div className="relative aspect-4/5 w-full bg-white dark:bg-[#18181D] overflow-hidden">
                    {/* Badges */}
                    <div className="absolute top-3 left-3 z-10 flex flex-col gap-1">
                      {product.badge && (
                        <span className="px-2 py-0.5 bg-[#E53935] text-white font-black text-[9px] uppercase tracking-wider rounded-md shadow-xs">
                          {product.badge}
                        </span>
                      )}
                      {discountPercent && (
                        <span className="px-2 py-0.5 bg-[#D4AF37] text-black font-black text-[9px] uppercase tracking-wider rounded-md shadow-xs">
                          -{discountPercent}%
                        </span>
                      )}
                    </div>

                    {/* Flip Button */}
                    {product.backImage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setStoreFlipState(prev => ({ ...prev, [product.id]: !prev[product.id] }));
                        }}
                        className="absolute top-3 right-3 z-10 p-1.5 rounded-lg bg-black/80 hover:bg-black text-white shadow-md border border-neutral-700 text-[9px] font-black uppercase flex items-center gap-1 cursor-pointer"
                        title="Flip View"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{isFlipped ? "Front" : "Back"}</span>
                      </button>
                    )}

                    <img
                      src={displayImage}
                      alt={product.name}
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-150 ease-out will-change-transform"
                      loading="lazy"
                      decoding="async"
                    />

                    {/* Quick View Bar */}
                    <div className="absolute inset-x-3 bottom-3 z-10 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <div className="w-full py-2 bg-black/90 text-white rounded-xl text-xs font-black uppercase tracking-wider text-center shadow-md flex items-center justify-center gap-1.5 border border-neutral-700">
                        <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>Select & View Full Page</span>
                      </div>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="p-4 flex-1 flex flex-col justify-between space-y-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-black uppercase tracking-wider text-[#E53935]">
                          {product.category}
                        </span>
                        <div className="flex items-center gap-1 font-bold text-[#444444] dark:text-neutral-300">
                          <Star className="w-3 h-3 text-[#9A7B1C] dark:text-[#D4AF37] fill-current" />
                          <span>{product.rating || 4.9}</span>
                          <span className="text-[#777777] dark:text-neutral-500 font-normal">({product.reviewsCount || 128})</span>
                        </div>
                      </div>

                      <h3 className="text-xs font-black text-[#171717] dark:text-white line-clamp-1 group-hover:text-[#E53935] transition-colors">
                        {product.name}
                      </h3>
                    </div>

                    {/* Quick Size Selector Chips */}
                    {product.sizes && product.sizes.length > 0 && (
                      <div className="pt-0.5">
                        <div className="flex flex-wrap gap-1">
                          {product.sizes.map((sz) => {
                            const isSzActive = (homeStoreSizes[product.id] || product.sizes[0] || "M") === sz;
                            return (
                              <button
                                key={sz}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHomeStoreSizes(prev => ({ ...prev, [product.id]: sz }));
                                }}
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase transition-all cursor-pointer border ${
                                  isSzActive
                                    ? "bg-[#E53935] text-white border-[#E53935]"
                                    : "bg-white dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#444444] dark:text-neutral-300 border-[#E5E5E5] dark:border-neutral-700"
                                }`}
                              >
                                {sz}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Price & action */}
                    <div className="pt-2 border-t border-[#E5E5E5] dark:border-neutral-800 space-y-2">
                      <div className="flex items-baseline justify-between">
                        <div className="text-sm font-black text-[#9A7B1C] dark:text-[#D4AF37] font-mono">
                          ₦{product.price.toLocaleString()}
                        </div>
                        {product.originalPrice && product.originalPrice > product.price && (
                          <span className="text-[10px] text-[#777777] dark:text-neutral-500 line-through font-mono">
                            ₦{product.originalPrice.toLocaleString()}
                          </span>
                        )}
                      </div>

                      {/* Select Button for Full Detail Page */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectProduct(product);
                        }}
                        className="w-full py-1.5 px-2 rounded-lg bg-white dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#171717] dark:text-neutral-200 text-[10px] font-bold transition-all cursor-pointer flex items-center justify-center gap-1 border border-[#E5E5E5] dark:border-neutral-800"
                      >
                        <Eye className="w-3 h-3 text-[#9A7B1C] dark:text-[#D4AF37]" />
                        <span>Select & View Full Details</span>
                      </button>

                      {/* Dual Action Buttons */}
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const chosenSize = homeStoreSizes[product.id] || product.sizes[0] || "M";
                            const chosenColor = product.colors?.[0]?.name || "Default";
                            addToCart(product, chosenSize, chosenColor, 1);
                            setHomeStoreAdded(prev => ({ ...prev, [product.id]: true }));
                            setTimeout(() => {
                              setHomeStoreAdded(prev => ({ ...prev, [product.id]: false }));
                            }, 1400);
                          }}
                          className={`py-1.5 px-1 rounded-lg text-[10px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 border ${
                            homeStoreAdded[product.id]
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white dark:bg-[#18181D] hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 text-[#171717] dark:text-white border-[#E5E5E5] dark:border-neutral-700"
                          }`}
                        >
                          {homeStoreAdded[product.id] ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Added</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-3 h-3 text-[#E53935]" />
                              <span>Add</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const chosenSize = homeStoreSizes[product.id] || product.sizes[0] || "M";
                            const chosenColor = product.colors?.[0]?.name || "Default";
                            buyNow(product, chosenSize, chosenColor, 1);
                          }}
                          className="py-1.5 px-1 rounded-lg bg-[#E53935] hover:bg-[#C62828] text-white text-[10px] font-black transition-all cursor-pointer flex items-center justify-center gap-1 shadow-2xs"
                        >
                          <Zap className="w-3 h-3 fill-white" />
                          <span>Buy Now</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

        </div>
      </section>

      {/* 1.15 OFFICIAL PRINTABLE PDF WORKBOOKS & NUTRITION GUIDES SHOWCASE - DISPLAY ONLY ADMIN UPLOADED PRODUCTS */}
      {visibleHomePdfProducts.length > 0 && (
      <section id="printable-pdfs-showcase" className="py-10 sm:py-12 bg-[#F7F7F7] dark:bg-[#0B0B0F] text-[#171717] dark:text-white border-b border-[#E5E5E5] dark:border-neutral-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          
          {/* Section Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-[#9A7B1C] dark:text-[#D4AF37] text-[10px] font-black uppercase tracking-wider">
                <FileText className="w-3.5 h-3.5" />
                <span>Official Digital Workbooks & Stationery</span>
              </div>
              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-black uppercase tracking-tight text-[#171717] dark:text-white">
                PRINTABLE <span className="text-[#E53935]">FITNESS & NUTRITION</span> PDFS
              </h2>
              <p className="text-xs sm:text-sm text-[#666666] dark:text-neutral-400 font-medium max-w-xl">
                Master workout consistency and dietary discipline with high-resolution printable workbooks and journals. Includes personalized athlete cover dedication.
              </p>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setView("printable-pdfs")}
                className="px-5 py-2.5 rounded-xl bg-[#E53935] hover:bg-[#C62828] text-white font-black text-xs uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 shadow-md"
              >
                <span>Browse All Printable PDFs</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Value Highlights */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mb-6 text-[11px] font-bold text-[#444444] dark:text-neutral-300">
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <CheckCircle className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Instant Download Access</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <Sparkles className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37] shrink-0" />
              <span>Personalized Athlete Photo</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <FileText className="w-4 h-4 text-[#E53935] shrink-0" />
              <span>A4 / Tablet Printable High-Res</span>
            </div>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800">
              <Shield className="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0" />
              <span>Paystack Verified Checkout</span>
            </div>
          </div>

          {/* Showcase Cards Grid */}
          {isLoadingPdfs ? (
            <div className="p-8 text-center bg-white dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 text-xs font-mono text-[#666666] dark:text-neutral-400">
              Loading active printable PDF workbooks...
            </div>
          ) : visibleHomePdfProducts.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 text-xs font-mono text-[#666666] dark:text-neutral-400">
              No printable PDFs currently published. Check back soon for new editions!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
              {visibleHomePdfProducts.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  onClick={() => setView("printable-pdfs")}
                  className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl overflow-hidden shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-200 cursor-pointer flex flex-col group"
                >
                  <div className="relative aspect-[4/3] bg-[#F7F7F7] dark:bg-[#18181D] overflow-hidden">
                    <img
                      src={item.coverImage || "/images/hero-gym-facility.png"}
                      alt={item.title}
                      className="w-full h-full object-cover group-hover:scale-104 transition-transform duration-300"
                    />
                    <div className="absolute top-2.5 left-2.5 flex flex-col gap-1">
                      {item.requiresPersonalization && (
                        <span className="bg-black/90 text-[#D4AF37] border border-[#D4AF37]/40 text-[9px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1 backdrop-blur-xs shadow-xs">
                          <Sparkles className="w-2.5 h-2.5" />
                          Personalized
                        </span>
                      )}
                    </div>
                    <div className="absolute top-2.5 right-2.5 bg-black/80 text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded-md backdrop-blur-xs border border-neutral-700">
                      {item.pageCount || 50} Pgs
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                    <div>
                      <h3 className="text-sm font-black text-[#171717] dark:text-white group-hover:text-[#E53935] transition-colors">
                        {item.title}
                      </h3>
                      <p className="text-xs text-[#666666] dark:text-neutral-400 mt-1 line-clamp-2">
                        {item.shortDescription || item.fullDescription}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between">
                      <span className="text-sm font-black text-[#9A7B1C] dark:text-[#D4AF37] font-sans">
                        ₦{(item.priceNGN || 4500).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setView("printable-pdfs");
                        }}
                        className="py-1.5 px-3 rounded-lg bg-[#E53935] hover:bg-[#C62828] text-white text-xs font-bold uppercase transition-colors flex items-center gap-1"
                      >
                        <span>View PDF</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      </section>
      )}

      <HomeHeroAndSpotlight setView={setView} />



      {/* 1.2 THE SPECTACULAR CORE HD WORKOUT COACHING STREAM */}
      <section id="hd-video-stream" className="py-20 bg-white dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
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
            <p className="text-xs sm:text-sm text-[#666666] dark:text-neutral-400 max-w-lg mx-auto leading-relaxed font-sans">
              Examine real-time biomechanics under perfect studio lighting. Learn correct hip hinge depth, chest contraction lines, and eccentric deceleration ratios.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            
            {/* The Massive HD Video View (8/12 cols) */}
            <div className="lg:col-span-8 bg-[#F7F7F7] dark:bg-[#121216] rounded-3xl p-4 border border-[#E5E5E5] dark:border-neutral-800 shadow-lg dark:shadow-2xl flex flex-col justify-between">
              <div>
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black shadow-inner border border-[#E5E5E5] dark:border-neutral-800">
                  <OptimizedImage
                    src="/images/hero-athlete-shred.png"
                    alt="AlexFitnessHub HD Training Stream"
                    aspectRatio="16/9"
                    className="w-full h-full object-cover opacity-100"
                  />

                  <div className="absolute top-4 left-4 bg-[#E53935] text-white text-[9px] font-sans font-black tracking-widest px-3 py-1 rounded-md uppercase shadow">
                    ACTIVE INSTRUCTOR FEED
                  </div>

                  <div className="absolute bottom-4 left-4 bg-black/80 backdrop-blur-md p-3 rounded-xl border border-neutral-800 text-white text-[10px] space-y-1 text-left">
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
                  <p className="text-xs text-[#444444] dark:text-neutral-300 leading-relaxed font-sans">
                    Watch the hips shift backward cleanly to maximize hamstring leverage and posterior chain load distribution. This specific form safely locks the lumbar spine to target core stabilization while accelerating local heart-rate fat oxidation.
                  </p>
                </div>
              </div>

              {/* Form Calibration Markers */}
              <div className="mt-6 pt-5 border-t border-[#E5E5E5] dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full">
                <div className="p-3 bg-white dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 text-left">
                  <span className="block text-[8px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-wider">HEART RATE GOAL</span>
                  <p className="text-sm font-sans font-black text-[#E53935] uppercase">135 - 155 BPM</p>
                </div>
                <div className="p-3 bg-white dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 text-left">
                  <span className="block text-[8px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-wider">TARGET MUSCLE</span>
                  <p className="text-sm font-sans font-black text-emerald-600 dark:text-emerald-400 uppercase">VISCERAL GLUTE / CORES</p>
                </div>
                <div className="p-3 bg-white dark:bg-[#18181D] rounded-xl border border-[#E5E5E5] dark:border-neutral-800 text-left">
                  <span className="block text-[8px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-wider">EST. FAT SHRED RATIO</span>
                  <p className="text-sm font-sans font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase">94% CAL / HR</p>
                </div>
              </div>

            </div>

            {/* Sidebar Lift Channel Guide (4/12 cols) */}
            <div className="lg:col-span-4 bg-[#F7F7F7] dark:bg-[#121216] rounded-3xl p-6 border border-[#E5E5E5] dark:border-neutral-800 shadow-lg flex flex-col justify-between">
              <div className="space-y-4">
                <h4 className="text-xs font-sans font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37] tracking-wider pb-3 border-b border-[#E5E5E5] dark:border-neutral-800 text-left">
                  RECOMMENDED HD LIFT CHANNELS
                </h4>
                
                {/* Channel List */}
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

                  <div onClick={() => setView("workout-videos")} className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 bg-white dark:bg-[#18181D] flex items-center gap-3 text-left transition cursor-pointer">
                    <div className="w-8 h-8 rounded-full bg-[#171717] dark:bg-black hover:bg-[#E53935] border border-neutral-700 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">CHEST FLYES ISOLATION</p>
                      <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-none mt-0.5">Continuous Cable Tension | 3s Hold</p>
                    </div>
                  </div>

                  <div onClick={() => setView("workout-videos")} className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 bg-white dark:bg-[#18181D] flex items-center gap-3 text-left transition cursor-pointer">
                    <div className="w-8 h-8 rounded-full bg-[#171717] dark:bg-black hover:bg-[#E53935] border border-neutral-700 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">LAT COLUMNS DEEP ROW</p>
                      <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-none mt-0.5">Rhomboid Flexion | Strict Elbow Sweep</p>
                    </div>
                  </div>

                  <div onClick={() => setView("workout-videos")} className="p-3.5 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/50 bg-white dark:bg-[#18181D] flex items-center gap-3 text-left transition cursor-pointer">
                    <div className="w-8 h-8 rounded-full bg-[#171717] dark:bg-black hover:bg-[#E53935] border border-neutral-700 flex items-center justify-center text-white shrink-0">
                      <Play className="w-3.5 h-3.5 text-white" />
                    </div>
                    <div>
                      <p className="text-xs font-sans font-black uppercase text-[#171717] dark:text-white">DEPTH SQUATS ALIGNMENT</p>
                      <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-none mt-0.5">Full Hip Crease Clearance | Safe Quadriceps</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-[#E5E5E5] dark:border-neutral-800">
                <button
                  onClick={() => setView("workout-videos")}
                  className="w-full py-3 bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-black text-xs uppercase rounded-xl transition duration-200 cursor-pointer"
                >
                  EXPLORE FULL VIDEO ARCHIVE
                </button>
              </div>

            </div>

          </div>
        </motion.div>
      </section>

      {/* 1.3 INTERACTIVE LIFESTYLE & EXERCISE DIRECTORY */}
      <section id="lifestyle-exercise-directory" className="py-24 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-b border-[#E5E5E5] dark:border-neutral-800">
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
            <p className="text-xs sm:text-sm text-[#666666] dark:text-neutral-400 max-w-lg mx-auto leading-relaxed">
              Click on any directory target below to instantly redirect to targeted training libraries, nutrition macro profiles, or physical video walkthroughs.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-3" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            
            {/* CARD 1: EXERCISE LIBRARY */}
            <div 
              onClick={() => setView("library")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800">
                <OptimizedImage 
                  src="/images/hero-gym-facility.png" 
                  alt="Elite Exercise Library"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-[#121216] text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-[#E53935] uppercase">
                    1,200+ DRILLS
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    EXERCISE LIBRARY
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-normal line-clamp-2">
                    Complete muscle contraction drills, equipment targets, and slow tempo setups.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  EXPLORE DRILLS <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>

            {/* CARD 2: MEAL PLANS & LIFESTYLE */}
            <div 
              onClick={() => setView("nutrition")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800">
                <OptimizedImage 
                  src="/images/nutrition-meal-calibrator.png" 
                  alt="Macro & Meal Planner"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-[#121216] text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-emerald-600 dark:text-emerald-400 uppercase">
                    LOCAL INGREDIENTS
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    NUTRITION PORTAL
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-normal line-clamp-2">
                    Calibrate plantains, beans, egg whites, and clean fish for macro targets.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  CALIBRATE DIET <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>

            {/* CARD 3: BIOMECHANICAL VIDEOS */}
            <div 
              onClick={() => setView("workout-videos")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800">
                <OptimizedImage 
                  src="/images/belly-fat-shred-hero.png" 
                  alt="Form Technique Videos"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-[#121216] text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-[#9A7B1C] dark:text-[#D4AF37] uppercase">
                    HD VISUALS
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    TECHNIQUE SHOWCASE
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-normal line-clamp-2">
                    0.5x slow-motion loops demonstrating exact eccentric biomechanics.
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] text-[#E53935] font-bold uppercase mt-2 group-hover:translate-x-1.5 transition-transform">
                  LAUNCH CHANNEL <ArrowRight className="w-3 h-3 text-[#E53935]" />
                </span>
              </div>
            </div>

            {/* CARD 4: GEMINI COACH CONSULT */}
            <div 
              onClick={() => setView("coach")}
              className="group relative rounded-3xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] h-[340px] flex flex-col cursor-pointer shadow-sm dark:shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300"
            >
              <div className="h-44 w-full overflow-hidden relative bg-[#F7F7F7] dark:bg-[#18181D] border-b border-[#E5E5E5] dark:border-neutral-800">
                <OptimizedImage 
                  src="/images/alex-fitness-coach.png" 
                  alt="AI Coach Consultation"
                  aspectRatio="16/9"
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                />
              </div>
              <div className="p-5 flex-1 bg-white dark:bg-[#121216] text-left flex flex-col justify-between">
                <div className="space-y-1">
                  <span className="text-[8px] font-sans font-black tracking-widest text-emerald-600 dark:text-emerald-400 uppercase">
                    GEMINI CALIBRATED
                  </span>
                  <h3 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase mt-1">
                    GEMINI AI CHAT
                  </h3>
                  <p className="text-[10px] text-[#666666] dark:text-neutral-400 leading-normal line-clamp-2">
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
      <section id="technique-walkthrough" className="py-24 bg-white dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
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
            <p className="text-xs sm:text-sm text-[#666666] dark:text-neutral-400 max-w-lg mx-auto leading-relaxed font-sans">
              Unlock the secrets of perfect lifting technique and whole-body biomechanical accuracy in three simple steps.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid md:grid-cols-3 gap-8 relative">
            
            {/* Step 1 */}
            <div className="bg-[#F7F7F7] dark:bg-[#121216] p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 relative shadow-sm dark:shadow-lg hover:border-[#D4AF37]/40 transition-all duration-300 flex flex-col justify-between group">
              <div className="absolute top-6 right-8 text-4xl font-black text-[#E5E5E5] dark:text-neutral-800 font-mono group-hover:text-[#E53935]/20 transition-colors font-sans">01</div>
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#E53935]/15 text-[#E53935] flex items-center justify-center border border-[#E53935]/30">
                  <Flame className="w-6 h-6" />
                </div>
                <h3 className="text-base font-black uppercase text-[#171717] dark:text-white tracking-tight font-display">Search for Exercises</h3>
                <p className="text-xs text-[#666666] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                  Head over to our <strong className="text-[#171717] dark:text-white">Workout Library</strong> to search and filter over 1,200+ specific kinesis exercises and muscle group isolation drills curated by our clinical experts.
                </p>
              </div>
              <button 
                onClick={() => setView("library")}
                className="mt-6 w-full py-2.5 bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-[10px] font-bold tracking-wider uppercase transition-colors font-mono cursor-pointer"
              >
                Go to Library
              </button>
            </div>

            {/* Step 2 */}
            <div className="bg-[#F7F7F7] dark:bg-[#121216] p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 relative shadow-sm dark:shadow-lg hover:border-[#D4AF37]/40 transition-all duration-300 flex flex-col justify-between group">
              <div className="absolute top-6 right-8 text-4xl font-black text-[#E5E5E5] dark:text-neutral-800 font-mono group-hover:text-[#D4AF37]/20 transition-colors font-sans">02</div>
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 text-[#9A7B1C] dark:text-[#D4AF37] flex items-center justify-center border border-[#D4AF37]/30">
                  <Play className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black uppercase text-[#171717] dark:text-white tracking-tight font-display">Study the Video Technique</h3>
                <p className="text-xs text-[#666666] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                  Watch ultra-clear, high-definition motion loops demonstrating exact physical setup, muscle activation points, and tempo rules on our dedicated video page.
                </p>
              </div>
              <button 
                onClick={() => setView("workout-videos")}
                className="mt-6 w-full py-2.5 bg-white dark:bg-[#18181D] hover:bg-[#D4AF37] hover:text-black text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-[10px] font-bold tracking-wider uppercase transition-colors font-mono cursor-pointer"
              >
                Watch Videos
              </button>
            </div>

            {/* Step 3 */}
            <div className="bg-[#F7F7F7] dark:bg-[#121216] p-8 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 relative shadow-sm dark:shadow-lg hover:border-[#D4AF37]/40 transition-all duration-300 flex flex-col justify-between group">
              <div className="absolute top-6 right-8 text-4xl font-black text-[#E5E5E5] dark:text-neutral-800 font-mono group-hover:text-emerald-500/20 transition-colors font-sans">03</div>
              <div className="space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <h3 className="text-base font-black uppercase text-[#171717] dark:text-white tracking-tight font-display">Lock Form & Track Progress</h3>
                <p className="text-xs text-[#666666] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                  Apply advanced coaching tips during your lifting sessions. Save exercises, monitor slow eccentric phases, and track training targets in real-time.
                </p>
              </div>
              <button 
                onClick={() => setView("saved-exercises")}
                className="mt-6 w-full py-2.5 bg-white dark:bg-[#18181D] hover:bg-emerald-600 hover:text-white text-[#171717] dark:text-white border border-[#E5E5E5] dark:border-neutral-700 rounded-xl text-[10px] font-bold tracking-wider uppercase transition-colors font-mono cursor-pointer"
              >
                Saved Exercises
              </button>
            </div>

          </div>
        </motion.div>
      </section>

      {/* 2. ALTERNATING ROW SECTIONS: CLINICAL METHODOLOGY */}
      <section id="why-choose-us" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-b border-[#E5E5E5] dark:border-neutral-800">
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
            {/* Row 1: Red Icon, Right Text */}
            <div className="flex flex-col md:flex-row items-center gap-8 md:gap-16">
              <div className="w-20 h-20 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#E53935]/20">
                <Flame className="w-10 h-10 text-white" />
              </div>
              <div className="space-y-3 text-center md:text-left">
                <h3 className="text-xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  1,200+ <span className="text-[#E53935]">Kinesis Blueprints</span>
                </h3>
                <p className="text-sm text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                  Deploy targeted kinesis movements charted with high-resolution anatomical guides, custom equipment splits, and precise intensity thresholds. Perfect for breaking physical plateaus.
                </p>
              </div>
            </div>

            {/* Row 2: Gold Icon, Left Text (Alternating) */}
            <div className="flex flex-col md:flex-row-reverse items-center gap-8 md:gap-16">
              <div className="w-20 h-20 rounded-full bg-white dark:bg-[#18181D] border border-[#D4AF37]/40 text-[#9A7B1C] dark:text-white flex items-center justify-center shrink-0 shadow-lg">
                <Zap className="w-10 h-10 text-[#9A7B1C] dark:text-[#D4AF37]" />
              </div>
              <div className="space-y-3 text-center md:text-left">
                <h3 className="text-xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Smart <span className="text-[#E53935]">Diet Calibration</span>
                </h3>
                <p className="text-sm text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                  Our precision nutrition systems understand localized African staples (plantains, boiled yams, beans, fish indexes) and calibrate them perfectly matching your physical weight targets.
                </p>
              </div>
            </div>

            {/* Row 3: Red Icon, Right Text (Alternating) */}
            <div className="flex flex-col md:flex-row items-center gap-8 md:gap-16">
              <div className="w-20 h-20 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 shadow-lg shadow-[#E53935]/20">
                <Shield className="w-10 h-10 text-white" />
              </div>
              <div className="space-y-3 text-center md:text-left">
                <h3 className="text-xl font-display font-black text-[#171717] dark:text-white uppercase tracking-tight">
                  Industrial-Grade <span className="text-[#E53935]">Account Security</span>
                </h3>
                <p className="text-sm text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                  Seamless premium subscription activations guarded by standard enterprise security. Cancel, extend, or alter settings instantly with total transparent local management.
                </p>
              </div>
            </div>
          </div>

        </motion.div>
      </section>

      {/* 3. SHOWCASE OF CATEGORIES SECTION */}
      <section id="categories-segment" className="py-20 sm:py-24 bg-white dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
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
                className="group relative rounded-2xl overflow-hidden border border-[#E5E5E5] dark:border-neutral-800 bg-white dark:bg-[#121216] shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300 flex flex-col justify-between h-[360px]"
              >
                 <div className="h-44 w-full overflow-hidden relative bg-[#F0F0F2] dark:bg-[#18181D]">
                   <OptimizedImage 
                     src={cat.image} 
                     alt={cat.title}
                     aspectRatio="16/9"
                     className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105 filter brightness-105"
                   />
                   <span className="absolute top-3 left-3 bg-black/90 border border-neutral-700 text-[#D4AF37] text-[9px] font-sans font-black tracking-wider px-2.5 py-1 rounded-md uppercase z-20 shadow-sm">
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
                    <p className="text-xs text-[#555555] dark:text-neutral-400 leading-normal line-clamp-2">
                      {cat.desc}
                    </p>
                  </div>

                  <button
                    onClick={() => setView("library")}
                    className="mt-4 w-full min-h-[44px] py-2.5 bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E53935] text-[#171717] dark:text-white hover:text-white border border-[#E5E5E5] dark:border-neutral-800 rounded-xl text-[10px] font-sans font-black uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-1 cursor-pointer"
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

      {/* 3.5 CLINICALLY STRUCTURED TRAINING PROGRAMS & WHAT THEY DO */}
      <section id="programs-curriculum" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-b border-[#E5E5E5] dark:border-neutral-800">
        <motion.div
          initial={{ opacity: 1, y: 0 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.15, ease: "easeOut" }}
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
        >
          {/* Header */}
          <div className="text-center max-w-3xl mx-auto mb-14 sm:mb-16 space-y-3">
            <span className="text-[10px] font-sans font-black tracking-[0.25em] text-[#9A7B1C] dark:text-[#D4AF37] uppercase inline-block">
              COMPLETE ROADMAP DIRECTORY
            </span>
            <h2 className="text-3xl sm:text-4xl font-display font-black tracking-tight text-[#171717] dark:text-white uppercase">
              STRUCTURED PROGRAMS <span className="text-[#E53935]">& HOW THEY WORK</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 max-w-2xl mx-auto leading-relaxed font-sans font-normal">
              Every body has distinct physiological demands. Explore our certified curriculums designed to eliminate guesswork, accelerate fat oxidation, and build lasting strength safely.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          {/* Programs Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {PROGRAMS.map((program) => {
              const totalDays = (program.schedule && program.schedule.length) || 7;
              const isBellyFat = program.id === "5-month-belly-fat" || program.id === "belly_fat_shred";

              // Comprehensive Primary Outcomes & Benefits Dictionary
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
                  className="bg-white dark:bg-[#121216] rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 overflow-hidden shadow-lg hover:border-[#D4AF37]/50 transition-all duration-300 flex flex-col justify-between group text-left"
                >
                  <div className="p-6 sm:p-7 space-y-5">
                    {/* Program Meta Header Bar */}
                    <div className="flex items-center justify-between gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-4">
                      <div className="flex items-center gap-2">
                        <span className="px-2.5 py-1 rounded-md text-[9px] font-mono font-black uppercase tracking-wider bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-700">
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
                          <div className="flex items-center gap-2 text-[#666666] dark:text-neutral-400 font-mono text-[10px]" title={dur.calculationSummary}>
                            <span className="font-bold flex items-center gap-1 text-[#171717] dark:text-white">
                              <Clock className="w-3.5 h-3.5 text-[#9A7B1C] dark:text-[#D4AF37]" />
                              {dur.formatted}
                            </span>
                            <span>•</span>
                            <span className="font-bold text-[#E53935]">
                              {dur.totalSets} Sets
                            </span>
                            <span>•</span>
                            <span className="font-bold uppercase text-[#666666] dark:text-neutral-400">
                              {program.difficulty}
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Program Title */}
                    <div className="space-y-1.5">
                      <h4 className="font-display font-black text-xl text-[#171717] dark:text-white uppercase leading-tight group-hover:text-[#E53935] transition-colors">
                        {program.name}
                      </h4>
                      <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                        {program.description}
                      </p>
                    </div>

                    {/* Primary Outcomes & Benefits Section */}
                    <div className="p-4 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                      <div className="flex items-center gap-1.5 text-[#9A7B1C] dark:text-[#D4AF37] text-[10px] font-mono font-black uppercase tracking-wider">
                        <Target className="w-3.5 h-3.5" />
                        <span>Primary Outcomes & Benefits</span>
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

                    {/* Curriculum Structure Phased Rotations */}
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[10px] font-mono text-[#666666] dark:text-neutral-400 font-bold uppercase">
                        Curriculum Structure ({totalDays} Phased Rotations):
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-[#444444] dark:text-neutral-300">
                        {(program.schedule || []).slice(0, 3).map((sch, sIdx) => (
                          <span
                            key={sIdx}
                            className="px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] text-[#444444] dark:text-neutral-300 border border-[#E5E5E5] dark:border-neutral-800"
                          >
                            {(sch.focus || sch.day || "Day").split(":")[0]}
                          </span>
                        ))}
                        {totalDays > 3 && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F7F7F7] dark:bg-[#18181D] text-[#666666] dark:text-neutral-500 border border-[#E5E5E5] dark:border-neutral-800">
                            +{totalDays - 3} more phases
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Program Action Button */}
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
                          setView("challenges");
                        } else if (program.id === "lifestyle_academy" || program.id === "lifestyle-academy") {
                          setView("lifestyle-academy");
                        } else {
                          setView("library");
                        }
                      }}
                      className={`w-full min-h-[44px] py-3.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
                        isBellyFat || program.id === "belly_fat_shred"
                          ? "bg-[#E53935] hover:bg-[#C62828] text-white"
                          : "bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E53935] text-[#171717] dark:text-white hover:text-white border border-[#E5E5E5] dark:border-neutral-700 hover:border-[#E53935]"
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

          {/* Trust Banner Callout */}
          <div className="mt-16 p-8 rounded-3xl bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white border border-slate-700 flex flex-col md:flex-row items-center justify-between gap-6 text-left shadow-xl relative overflow-hidden">
            <div className="absolute right-0 top-0 w-72 h-72 bg-[#D32F2F]/10 rounded-full blur-3xl pointer-events-none" />

            <div className="space-y-2 max-w-2xl relative z-10">
              <div className="flex items-center gap-2 text-emerald-400 text-xs font-mono font-bold uppercase tracking-wider">
                <Shield className="w-4 h-4 text-emerald-400" />
                <span>100% Biomechanically Verified</span>
              </div>
              <h4 className="text-xl sm:text-2xl font-display font-black uppercase tracking-tight text-white">
                Not Sure Which Program Matches Your Goal?
              </h4>
              <p className="text-xs sm:text-sm text-slate-300 font-sans leading-relaxed">
                Take our AI-assisted Physique Assessment or chat with our automated Gemini coach to formulate your ideal nutrition deficit, macro ratios, and program schedule.
              </p>
            </div>
            
            <div className="flex flex-col sm:flex-row items-center gap-3 shrink-0 relative z-10 w-full md:w-auto">
              <button
                onClick={() => setView("bmiCalculator")}
                className="w-full sm:w-auto py-3.5 px-6 rounded-2xl bg-[#D32F2F] hover:bg-[#B71C1C] text-white font-sans font-black text-xs uppercase tracking-wider transition duration-200 shadow-lg cursor-pointer flex items-center justify-center gap-2 border-0"
              >
                <Activity className="w-4 h-4" />
                <span>Calculate Body Stats & Macros</span>
              </button>
              <button
                onClick={() => setView("coach")}
                className="w-full sm:w-auto py-3.5 px-5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-mono font-bold text-xs uppercase tracking-wider transition duration-200 cursor-pointer flex items-center justify-center gap-2 border border-white/10"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Ask AI Coach</span>
              </button>
            </div>
          </div>

        </motion.div>
      </section>

      {/* 4. PREMIUM INSTRUMENTS SECTION */}
      <section className="py-20 sm:py-24 bg-white dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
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
            <div className="p-6 bg-[#F7F7F7] dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-[#E53935] flex items-center justify-center text-white mb-5">
                <Play className="w-4 h-4 fill-current" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">0.5x Slow Biomechanics</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                Observe precision muscle insertions with ultra-slow performance playback. Lock perfect concentric angles easily.
              </p>
            </div>

            <div className="p-6 bg-[#F7F7F7] dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4AF37] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-[#18181D] border border-[#D4AF37]/40 flex items-center justify-center text-[#9A7B1C] dark:text-[#D4AF37] mb-5">
                <Flame className="w-4 h-4" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">3s Eccentric Guidance</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                Focus on high-tension eccentric phases with dynamic countdown tools. Maximize motor unit recruitment safely.
              </p>
            </div>

            <div className="p-6 bg-[#F7F7F7] dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-[#E53935] flex items-center justify-center text-white mb-5">
                <Clipboard className="w-4 h-4 text-white" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">Anatomical Guides</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                Prevent joints from heavy strain. See crystal clear muscle activation layouts for back, legs, and shoulder splits.
              </p>
            </div>

            <div className="p-6 bg-[#F7F7F7] dark:bg-[#121216] rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#D4AF37] transition-all duration-250 text-left">
              <div className="w-10 h-10 rounded-full bg-white dark:bg-[#18181D] border border-[#D4AF37]/40 flex items-center justify-center text-[#9A7B1C] dark:text-[#D4AF37] mb-5">
                <Shield className="w-4 h-4" />
              </div>
              <h4 className="font-display font-black text-sm uppercase text-[#171717] dark:text-white mb-2">Secured Access System</h4>
              <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans">
                Direct clearances with completely transparent renewals management. Start or change subscription terms instantly.
              </p>
            </div>
          </div>

        </motion.div>
      </section>

      {/* 4.6 THE SCIENCE OF BELLY FAT OXIDATION & WEIGHT REDUCTION */}
      <section id="fat-loss-blueprint" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-b border-[#E5E5E5] dark:border-neutral-800">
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
              HOW TO BURN BELLY FAT <span className="text-[#E53935]">& LOSE WEIGHT</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 max-w-lg mx-auto leading-relaxed font-sans font-normal">
              Banish useless fitness myths. Explore the clinical biochemistry of lipid mobilization and learn exactly how to shred deep visceral belly fat safely.
            </p>
            <div className="h-1 w-16 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            
            {/* Left Column: The 4 Step Lipolysis Formula */}
            <div className="lg:col-span-7 bg-white dark:bg-[#121216] p-6 sm:p-10 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 text-left space-y-8">
              <h3 className="text-xl font-sans font-black uppercase text-[#171717] dark:text-white pb-3 border-b border-[#E5E5E5] dark:border-neutral-800">
                THE 4-PHASE LIPID MOBILIZATION PROTOCOL
              </h3>

              <div className="space-y-6">
                
                {/* Step 1 */}
                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    1
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Establish a Caloric Deficit Defensible Line
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                      Fat loss is governed by thermodynamics. You must consume 15% to 20% fewer calories than your Total Daily Energy Expenditure (TDEE). Our smart nutrition calibrator helps you customize this margin seamlessly using regional whole food staples.
                    </p>
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    2
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Trigger Lipolysis with 12-30-3 Incline Cardio
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                      Walking at a 12% incline gradient, at 3.0 mph speed pace, for 30 minutes continuous, pushes your cardiovascular system into Heart Rate Zone 2 (approx. 65% of max HR). This maximizes fat oxidation rates while preserving knee and joint cartilage.
                    </p>
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    3
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Prioritize High Eccentric-Tension Compound Lifts
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                      Isolating abs does not "spot-reduce" belly fat. Spot reduction is a biological impossibility. Instead, deploy heavy rows, depth squats, and chest presses. These activate major skeletal muscle groups, keeping insulin sensitivity high and resting metabolic rate elevated.
                    </p>
                  </div>
                </div>

                {/* Step 4 */}
                <div className="flex gap-4 items-start">
                  <div className="w-8 h-8 rounded-full bg-[#E53935] text-white flex items-center justify-center shrink-0 text-xs font-sans font-black">
                    4
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-sans font-black text-[#171717] dark:text-white uppercase">
                      Manage Cortisol, Satiety & Sleep Cycles
                    </h4>
                    <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                      High cortisol stress levels force the endocrine system to store visceral fat in the lower stomach area. Protect your sleep schedule, focus on high-volume high-satiety foods (spinach, local beans, lean beef, boiled plantains), and hydrate with 3.5L of water daily.
                    </p>
                  </div>
                </div>

              </div>
            </div>

            {/* Right Column: Visceral Fat Visual Guide Card */}
            <div className="lg:col-span-5 bg-white dark:bg-[#121216] p-8 sm:p-10 rounded-3xl border border-[#E5E5E5] dark:border-neutral-800 text-left flex flex-col justify-between relative overflow-hidden shadow-lg">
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
                  <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-normal">
                    Visceral belly fat wraps around your inner organs. It is highly active metabolically but can be systematically metabolized by following a sustained deficit coupled with incline compound cardio. 
                  </p>
                </div>

                {/* Bio indicators */}
                <div className="p-4 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 space-y-3">
                  <div className="flex justify-between items-center text-[11px]">
                    <span className="text-[#555555] dark:text-neutral-400 font-sans font-normal">Cardio Incline Target:</span>
                    <span className="font-mono text-[#E53935] font-black">12% Gradient</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] border-t border-[#E5E5E5] dark:border-neutral-800 pt-2">
                    <span className="text-[#555555] dark:text-neutral-400 font-sans font-normal">Protein Intake Minimum:</span>
                    <span className="font-mono text-emerald-600 dark:text-emerald-400 font-bold">2.0g per kg BW</span>
                  </div>
                  <div className="flex justify-between items-center text-[11px] border-t border-[#E5E5E5] dark:border-neutral-800 pt-2">
                    <span className="text-[#555555] dark:text-neutral-400 font-sans font-normal">Lifting Session Goal:</span>
                    <span className="font-mono text-[#9A7B1C] dark:text-[#D4AF37] font-bold">3s Eccentric Sets</span>
                  </div>
                </div>
              </div>

            </div>

          </div>
        </motion.div>
      </section>

      {/* 4.5 SOCIAL PROOF TESTIMONIALS */}
      <section id="social-proof" className="py-20 sm:py-24 bg-white dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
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
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 font-sans max-w-lg mx-auto font-semibold">
              Join 3,400+ members who have successfully re-engineered their body weight, athletic stamina, and muscle definition.
            </p>
          </div>

          {/* Testimonial Filter Category Buttons */}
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
                    : "bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 text-[#555555] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white"
                }`}
              >
                {filter}
              </button>
            ))}
          </div>

          {/* Testimonials Grid */}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {sortedVerifiedReviews
              .filter(r => reviewFilter === "All" || r.goal === reviewFilter)
              .slice(0, showAllReviews ? undefined : 6)
              .map((review, idx) => (
                <div
                  key={idx}
                  className="bg-[#F7F7F7] dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 p-6 rounded-2xl flex flex-col justify-between space-y-6 hover:border-[#D4AF37]/40 transition duration-150"
                >
                  <div className="space-y-4">
                    {/* Stars & Goal */}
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

                    {/* Review text */}
                    <p className="text-xs text-[#444444] dark:text-neutral-300 font-sans leading-relaxed italic font-medium">
                      "{review.content}"
                    </p>
                  </div>

                  {/* Profile Details footer */}
                  <div className="pt-4 border-t border-[#E5E5E5] dark:border-neutral-800 flex items-center justify-between">
                    <div>
                      <h4 className="font-sans font-bold text-xs text-[#171717] dark:text-white leading-tight">
                        {review.name}
                      </h4>
                      <p className="text-[9px] text-[#666666] dark:text-neutral-500 font-mono">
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

          {/* Load More Button */}
          {sortedVerifiedReviews.filter(r => reviewFilter === "All" || r.goal === reviewFilter).length > 6 && (
            <div className="text-center mt-12">
              <button
                onClick={() => setShowAllReviews(!showAllReviews)}
                className="px-6 py-3 min-h-[44px] bg-[#F7F7F7] dark:bg-[#121216] hover:bg-[#E53935] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white hover:text-white font-mono text-[10px] font-black uppercase tracking-widest rounded-xl transition cursor-pointer"
              >
                {showAllReviews ? "SHOW FEWER STORIES" : "EXPLORE ALL VERIFIED STORIES"}
              </button>
            </div>
          )}

        </motion.div>
      </section>

      {/* 4.5 PREMIUM TRANSLATION SHOWCASE: 5-MONTH BELLY FAT SHRED PROGRAM */}
      <section className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-b border-[#E5E5E5] dark:border-neutral-800 overflow-hidden relative">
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
            <p className="text-xs sm:text-sm text-[#555555] dark:text-neutral-400 max-w-xl mx-auto leading-relaxed font-sans font-semibold">
              Deploy our masterfully sequenced, science-first transformation suite. 
              Accelerate metabolic conditioning and target sustainable deep visceral fat loss.
            </p>
            <div className="h-1 w-20 bg-[#E53935] mx-auto mt-4" />
          </div>

          <div className="grid lg:grid-cols-12 gap-8 items-center">
            
            {/* Left: Scientific Integrity Panel */}
            <div className="lg:col-span-7 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 p-8 rounded-3xl space-y-6 text-left shadow-lg">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 bg-[#E53935]/15 border border-[#E53935]/30 rounded-2xl flex items-center justify-center text-[#E53935] shrink-0">
                  <Shield className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase text-[#171717] dark:text-white font-display">Biomechanical Fact Check</h3>
                  <p className="text-xs text-[#555555] dark:text-neutral-400 mt-1 leading-relaxed font-medium">
                    Spot reduction is a biological myth. Adipose tissue breakdown is systemic. 
                    Our program centers on maximizing full-body metabolic output, compound mechanical tension, and calorie-deficit preservation. 
                    As total body fat decreases, your midsection defines itself permanently.
                  </p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-4 border-t border-[#E5E5E5] dark:border-neutral-800">
                
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <Flame className="w-4 h-4 text-[#E53935]" />
                    <h4 className="text-xs font-black uppercase text-[#E53935]">Metabolic Conditioning</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-relaxed font-medium">
                    Progressive core isolation mixed with compound calorie crushers (Day 1, 3, 5, 7).
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <Zap className="w-4 h-4 text-[#9A7B1C] dark:text-[#D4AF37]" />
                    <h4 className="text-xs font-black uppercase text-[#9A7B1C] dark:text-[#D4AF37]">Aerobic Runs (2-3x/Wk)</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-relaxed font-medium">
                    Sequenced 3-5 KM steady-state cardio to maximize lipid transport and oxidation.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <h4 className="text-xs font-black uppercase text-emerald-600 dark:text-emerald-400">Thermal Post-Meal Walks</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-relaxed font-medium">
                    Activating 10-20 minute walks after major meals to elevate immediate caloric dispersion.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#171717] dark:text-white">
                    <CheckCircle className="w-4 h-4 text-[#E53935]" />
                    <h4 className="text-xs font-black uppercase text-[#E53935]">Fluid Balance Ring</h4>
                  </div>
                  <p className="text-[11px] text-[#555555] dark:text-neutral-400 leading-relaxed font-medium">
                    Hourly calculated hydration targets combined with 3x weekly Lemon-Cucumber water infusions.
                  </p>
                </div>

              </div>
            </div>

            {/* Right: Immersive Product Preview and CTA Callout */}
            <div className="lg:col-span-5 bg-white dark:bg-[#121216] border border-[#D4AF37]/30 p-8 rounded-3xl text-center flex flex-col justify-between h-full min-h-[380px] relative overflow-hidden group shadow-lg">
              <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full bg-[#E53935]/10 group-hover:bg-[#E53935]/15 transition-colors duration-500" />
              
              <div className="space-y-4 relative z-10 text-left">
                <span className="text-[9px] font-mono font-black text-[#9A7B1C] dark:text-[#D4AF37] uppercase tracking-widest">
                  PREMIUM GOLD LABEL
                </span>
                <h3 className="text-lg font-black uppercase text-[#171717] dark:text-white font-display">
                  Interactive Dashboard Included
                </h3>
                
                <p className="text-xs text-[#555555] dark:text-neutral-400 leading-relaxed font-sans font-medium">
                  Gain a persistent, premium dashboard to track your 20-week milestones, log weight/waist metrics, 
                  upload progress diaries, calculate daily scores, and configure alert schedules.
                </p>

                <div className="bg-[#F7F7F7] dark:bg-[#18181D] p-4 rounded-2xl border border-[#E5E5E5] dark:border-neutral-800 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between text-[10px] text-[#666666] dark:text-neutral-400 font-bold uppercase">
                    <span>Program Duration</span>
                    <span className="text-[#171717] dark:text-white font-black">5 Months (20 Weeks)</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#666666] dark:text-neutral-400 font-bold uppercase">
                    <span>Target Frequency</span>
                    <span className="text-[#171717] dark:text-white font-black">3-4 Workouts / Week</span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[#666666] dark:text-neutral-400 font-bold uppercase">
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
                    className="w-full min-h-[48px] py-4 bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-black text-xs uppercase tracking-widest rounded-xl transition shadow-lg flex items-center justify-center gap-2 cursor-pointer border-0"
                  >
                    <Lock className="w-4 h-4 text-white" />
                    <span>UNLOCK WITH PREMIUM ACTIVE</span>
                  </button>
                )}
                <p className="text-[9px] text-[#666666] dark:text-neutral-500 font-mono mt-3 uppercase font-semibold">
                  Zero additional cost for Premium Subscriptions.
                </p>
              </div>
            </div>

          </div>
        </motion.div>
      </section>

      {/* 6. DYNAMIC ACCORDION FAQS SYSTEM */}
      <section id="faqs-segment" className="py-20 sm:py-24 bg-white dark:bg-black border-b border-[#E5E5E5] dark:border-neutral-800">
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
                className="overflow-hidden rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#121216]"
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
                  <ChevronDown className={`w-4 h-4 text-[#666666] dark:text-neutral-400 shrink-0 transition-transform duration-300 ${openFAQ === idx ? "rotate-180" : ""}`} />
                </button>
                
                <div 
                  className={`transition-all duration-300 ease-in-out overflow-hidden ${
                    openFAQ === idx ? "max-h-[300px] border-t border-[#E5E5E5] dark:border-neutral-800 p-5 bg-white dark:bg-[#18181D]" : "max-h-0"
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
      <section id="contact" className="py-20 sm:py-24 bg-[#F7F7F7] dark:bg-[#0B0B0F] border-b border-[#E5E5E5] dark:border-neutral-800">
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

          <div className="max-w-2xl mx-auto bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 p-8 sm:p-10 rounded-2xl shadow-lg relative overflow-hidden">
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
                    className="mt-4 px-5 py-2.5 min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl text-[10px] font-sans font-black uppercase tracking-wider transition inline-block mx-auto text-center cursor-pointer"
                  >
                    Send another message
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleContactSubmit} className="space-y-6 text-left">
                <div className="grid sm:grid-cols-2 gap-6">
                  {/* Name field */}
                  <div className="space-y-1.5">
                    <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-widest">YOUR FULL NAME</label>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs font-sans"
                      placeholder="e.g. Alex Johnson"
                    />
                  </div>

                  {/* Email field */}
                  <div className="space-y-1.5">
                    <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-widest">EMAIL ADDRESS</label>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs font-sans"
                      placeholder="e.g. alex@domain.com"
                    />
                  </div>
                </div>

                {/* Goal category field */}
                <div className="space-y-1.5">
                  <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-widest">PRIMARY PHYSICAL GOAL</label>
                  <select
                    value={contactGoal}
                    onChange={(e) => setContactGoal(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs font-sans uppercase font-bold"
                  >
                    <option value="hypertrophy">Hypertrophy (Anabolic Muscle Gain)</option>
                    <option value="fat_loss">Fat Shred Cycles (Metabolic Burn)</option>
                    <option value="calisthenics">Bodyweight Leverage stability</option>
                    <option value="rehabilitation">Joint Posture Rehabilitation</option>
                    <option value="nutrition">Custom Macronutrient profiling</option>
                  </select>
                </div>

                {/* Message details field */}
                <div className="space-y-1.5">
                  <label className="block text-[9px] font-sans font-black text-[#666666] dark:text-neutral-400 uppercase tracking-widest">SPECIFIC ATHLETIC ENQUIRY</label>
                  <textarea
                    required
                    rows={4}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-[#E5E5E5] dark:border-neutral-800 bg-[#F7F7F7] dark:bg-[#18181D] text-[#171717] dark:text-white focus:ring-2 focus:ring-[#E53935]/40 focus:outline-none transition text-xs leading-relaxed"
                    placeholder="Describe your current lifting stats, weekly training splits, and any dietary requirements..."
                  />
                </div>

                {contactError && (
                  <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 rounded-xl text-xs font-semibold text-red-700 dark:text-red-300">
                    {contactError}
                  </div>
                )}

                {/* Submit button */}
                <button
                  type="submit"
                  disabled={isSubmittingContact}
                  className="w-full min-h-[48px] py-4 bg-[#E53935] hover:bg-[#C62828] text-white font-sans font-black text-xs uppercase cursor-pointer rounded-xl transition duration-200 flex items-center justify-center gap-2 tracking-widest shadow-md active:scale-98"
                >
                  {isSubmittingContact ? "TRANSMITTING INQUIRY..." : "SEND SIGNAL MESSAGE"}
                </button>
              </form>
            )}
          </div>

        </motion.div>
      </section>

      {/* 10. SYSTEM FOOTER */}
      <footer className="bg-black text-neutral-300 border-t border-neutral-800 py-16 font-sans text-left transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-8 lg:gap-12">
          
          <div className="space-y-4 col-span-1 sm:col-span-2 lg:col-span-1">
            <Logo variant="dark" size="sm" showSubtext={true} />
            <p className="text-xs text-neutral-400 leading-relaxed font-sans">
              Deploying elite exercise kinesis benchmarks, absolute macronutrient nutrition tracking, and unified AI-powered consultation.
            </p>
          </div>

          <div>
            <h4 className="text-[10px] font-sans font-black uppercase tracking-widest text-[#D4AF37] mb-3">Training Solutions</h4>
            <ul className="space-y-1.5 text-xs text-neutral-400 font-sans">
              <li><button onClick={() => setView("library")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Treadmill Walk 12-30-3</button></li>
              <li><button onClick={() => setView("library")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Chest Isolation Press</button></li>
              <li><button onClick={() => setView("library")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Home Shred Workouts</button></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[10px] font-sans font-black uppercase tracking-widest text-[#D4AF37] mb-3">Premium Features</h4>
            <ul className="space-y-1.5 text-xs text-neutral-400 font-sans">
              <li><button onClick={() => setView("home")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Flexible Selectors</button></li>
              <li><button onClick={() => setView("daily-plan")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Daily Training Schedule</button></li>
              <li><button onClick={() => setView("coach")} className="hover:text-[#E53935] transition-colors cursor-pointer text-left">Gemini AI Assistant</button></li>
            </ul>
          </div>

          <div>
            <h4 className="text-[10px] font-sans font-black uppercase tracking-widest text-[#D4AF37] mb-3">Customer Support</h4>
            <div className="text-xs text-neutral-400 leading-relaxed font-sans space-y-2">
              <p>Have questions or inquiries? Contact Coach Alex directly:</p>
              <div>
                <span className="font-bold text-[#E53935] uppercase text-[9px] block">Email Address</span>
                <a href={`mailto:${BRAND_CONTACTS.email}`} className="text-[10px] text-white bg-[#E53935] px-2.5 py-1 rounded inline-block font-mono hover:bg-[#C62828] transition-colors mt-0.5">{BRAND_CONTACTS.email}</a>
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
        
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 mt-8 border-t border-neutral-800 text-left text-xs text-neutral-500">
          <p>© 2026 Alex Fitness Inc. All rights reserved.</p>
        </div>

      </footer>
    </div>
  );
}

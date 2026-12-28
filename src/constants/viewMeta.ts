import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Award,
  BarChart3,
  BookOpen,
  Calculator,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Compass,
  CreditCard,
  Download,
  Dumbbell,
  FileText,
  Flame,
  HeartPulse,
  Home,
  LayoutDashboard,
  PlayCircle,
  Settings,
  Shield,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Trophy,
  User,
  Users,
  Utensils,
  Bookmark,
  LogIn
} from "lucide-react";
import type { AppView } from "./routes";

export type ScreenKind = "tab" | "push" | "sheet";

export interface ViewMetaEntry {
  title: string;
  icon: LucideIcon;
  kind: ScreenKind;
  showBack: boolean;
}

export const VIEW_META: Record<AppView, ViewMetaEntry> = {
  home: { title: "Home", icon: Home, kind: "tab", showBack: false },
  challenges: { title: "Challenges", icon: Trophy, kind: "tab", showBack: false },
  "training-hub": { title: "Training Hub", icon: Trophy, kind: "tab", showBack: false },
  "progress-tracker": { title: "Progress", icon: Activity, kind: "tab", showBack: false },
  tracker: { title: "Progress", icon: Activity, kind: "tab", showBack: false },
  "activity-tracker": { title: "Progress", icon: Activity, kind: "tab", showBack: false },
  cardio: { title: "Cardio", icon: HeartPulse, kind: "tab", showBack: false },
  strength: { title: "Strength Rankings", icon: Trophy, kind: "push", showBack: true },
  profile: { title: "Profile", icon: User, kind: "tab", showBack: false },
  account: { title: "Profile", icon: User, kind: "tab", showBack: false },
  nutrition: { title: "Nutrition", icon: Utensils, kind: "tab", showBack: false },

  education: { title: "Guides", icon: BookOpen, kind: "push", showBack: true },
  library: { title: "Workout Library", icon: Dumbbell, kind: "push", showBack: true },
  "workout-generator": { title: "Workout Builder", icon: ClipboardList, kind: "push", showBack: true },
  "workout-videos": { title: "Workout Videos", icon: PlayCircle, kind: "push", showBack: true },
  "saved-exercises": { title: "Saved Exercises", icon: Bookmark, kind: "push", showBack: true },
  coach: { title: "AI Coach", icon: Sparkles, kind: "push", showBack: true },
  "daily-plan": { title: "Daily Plan", icon: Calendar, kind: "push", showBack: true },
  "immortal-90": { title: "90-Day Challenge", icon: Flame, kind: "push", showBack: true },
  "custom-program": { title: "Program", icon: Dumbbell, kind: "push", showBack: true },
  "free-workout": { title: "Free Workout", icon: Dumbbell, kind: "push", showBack: true },
  community: { title: "Community", icon: Users, kind: "push", showBack: true },
  "weekly-reports": { title: "Weekly Reports", icon: BarChart3, kind: "push", showBack: true },
  "daily-habit-tracker": { title: "Daily Habits", icon: CheckCircle2, kind: "push", showBack: true },
  "daily-calibration-desk": { title: "Daily Check-In", icon: ClipboardList, kind: "push", showBack: true },
  handbook: { title: "Handbook", icon: BookOpen, kind: "push", showBack: true },
  "weight-trajectory": { title: "Weight Trend", icon: TrendingUp, kind: "push", showBack: true },
  dashboard: { title: "Dashboard", icon: LayoutDashboard, kind: "push", showBack: true },
  "belly-fat-shred": { title: "Belly Fat Shred", icon: Flame, kind: "push", showBack: true },
  "women-confidence": { title: "Women Confidence", icon: Award, kind: "push", showBack: true },
  "home-workout-challenge": { title: "Home 180", icon: Trophy, kind: "push", showBack: true },
  "180-day-challenge": { title: "Home 180", icon: Trophy, kind: "push", showBack: true },
  "home-challenge": { title: "Home 180", icon: Trophy, kind: "push", showBack: true },
  "posture-vitality": { title: "Posture & Vitality", icon: HeartPulse, kind: "push", showBack: true },
  "posture-challenge": { title: "Posture & Vitality", icon: HeartPulse, kind: "push", showBack: true },
  "lifestyle-academy": { title: "Lifestyle Academy", icon: Compass, kind: "push", showBack: true },
  "hybrid-warrior-180": { title: "Hybrid Warrior", icon: Flame, kind: "push", showBack: true },
  "hybrid-warrior": { title: "Hybrid Warrior", icon: Flame, kind: "push", showBack: true },
  "challenge-engine": { title: "Challenge Engine", icon: Shield, kind: "push", showBack: true },
  "workout-engine": { title: "Workout Engine", icon: Shield, kind: "push", showBack: true },
  "admin-challenge-engine": { title: "Challenge Engine", icon: Shield, kind: "push", showBack: true },
  pricing: { title: "Premium", icon: CreditCard, kind: "sheet", showBack: true },
  store: { title: "Store", icon: ShoppingBag, kind: "push", showBack: true },
  "product-detail": { title: "Product", icon: ShoppingBag, kind: "push", showBack: true },
  "printable-pdfs": { title: "PDF Journal", icon: FileText, kind: "push", showBack: true },
  "printable-pdf-detail": { title: "Journal Details", icon: FileText, kind: "push", showBack: true },
  "printable-pdf-success": { title: "Order Ready", icon: CheckCircle2, kind: "sheet", showBack: false },
  "my-digital-products": { title: "My Journals", icon: FileText, kind: "push", showBack: true },
  onboarding: { title: "Welcome Setup", icon: Sparkles, kind: "sheet", showBack: false },
  start: { title: "My Profile", icon: User, kind: "sheet", showBack: true },
  login: { title: "Sign In", icon: LogIn, kind: "sheet", showBack: true },
  signin: { title: "Sign In", icon: LogIn, kind: "sheet", showBack: true },
  signup: { title: "Create Account", icon: LogIn, kind: "sheet", showBack: true },
  register: { title: "Create Account", icon: LogIn, kind: "sheet", showBack: true },
  auth: { title: "Sign In", icon: LogIn, kind: "sheet", showBack: true },
  admin: { title: "Admin", icon: Shield, kind: "push", showBack: true },
  "payment-success": { title: "Payment Confirmed", icon: CheckCircle2, kind: "sheet", showBack: false },
  bmiCalculator: { title: "Body Stats", icon: Calculator, kind: "push", showBack: true },
  calculator: { title: "Body Stats", icon: Calculator, kind: "push", showBack: true },
  "success-stories": { title: "Success Stories", icon: Award, kind: "push", showBack: true },
  settings: { title: "Settings", icon: Settings, kind: "push", showBack: true },
  preferences: { title: "Settings", icon: Settings, kind: "push", showBack: true },
  install: { title: "Install App", icon: Download, kind: "push", showBack: true },
  "not-found": { title: "Page Not Found", icon: Home, kind: "push", showBack: true }
};

export function getViewMeta(view: string): ViewMetaEntry {
  return (
    (VIEW_META as Record<string, ViewMetaEntry>)[view] || {
      title: "AlexFitnessHub",
      icon: Home,
      kind: "push",
      showBack: true
    }
  );
}

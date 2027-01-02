export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  username?: string;
  usernameLower?: string;
  photoURL?: string;
  role: "user" | "admin";
  subscription?: "free" | "premium" | "none";
  subscriptionStatus: "free" | "premium";
  isPremium?: boolean;
  premiumAccess?: boolean;
  subscriptionTier: "monthly" | "yearly" | "none";
  subscriptionExpiry?: string | null;
  subscriptionPlan?: "monthly" | "yearly" | "multi" | "none";
  subscriptionActivationDate?: string;
  paymentReference?: string;
  paymentProvider?: "paystack" | "app_store" | "play_store";
  accountType?: string;
  badge?: string;
  isFreeTrial?: boolean;
  freeTrialStatus?: "active" | "expired" | "none";
  freeTrialDaysRemaining?: number;
  fitnessGoals?: string;
  weight?: number; // in kg
  height?: number; // in cm
  gender?: string;
  createdAt?: string;

  // Onboarding & Personalization Details
  onboarded?: boolean; // Deprecated legacy field; read-only migration compatibility
  onboardingCompleted?: boolean;
  onboardingCompletedAt?: unknown;
  onboardingStep?: number;
  age?: number;
  dateOfBirth?: string;
  targetWeight?: number;
  activityLevel?: string;
  goalPace?: "slow" | "steady" | "fast" | "gentle" | "focused";
  workoutExperience?: string;
  fitnessLevel?: "Beginner" | "Intermediate" | "Advanced" | string;
  workoutPreference?: string;
  cardioPreference?: "run" | "walk" | "ride" | "none";
  dietaryPreference?: string;
  availableDays?: number;
  trainingLocation?: "Home" | "Gym";
  timeZone?: string;
  absWorkoutPreference?: "dedicated_day" | "cardio_abs" | "leg_day" | "smart_adaptive";

  // Detailed AI Coach & Nutrition Planning Fields
  availableEquipment?: string;
  foodAllergies?: string;
  foodDislikes?: string;
  country?: string;
  currency?: string;
  foodBudget?: string;
  cookingTimeMin?: number;
  cravings?: string[];
  sugarMode?: "limit" | "cut";
  dailySugarBudgetG?: number;
  nutritionChallengesJoined?: string[];
  healthRestrictions?: string;
  dailySchedule?: string;
  wakeUpTime?: string;
  bedTime?: string;
  countryRegion?: string;
  lifestyleHabits?: import("./constants/lifestyleHabits").LifestyleHabits;

  // Hydration & Personalized Nutrition Calibration
  waterGoal?: number; // calculated target in ml
  waterIntakeToday?: number; // accumulated ml
  waterLastLogged?: string; // date string YYYY-MM-DD
  nutritionProfile?: NutritionProfile;
  workoutTrack?: "male" | "female";
  targetZones?: string[];
  injuries?: string[];
  sessionLength?: string;
  preferredTime?: string;
  daysPerWeek?: number;
  preferredTrainingDays?: number;
  equipment?: string[];
  noEquipment?: boolean;
  workoutAvailability?: {
    daysPerWeek?: number;
    sessionLength?: string;
    preferredTime?: string;
  };
  trainingPreferences?: {
    workoutTrack?: "male" | "female";
    targetZones?: string[];
    injuries?: string[];
    trainingLocation?: "Home" | "Gym";
    sessionLength?: string;
    preferredTime?: string;
  };
  status?: string;
  isBlocked?: boolean;
  isActive?: boolean;
  themePreference?: "system" | "light" | "dark";
  activeProgramId?: string;
  activeProgramUpdatedAt?: string;
  workoutReminderSchedule?: WorkoutReminderSchedule;
}

export type NutritionGoalKey = "lose" | "maintain" | "gain";

export interface NutritionProfile {
  goal: NutritionGoalKey;
  calorieTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  waterTargetMl: number;
  waterTargetGlasses: number; // 250 ml per glass
  stapleFoods: string[];
  mealsPerDay: number;
  bmr: number;
  tdee: number;
  pace?: string;
  updatedAt: string;
}

export interface WorkoutReminderSchedule {
  enabled: boolean;
  scheduledTime: string; // "HH:mm" 24h format, e.g. "08:00"
  leadTimeMinutes: number; // 0, 15, 30, 60
  activeDays: number[]; // 0=Sun, 1=Mon, ..., 6=Sat
  soundEnabled: boolean;
  programPreference?: string; // e.g. "90_day_immortal" | "daily_plan" | "all"
  customLabel?: string;
  emailNotificationsEnabled?: boolean;
  notificationEmail?: string;
  lastFiredDate?: string; // "YYYY-MM-DD"
  lastFiredTimestamp?: number;
}

export interface SavedWorkout {
  id: string; // exercise ID
  savedAt: string;
}

export interface ActivityLog {
  id: string;
  exerciseId: string;
  exerciseName: string;
  date: string; // ISO string
  weight?: number; // logged load
  reps?: number;
  duration?: string; // duration of cardiovascular
  notes?: string;
}

export interface WeightGoalLog {
  id: string;
  date: string; // YYYY-MM-DD
  weight: number; // in kg
  bodyFat?: number; // optional %
}

export interface PaystackTransaction {
  id: string;
  reference: string;
  amount: number;
  plan: "monthly" | "yearly" | "multi";
  status: string;
  paidAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  message: string;
  timestamp: string;
}

export type CommunityCategory =
  | "General Discussion"
  | "Workout Result"
  | "Progress Picture"
  | "Transformation Story"
  | "Achievement"
  | "Challenge"
  | "Nutrition & Fuel"
  | "Form Check"
  | "Motivation";

export interface CommunityCommentItem {
  id: string;
  postId?: string;
  userId: string;
  userDisplayName: string;
  userUsername?: string;
  userPhotoUrl?: string;
  content: string;
  createdAt: string;
  parentId?: string; // For nested replies
  replyToDisplayName?: string;
}

export interface CommunityNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  senderUsername?: string;
  senderPhotoUrl?: string;
  type: "like" | "comment" | "reply" | "follow" | "repost" | "save" | "share" | "partner_ping" | "partner_ping_reply";
  postId?: string;
  postSnippet?: string;
  commentId?: string;
  commentText?: string;
  read: boolean;
  createdAt: string;
}

export interface CommunityUserProfile {
  userId: string;
  displayName: string;
  username?: string;
  photoURL?: string;
  bio?: string;
  fitnessInterests?: string[];
  primaryGoal?: string;
  location?: string;
  badge?: string;
  postsCount: number;
  followersCount: number;
  followingCount: number;
  joinedAt?: string;
  updatedAt?: string;
}

// Social Community Post
export interface CommunityPost {
  id: string;
  userId: string;
  userDisplayName: string;
  userUsername?: string;
  userPhotoUrl?: string;
  userEmail: string;
  authorVerified?: boolean;
  authorTier?: "premium" | "admin" | "free" | string;
  content: string;
  category: CommunityCategory;
  imageUrl?: string;
  mediaUrls?: string[];
  mediaPaths?: string[];
  videoUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  mediaType?: "image" | "video" | "audio" | "none";
  challengeId?: string;
  challengeTitle?: string;
  challengeDayNumber?: number;
  likeCount?: number;
  commentCount?: number;
  sharesCount?: number;
  repostsCount?: number;
  repostedFrom?: {
    postId: string;
    userId: string;
    userDisplayName: string;
    userUsername?: string;
    createdAt?: string;
  };
  cardioMeta?: {
    activityId: string;
    activityType: string;
    distanceKm: number;
    movingTimeSec: number;
    caloriesBurned: number;
    avgPaceSecPerKm?: number;
    startTime?: string;
    endTime?: string;
    userTimeZone?: string;
    localStartTimeLabel?: string;
    localEndTimeLabel?: string;
  };
  strengthResult?: {
    exerciseName: string;
    weightLiftedKg?: number;
    prText?: string;
    tonnageKg?: number;
    durationSec?: number;
    caloriesBurned?: number;
    prBadge?: string;
  };
  workoutMeta?: {
    exerciseName?: string;
    tonnageKg?: number;
    durationSec?: number;
    caloriesBurned?: number;
    personalRecords?: Array<{ exerciseName: string; valueDisplay: string }>;
  };
  title?: string;
  workoutType?: string;
  manualStats?: {
    tonnageKg?: number;
    timeHours?: number;
    timeMinutes?: number;
    totalMinutes?: number;
    calories?: number;
  };
  manualPRs?: Array<{
    exerciseName: string;
    oneRmKg: number;
  }>;
  mediaItems?: Array<{
    url: string;
    type: "image" | "video";
    thumbUrl?: string;
    posterUrl?: string;
  }>;
  authorBadgeTitle?: string;
  authorBadgeVariant?: "silver" | "gold";
  authorStreakDays?: number;
  likedByPreview?: Array<{
    name: string;
    avatarUrl?: string;
  }>;
  likes: string[]; // list of user Uids
  comments: CommunityCommentItem[];
  reports?: string[]; // list of user Uids who reported it
  visibility?: "public" | "followers" | "private";
  isEdited?: boolean;
  status: "active" | "moderated" | "reported" | "hidden";
  createdAt: string; // ISO string
  updatedAt?: string;
}

export interface PostBookmark {
  id: string;
  userId: string;
  postId: string;
  createdAt: string;
}

// Dedicated Success Testimonial (Success Story)
export interface Testimonial {
  id: string;
  userId: string;
  userDisplayName: string;
  userEmail: string;
  category: "Weight Loss" | "Muscle Building" | "General Journey" | "Transformation Story";
  rating: number; // 1-5 star rating
  content: string;
  beforeImageUrl?: string;
  afterImageUrl?: string;
  approved: boolean; // Needs admin approval before listed globally
  createdAt: string; // ISO string
}

export type PopupMessageType =
  | "joined"
  | "workout_completed"
  | "milestone"
  | "upgrade"
  | "review";

export interface PopupTestimonial {
  id: string;
  name: string;
  country: string;
  avatar: string;
  rating: number;
  review: string;
  membership_plan: string;
  created_at: string;
  status: "enabled" | "disabled";
  action?: string;
  timeText?: string;
  messageType?: PopupMessageType;
}

export interface CustomProgram {
  id: string;
  userId: string;
  name: string;
  description: string;
  createdAt: string;
  schedule: {
    day: string;
    focus: string;
    exercises: {
      id: string;
      name: string;
      sets: number;
      reps: number;
      notes?: string;
    }[];
    mealPlan?: string;
  }[];
}

export interface VitalsLog {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  restingHeartRate?: number; // in bpm
  sleepDuration: number; // in hours
  hydrationGlasses?: number; // in glasses (default 8)
  readinessScore?: number; // calculated 0-100 score
  energyLevel?: number; // 1-5 scale (optional)
  notes?: string;
  createdAt?: string;
}

export interface CalibrationGoals {
  id?: string;
  userId: string;
  dailyHydrationGoal: number; // target glasses (e.g., 10)
  dailySleepGoal: number; // target hours (e.g., 8.0)
  targetReadinessScore?: number; // target readiness % (e.g., 85)
  targetRestingHeartRate?: number; // target RHR in bpm (e.g., 60)
  updatedAt?: string;
}

export interface WorkoutLibraryFilters {
  searchQuery: string;
  selectedCategory: string;
  selectedDifficulty: string;
  selectedMuscleGroup: string;
  selectedEquipment: string;
  selectedExerciseType: string;
  selectedTrainingGoal: string;
  activeBrowseTab: "bodyparts" | "cardio" | "mobility" | "programs" | "all";
  selectedEnvironment?: "all" | "home" | "gym";
}

export interface ChallengeWorkout {
  id: string;
  name: string;
  sets: string | number;
  reps: string | number;
  customMediaUrl?: string;
  customMediaType?: "image" | "video";
  gifUrl?: string;
  imageUrl?: string;
  category?: string;
  muscleGroups?: string[];
  restTime?: string;
  notes?: string;
}

export interface ProgramProgressItem {
  programId: string;
  programTitle: string;
  category?: string;
  imageUrl?: string;
  viewName?: string; // view to navigate to e.g. "90-day-challenge", "belly-fat-shred", "academy", etc.
  enrolled: boolean;
  hasJoined?: boolean;
  enrolledByUser?: boolean;
  enrolledAt: string;
  currentDay: number;
  currentWeek?: number;
  currentWorkoutIndex: number;
  lastStoppedWorkoutName: string;
  lastStoppedWorkoutId?: string;
  lastStoppedAt: string; // ISO date
  completedWorkoutIds: string[];
  totalWorkouts: number;
  progressPercent: number; // 0 - 100
  notes?: string;
  challengeId?: string | number;
  challengeTitle?: string;
  completedCount?: number;
  isArchived?: boolean;
  archivedAt?: string;
  metadata?: Record<string, any>;
  [key: string]: any;
}

export interface ChallengeItem {
  id: string;
  title: string;
  description: string;
  category: string;
  goal: string;
  image: string;
  badgeId: string;
  badgeName: string;
  badgeColor: string;
  durationDays: number;
  isPremium: boolean;
  workouts: ChallengeWorkout[];
  createdAt?: string;
  createdBy?: string;
  isCustom?: boolean;
}

// --- ALEXFITNESSHUB STORE TYPES ---
export type ProductCategory = "Men" | "Women" | "ALEXFITNESSHUB Collections" | string;

export interface ProductColor {
  name: string;
  hex: string;
  image?: string;
}

export interface ProductSizeGuide {
  chest?: string;
  waist?: string;
  hips?: string;
  length?: string;
  inseam?: string;
  fitType?: "Compression" | "Athletic Tapered" | "True to Size" | "Oversized Fit" | string;
  notes?: string;
}

export interface ProductImage {
  id: string;
  url: string;
  displayOrder: number;
  isPrimary: boolean;
  altText?: string;
  createdAt?: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: ProductCategory;
  price: number; // in NGN
  originalPrice?: number; // optional strike-through price
  frontImage: string; // primary main product image
  backImage?: string;
  images: string[]; // array of up to 6 image URLs (index 0 is primary)
  imagePaths?: string[]; // Firebase Storage paths or subcollection refs for cleanup on delete
  gallery?: ProductImage[]; // dedicated structured relationship
  sizes: string[]; // e.g. ["S", "M", "L", "XL", "XXL"]
  colors: ProductColor[];
  stock: number;
  sizeStock?: Record<string, number | undefined>;
  sizeGuide?: ProductSizeGuide;
  fitType?: string;
  fabric?: string;
  features?: string[];
  featured?: boolean;
  isNewArrival?: boolean;
  badge?: string;
  rating?: number;
  reviewsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  id: string; // unique item key e.g. `${productId}-${size}-${color}`
  productId: string;
  name: string;
  category: ProductCategory;
  price: number;
  image: string;
  size: string;
  color: string;
  colorHex?: string;
  quantity: number;
  maxStock: number;
}

export interface StoreDeliveryInfo {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  address: string;
  city: string;
  state: string;
  postalCode?: string;
  country: string;
  deliveryNotes?: string;
}

export type StoreOrderStatus = 
  | "new" 
  | "confirmed" 
  | "processing" 
  | "ready_for_delivery" 
  | "shipped" 
  | "delivered" 
  | "cancelled" 
  | "refunded"
  | "pending";

export interface OrderStatusHistoryItem {
  status: StoreOrderStatus;
  timestamp: string;
  note?: string;
  updatedBy?: string;
}

export interface StoreOrder {
  id: string;
  orderNumber: string;
  userId?: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: StoreDeliveryInfo;
  items: CartItem[];
  subtotal: number;
  shippingFee: number;
  discount: number;
  totalAmount: number;
  currency: string;
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  paymentReference?: string;
  orderStatus: StoreOrderStatus;
  statusHistory?: OrderStatusHistoryItem[];
  trackingNumber?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStoreNotification {
  id: string;
  type: "store_order";
  title: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  productSummary: string;
  itemCount: number;
  totalAmount: number;
  paymentStatus: "pending" | "paid" | "failed";
  orderStatus: StoreOrderStatus;
  read: boolean;
  createdAt: string;
}

export * from "./types/cardio";

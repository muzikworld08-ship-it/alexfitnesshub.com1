import React, { useState, useEffect, useMemo } from "react";
import { useApp } from "../context/AppContext";
import { db, auth, OperationType, handleFirestoreError, safeFirestoreAddDoc, safeFirestoreDeleteDoc, getVerifiedFirebaseUid, waitForVerifiedFirebaseUid } from "../lib/firebase";
import PageHero from "./PageHero";
import YouTubePlayer from "./video/YouTubePlayer";
import { GymPageBackdrop } from "./GymBackgroundStage";
import { getCuratedFallback } from "../data/curatedVideos";
import { 
  collection, 
  getDocs, 
  query, 
  where, 
  doc, 
  serverTimestamp 
} from "firebase/firestore";
import { 
  Search, Play, Star, Clock, Eye, Calendar, X, 
  Sparkles, RotateCcw, TrendingUp, Compass, CheckCircle2,
  Trash2, ChevronRight, HelpCircle, ExternalLink
} from "lucide-react";

// Video entity interface
interface YouTubeVideo {
  id: string;
  title: string;
  channelTitle: string;
  description: string;
  thumbnail: string;
  duration: string;
  viewCount: string;
  publishedAt: string;
}

// Search History interface
interface SearchHistoryItem {
  id: string;
  query: string;
  timestamp: any;
}

// Favorite Video interface
interface FavoriteVideoItem {
  id: string; // firestore document id
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
  duration: string;
  viewCount: string;
  publishedAt: string;
}



export default function WorkoutVideos() {
  const { user } = useApp();
  
  // App view modes: "search" or "favorites"
  const [activeTab, setActiveTab] = useState<"search" | "favorites">("search");

  // Keep position on activeTab change

  // Core search state
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("");
  const [videos, setVideos] = useState<YouTubeVideo[]>([]);
  const [loading, setLoading] = useState(false);
  const [currentVideo, setCurrentVideo] = useState<YouTubeVideo | null>(null);

  // Suggestions search list
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // History & Favorites state
  const [historyList, setHistoryList] = useState<SearchHistoryItem[]>([]);
  const [favoritesList, setFavoritesList] = useState<FavoriteVideoItem[]>([]);
  
  // UI Toast message
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Defined static filter groups
  const filterCategories = [
    { label: "Chest", value: "chest" },
    { label: "Back", value: "back" },
    { label: "Shoulders", value: "shoulders" },
    { label: "Arms", value: "arms" },
    { label: "Legs", value: "legs" },
    { label: "Abs", value: "abs" },
    { label: "Full Body", value: "full body" },
    { label: "Cardio", value: "cardio" },
    { label: "Fat Loss", value: "fat loss" },
    { label: "Muscle Gain", value: "muscle gain" },
    { label: "Strength", value: "strength" },
    { label: "Home Workouts", value: "home workouts" },
    { label: "Gym Workouts", value: "gym workouts" },
    { label: "Beginner", value: "beginner" },
    { label: "Intermediate", value: "intermediate" },
    { label: "Advanced", value: "advanced" }
  ];

  // Quick popular search trigger cards
  const popularSearches = [
    { term: "Chloe Ting Six Pack", filter: "abs", subtitle: "Core Shaper" },
    { term: "Jeff Nippard Bench Science", filter: "chest", subtitle: "Pectoral Growth" },
    { term: "Athlean-X Wider Shoulders", filter: "shoulders", subtitle: "3D Deltoids" },
    { term: "Pamela Reif Fat Burn HIIT", filter: "cardio", subtitle: "EPOC Energy Boost" }
  ];

  // Show a snappy transient feedback banner
  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // ---------------------------------------------------------
  // FIREBASE INTEGRATION ENGINE (Search History & Favorites)
  // ---------------------------------------------------------

  // Load User Search History
  const loadSearchHistory = async () => {
    if (!user) return;
    try {
      const authUid = await waitForVerifiedFirebaseUid(user.uid, 2000);
      if (!authUid) return;
      const historyRef = collection(db, "video_search_history");
      const q = query(historyRef, where("userId", "==", authUid));
      const querySnapshot = await getDocs(q);
      const list: SearchHistoryItem[] = [];
      querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        list.push({
          id: docSnap.id,
          query: data.query,
          timestamp: data.timestamp
        });
      });
      // Sort client-side is simpler than building complex composite indices on Firestore
      list.sort((a, b) => {
        const timeA = a.timestamp?.seconds || 0;
        const timeB = b.timestamp?.seconds || 0;
        return timeB - timeA;
      });
      setHistoryList(list.slice(0, 8)); // Display top 8 entries
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, "video_search_history");
    }
  };

  // Load User Favorited Videos
  const loadFavorites = async () => {
    if (!user) return;
    try {
      const authUid = await waitForVerifiedFirebaseUid(user.uid, 2000);
      if (!authUid) return;
      const favRef = collection(db, "favorite_videos");
      const q = query(favRef, where("userId", "==", authUid));
      const querySnapshot = await getDocs(q);
      const list: FavoriteVideoItem[] = [];
      querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        list.push({
          id: docSnap.id,
          videoId: data.videoId,
          title: data.title,
          channelTitle: data.channelTitle,
          thumbnail: data.thumbnail,
          duration: data.duration,
          viewCount: data.viewCount,
          publishedAt: data.publishedAt
        });
      });
      setFavoritesList(list);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, "favorite_videos");
    }
  };

  // Add search term to history database
  const saveSearchToFirebase = async (term: string) => {
    const authUid = getVerifiedFirebaseUid(user?.uid);
    if (!authUid || !term.trim()) return;
    try {
      // Avoid duplicate subsequent listings
      const isDuplicate = historyList.some(h => h.query.toLowerCase() === term.trim().toLowerCase());
      if (isDuplicate) return;

      const historyPath = "video_search_history";
      await safeFirestoreAddDoc(collection(db, historyPath), {
        userId: authUid,
        query: term.trim(),
        timestamp: serverTimestamp()
      });
      loadSearchHistory();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "video_search_history");
    }
  };

  // Clear single search history item
  const deleteHistoryItem = async (e: React.MouseEvent, docId: string) => {
    e.stopPropagation();
    try {
      await safeFirestoreDeleteDoc(doc(db, "video_search_history", docId));
      setHistoryList(prev => prev.filter(item => item.id !== docId));
      triggerToast("Deleted search entry.");
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `video_search_history/${docId}`);
    }
  };

  // Toggle saving/bookmarking a video in Firestore
  const toggleFavoriteVideo = async (video: YouTubeVideo) => {
    const authUid = getVerifiedFirebaseUid(user?.uid);
    if (!authUid) {
      triggerToast("Sign in to favorite workouts and save lists!");
      return;
    }

    const exFav = favoritesList.find(f => f.videoId === video.id);

    if (exFav) {
      // Remove from favorites
      try {
        await safeFirestoreDeleteDoc(doc(db, "favorite_videos", exFav.id));
        setFavoritesList(prev => prev.filter(f => f.videoId !== video.id));
        triggerToast("Removed video from favorites.");
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `favorite_videos/${exFav.id}`);
      }
    } else {
      // Add to favorites
      try {
        const favPath = "favorite_videos";
        const newDocId = await safeFirestoreAddDoc(collection(db, favPath), {
          userId: authUid,
          videoId: video.id,
          title: video.title,
          channelTitle: video.channelTitle,
          thumbnail: video.thumbnail,
          duration: video.duration,
          viewCount: video.viewCount,
          publishedAt: video.publishedAt,
          savedAt: new Date().toISOString()
        });
        setFavoritesList(prev => [
          ...prev, 
          {
            id: newDocId || `fav_${Date.now()}`,
            videoId: video.id,
            title: video.title,
            channelTitle: video.channelTitle,
            thumbnail: video.thumbnail,
            duration: video.duration,
            viewCount: video.viewCount,
            publishedAt: video.publishedAt
          }
        ]);
        triggerToast("Saved workout video to favorites!");
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, "favorite_videos");
      }
    }
  };

  // Perform fetching search queries on component load
  useEffect(() => {
    // Fetch initial trending recommendation grid
    triggerSearch("", "", true);
    if (user) {
      loadSearchHistory();
      loadFavorites();
    }
  }, [user]);

  // Load suggestions as type-ahead autocomplete values
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSuggestions([]);
      return;
    }
    const delayDebounce = setTimeout(async () => {
      try {
        const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
        const res = await fetch(`/api/videos/suggestions?q=${encodeURIComponent(searchQuery)}`, {
          headers: token ? { "Authorization": `Bearer ${token}` } : {}
        });
        const data = await res.json();
        if (data && data.success) {
          setSuggestions(data.suggestions);
        }
      } catch (err) {
        console.warn("Suggestions error:", err);
      }
    }, 250); // debounce limit

    return () => clearTimeout(delayDebounce);
  }, [searchQuery]);

  // Execute actual videos search operation
  const triggerSearch = async (queryText: string, filterText: string, isTrending: boolean = false) => {
    setLoading(true);
    try {
      const finalQ = queryText === undefined ? searchQuery : queryText;
      const finalF = filterText === undefined ? selectedFilter : filterText;

      const token = auth?.currentUser ? await auth.currentUser.getIdToken() : null;
      const url = `/api/videos/search?q=${encodeURIComponent(finalQ)}&filter=${encodeURIComponent(finalF)}&trending=${isTrending}`;
      const res = await fetch(url, {
        headers: token ? { "Authorization": `Bearer ${token}` } : {}
      });

      if (res.ok) {
        const data = await res.json();
        if (data && data.success && Array.isArray(data.videos) && data.videos.length > 0) {
          setVideos(data.videos);
          // Save search history on successful query for logged in users
          if (finalQ.trim() && !isTrending && user) {
            saveSearchToFirebase(finalQ);
          }
          return;
        }
      }

      // Safe client-side fallback if server returns empty or non-200
      const fallback = getCuratedFallback(finalQ, finalF);
      setVideos(fallback);
    } catch (err) {
      console.warn("Video search network warning, using curated fallback:", err);
      const fallback = getCuratedFallback(queryText || searchQuery, filterText || selectedFilter);
      setVideos(fallback);
    } finally {
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    triggerSearch(searchQuery, selectedFilter);
  };

  const handleSuggestionClick = (phrase: string) => {
    setSearchQuery(phrase);
    setShowSuggestions(false);
    triggerSearch(phrase, selectedFilter);
  };

  const handleFilterToggle = (val: string) => {
    const newVal = selectedFilter === val ? "" : val;
    setSelectedFilter(newVal);
    triggerSearch(searchQuery, newVal);
  };

  const handleClearSearch = () => {
    setSearchQuery("");
    setSelectedFilter("");
    triggerSearch("", "", true);
  };

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-10 py-6 sm:py-8 min-h-screen w-full max-w-full overflow-x-hidden bg-transparent text-white">
      <GymPageBackdrop tone="obsidian" />
      
      {/* Visual Header Banner */}
      <PageHero
        tone="dark"
        title="Workout Videos Library"
        subtitle="VOD Studio"
        description="Search, discover, and play along with premium fitness videos from world-leading coaches directly inside our application. Filters and bookmark lists save instantly to your personal cloud profile."
        imageUrl="/images/hero-gym-facility.webp"
        category="VIDEO TUTORIALS"
      />

      {/* Tabs navigation */}
      <div className="flex border-b border-[var(--border)] dark:border-neutral-800 mb-8 overflow-x-auto custom-scrollbar">
        <button
          onClick={() => setActiveTab("search")}
          className={`flex items-center gap-2 px-6 py-4 min-h-[44px] font-bold text-sm uppercase tracking-wider relative transition-all cursor-pointer ${
            activeTab === "search"
              ? "text-[#E53935] font-extrabold"
              : "text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
          }`}
        >
          <Compass className="w-4 h-4" />
          Search Hub
          {activeTab === "search" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#E53935] rounded-full" />
          )}
        </button>
        <button
          onClick={() => {
            if (!user) {
              triggerToast("Connect your profile to access premium bookmarking!");
              return;
            }
            setActiveTab("favorites");
          }}
          className={`flex items-center gap-2 px-6 py-4 min-h-[44px] font-bold text-sm uppercase tracking-wider relative transition-all cursor-pointer ${
            activeTab === "favorites"
              ? "text-[#8A6508] dark:text-[#F4D06F] font-extrabold"
              : "text-[var(--text-muted)] dark:text-neutral-400 hover:text-white"
          }`}
        >
          <Star className="w-4 h-4 text-[#8A6508] dark:text-[#F4D06F] fill-[#F4D06F]" />
          My Saved Videos ({favoritesList.length})
          {activeTab === "favorites" && (
            <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#F4D06F] rounded-full" />
          )}
        </button>
      </div>

      {/* TAB 1: SEARCH & DISCOVERY MODULE */}
      {activeTab === "search" && (
        <div className="space-y-10">
          
          {/* Main Controls Section (Search + Suggestions Panel) */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
            <div className="lg:col-span-3 space-y-6">
              
              {/* Form Input Frame */}
              <form onSubmit={handleSearchSubmit} className="relative z-20">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[#777777] dark:text-neutral-500 pointer-events-none" />
                    <input
                      type="text"
                      className="w-full pl-12 pr-10 py-4 rounded-2xl bg-white dark:bg-[#18181D] border border-[#E5E5E5] dark:border-neutral-800 text-[#171717] dark:text-white placeholder-[#777777] dark:placeholder-neutral-500 hover:border-neutral-400 dark:hover:border-neutral-700 focus:border-[#E53935] focus:ring-2 focus:ring-[#E53935]/20 outline-none transition-all text-sm font-medium shadow-md"
                      placeholder="Search dumbbell biceps routine, full body hiit, chest builder..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setShowSuggestions(true);
                      }}
                      onFocus={() => setShowSuggestions(true)}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={handleClearSearch}
                        className="absolute right-4 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-neutral-200 dark:hover:bg-neutral-800 text-[#666666] dark:text-neutral-400 hover:text-[#171717] dark:hover:text-white cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="px-8 py-4 min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white font-bold rounded-2xl transition-all shadow-lg shadow-[#E53935]/20 active:scale-95 text-sm cursor-pointer"
                  >
                    Search Videos
                  </button>
                </div>

                {/* Live Suggestions Dropdown */}
                {showSuggestions && suggestions.length > 0 && (
                  <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl shadow-2xl overflow-hidden z-50">
                    {suggestions.map((item, id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleSuggestionClick(item.replace("...", ""))}
                        className="w-full text-left px-5 py-3 hover:bg-[#F7F7F7] dark:hover:bg-[#18181D] text-[#444444] dark:text-neutral-300 border-b border-[#E5E5E5] dark:border-neutral-800 last:border-none text-xs font-semibold flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <Search className="w-3.5 h-3.5 text-[#777777] dark:text-neutral-500" />
                        {item}
                      </button>
                    ))}
                  </div>
                )}
              </form>

              {/* Advanced Tags Ribbon */}
              <div className="space-y-3">
                <span className="text-xs font-bold uppercase tracking-wider text-[#666666] dark:text-neutral-400 block">
                  Quick Targeted Filter Tags
                </span>
                <div className="flex flex-wrap gap-2">
                  {filterCategories.map((f) => (
                    <button
                      key={f.value}
                      onClick={() => handleFilterToggle(f.value)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        selectedFilter === f.value
                          ? "bg-[#E53935] border-[#E53935] text-white shadow-md font-extrabold"
                          : "bg-white dark:bg-[#121216] border-[#E5E5E5] dark:border-neutral-800 text-[#444444] dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-700 hover:text-[#171717] dark:hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

            </div>

            {/* Sticky Search History panel (Right) */}
            <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-start">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#171717] dark:text-white mb-4 flex items-center gap-2 border-b border-[#E5E5E5] dark:border-neutral-800 pb-2">
                <RotateCcw className="w-4 h-4 text-[#9A7B1C] dark:text-[#F4D06F]" />
                Recent History
              </h3>
              {!user ? (
                <div className="text-center py-4">
                  <p className="text-xs text-[#666666] dark:text-neutral-400 font-semibold mb-2">
                    Want to save your search log?
                  </p>
                  <p className="text-[10px] text-[#777777] dark:text-neutral-500">
                    Sign in to track your exercises trail.
                  </p>
                </div>
              ) : historyList.length === 0 ? (
                <p className="text-xs text-[#777777] dark:text-neutral-500 py-4 font-medium text-center">
                  Your recent search list is empty.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2 max-h-[160px] overflow-y-auto">
                  {historyList.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        setSearchQuery(item.query);
                        triggerSearch(item.query, selectedFilter);
                      }}
                      className="group/history inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E53935]/15 border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935]/30 text-xs font-semibold text-[#444444] dark:text-neutral-300 hover:text-[#E53935] cursor-pointer select-none transition-all"
                    >
                      <span>{item.query}</span>
                      <button
                        onClick={(e) => deleteHistoryItem(e, item.id)}
                        className="p-0.5 rounded-md hover:bg-neutral-200 dark:hover:bg-neutral-800 hover:text-rose-500 cursor-pointer"
                        title="Delete query log"
                      >
                        <X className="w-3 h-3 text-[#666666] dark:text-neutral-400" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Popular Categories Dashboard Grid */}
          {!searchQuery && !selectedFilter && (
            <div className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-6 sm:p-8 space-y-6">
              <div className="flex justify-between items-center pb-4 border-b border-[#E5E5E5] dark:border-neutral-800">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-5 h-5 text-[#E53935]" />
                  <h2 className="text-lg font-bold tracking-tight text-[#171717] dark:text-white">
                    Popular Suggested Channels & Routines
                  </h2>
                </div>
                <span className="text-xs font-bold text-[#9A7B1C] dark:text-[#F4D06F] uppercase">
                  Discover Now
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {popularSearches.map((p, idx) => (
                  <button
                    key={idx}
                    onClick={() => {
                      setSearchQuery(p.term);
                      setSelectedFilter(p.filter);
                      triggerSearch(p.term, p.filter);
                    }}
                    className="flex flex-col text-left p-5 rounded-2xl bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-[#E53935] text-[#171717] dark:text-white hover:text-white border border-[#E5E5E5] dark:border-neutral-800 hover:border-[#E53935] transition-all group/pop relative overflow-hidden cursor-pointer shadow-sm"
                  >
                    <div className="absolute top-0 right-0 h-16 w-16 bg-[#E53935]/10 group-hover/pop:bg-white/10 blur-xl rounded-full translate-x-4 -translate-y-4" />
                    <span className="text-xs font-bold text-[#9A7B1C] dark:text-[#F4D06F] group-hover/pop:text-white/90 uppercase tracking-widest leading-none mb-1 block">
                      {p.filter}
                    </span>
                    <h4 className="text-sm font-extrabold tracking-tight text-[#171717] dark:text-white group-hover/pop:text-white line-clamp-1 mb-2">
                      {p.term}
                    </h4>
                    <span className="text-xs text-[#666666] dark:text-neutral-400 group-hover/pop:text-white/90 flex items-center gap-1.5 mt-auto">
                      {p.subtitle}
                      <ChevronRight className="w-3.5 h-3.5 opacity-0 group-hover/pop:opacity-100 translate-x-[-4px] group-hover/pop:translate-x-0 transition-all" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Videos Grid Listing Area */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold tracking-tight text-[#171717] dark:text-white flex items-center gap-2">
                {loading ? "Searching indices..." : searchQuery || selectedFilter ? "Search Matches" : "Trending Workout Videos"}
              </h2>
              {videos.length > 0 && (
                <span className="text-xs font-bold text-[#666666] dark:text-neutral-400">
                  {videos.length} videos found
                </span>
              )}
            </div>

            {loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {[...Array(6)].map((_, idx) => (
                  <div key={idx} className="bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-4 space-y-4 shadow-sm animate-pulse">
                    <div className="w-full h-48 rounded-2xl bg-[#F0F0F2] dark:bg-[#18181D]" />
                    <div className="h-4 w-3/4 rounded bg-[#F0F0F2] dark:bg-[#18181D]" />
                    <div className="h-3 w-1/2 rounded bg-[#F0F0F2] dark:bg-[#18181D]" />
                    <div className="flex justify-between items-center pt-2">
                      <div className="h-3 w-1/4 rounded bg-[#F0F0F2] dark:bg-[#18181D]" />
                      <div className="h-8 w-24 rounded-xl bg-[#F0F0F2] dark:bg-[#18181D]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : videos.length === 0 ? (
              <div className="text-center bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl py-16 px-4">
                <Search className="w-12 h-12 text-[#888888] dark:text-neutral-600 mx-auto mb-4 stroke-1" />
                <h3 className="text-lg font-bold text-[#171717] dark:text-white mb-1">
                  No matching videos located
                </h3>
                <p className="text-sm text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mb-6">
                  Verify your filter settings or spelling of items. Click clear to reload standard recommendations.
                </p>
                <button
                  onClick={handleClearSearch}
                  className="px-6 py-2.5 min-h-[44px] bg-[#F7F7F7] dark:bg-[#18181D] hover:bg-neutral-200 dark:hover:bg-neutral-800 border border-[#E5E5E5] dark:border-neutral-700 text-[#171717] dark:text-white rounded-xl font-bold text-xs cursor-pointer"
                >
                  Reset Recommendations
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {videos.map((video) => {
                  const isSaved = favoritesList.some(f => f.videoId === video.id);
                  return (
                    <div
                      key={video.id}
                      className="group bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-4 flex flex-col justify-between hover:border-[#E53935]/50 hover:bg-[#FAFAFA] dark:hover:bg-[#18181D] transition-all duration-300 relative"
                    >
                      {/* Image Box */}
                      <div className="relative overflow-hidden rounded-2xl bg-[#111] aspect-video mb-4 shadow border border-[var(--border)] dark:border-neutral-800">
                        {video.thumbnail && video.thumbnail.trim() !== "" ? (
                          <img
                            src={video.thumbnail}
                            alt={video.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-all duration-500"
                          />
                        ) : null}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all duration-300">
                          <button
                            onClick={() => setCurrentVideo(video)}
                            className="h-12 w-12 rounded-full bg-[#E53935] hover:bg-[#C62828] flex items-center justify-center text-white shadow-lg shadow-[#E53935]/40 transform scale-90 group-hover:scale-100 transition-all duration-300 cursor-pointer"
                          >
                            <Play className="w-5 h-5 ml-1 fill-white" />
                          </button>
                        </div>
                        
                        {/* Duration badge */}
                        <div className="absolute bottom-2.5 right-2.5 bg-black/80 px-2 py-1 rounded-md text-[10px] font-bold text-white tracking-wider flex items-center gap-1 border border-[var(--border)] dark:border-white/10">
                          <Clock className="w-3 h-3 text-[var(--text-muted)] dark:text-neutral-300" />
                          {video.duration}
                        </div>

                        {/* Favorite Star badge */}
                        <button
                          onClick={() => toggleFavoriteVideo(video)}
                          className={`absolute top-2.5 right-2.5 p-2 rounded-full border shadow-md transition-all active:scale-90 cursor-pointer ${
                            isSaved 
                              ? "bg-[#D4AF37] text-black border-[#F4D06F]" 
                              : "bg-black/60 hover:bg-black/80 text-white hover:text-[#F4D06F] border-[var(--border)] dark:border-white/15"
                          }`}
                          title="Favorite this workout"
                        >
                          <Star className={`w-4 h-4 ${isSaved ? "fill-black" : ""}`} />
                        </button>
                      </div>

                      {/* Info Area */}
                      <div className="flex-1 flex flex-col justify-start">
                        <h3
                          onClick={() => setCurrentVideo(video)}
                          className="text-sm font-extrabold tracking-tight text-[#171717] dark:text-white hover:text-[#E53935] line-clamp-2 mb-2 leading-snug cursor-pointer transition-colors"
                          title={video.title}
                        >
                          {video.title}
                        </h3>
                        <p className="text-xs text-[#666666] dark:text-neutral-400 font-bold flex items-center gap-1 mb-3">
                          {video.channelTitle}
                          {(video.channelTitle.includes("Athlean-X") || video.channelTitle.includes("Nippard") || video.channelTitle.includes("Reif")) && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#D4AF37] dark:text-[#F4D06F] inline" />
                          )}
                        </p>
                      </div>

                      {/* Statistics Footer */}
                      <div className="flex items-center justify-between border-t border-[#E5E5E5] dark:border-neutral-800 pt-3 mt-4 text-[10px] font-bold text-[#666666] dark:text-neutral-500">
                        <span className="flex items-center gap-1">
                          <Eye className="w-3.5 h-3.5" />
                          {video.viewCount}
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {video.publishedAt}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY FAVORITES BOOKMARKS PANEL */}
      {activeTab === "favorites" && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-bold tracking-tight text-[#171717] dark:text-white">
              My Saved Workout Videos
            </h2>
            <span className="text-xs font-bold text-[#666666] dark:text-neutral-400">
              {favoritesList.length} total saved
            </span>
          </div>

          {favoritesList.length === 0 ? (
            <div className="text-center bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl py-16 px-4">
              <Star className="w-12 h-12 text-[#D4AF37] dark:text-[#F4D06F] fill-[#D4AF37]/15 mx-auto mb-4 stroke-1" />
              <h3 className="text-lg font-bold text-[#171717] dark:text-white mb-1">
                Pinboard is clear
              </h3>
              <p className="text-sm text-[#666666] dark:text-neutral-400 max-w-sm mx-auto mb-6">
                Save time by saving workout logs or guides that match your requirements. Simply tap the star icon on any video to bookmark it here.
              </p>
              <button
                onClick={() => setActiveTab("search")}
                className="px-6 py-2.5 min-h-[44px] bg-[#E53935] hover:bg-[#C62828] text-white rounded-xl font-bold text-xs shadow cursor-pointer"
              >
                Go to Search Hub
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {favoritesList.map((video) => (
                <div
                  key={video.id}
                  className="group bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl p-4 flex flex-col justify-between hover:border-[#E53935]/50 hover:bg-[#FAFAFA] dark:hover:bg-[#18181D] transition-all duration-300 relative"
                >
                  {/* Image Box */}
                  <div className="relative overflow-hidden rounded-2xl bg-[#111] aspect-video mb-4 shadow border border-[#E5E5E5] dark:border-neutral-800">
                    {video.thumbnail && video.thumbnail.trim() !== "" ? (
                      <img
                        src={video.thumbnail}
                        alt={video.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover group-hover:scale-105 transition-all duration-500"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all duration-300">
                      <button
                        onClick={() => setCurrentVideo(video as any)}
                        className="h-12 w-12 rounded-full bg-[#E53935] hover:bg-[#C62828] flex items-center justify-center text-white font-bold cursor-pointer transition-all scale-95 hover:scale-100"
                      >
                        <Play className="w-5 h-5 ml-1 fill-white" />
                      </button>
                    </div>

                    {/* Bookmarked label / delete overlay */}
                    <button
                      onClick={() => toggleFavoriteVideo(video as any)}
                      className="absolute top-2.5 right-2.5 p-2 rounded-full bg-[#D4AF37] text-black border border-[#F4D06F] shadow-md active:scale-90 select-none cursor-pointer hover:bg-[#E53935] hover:border-[#E53935] hover:text-white"
                      title="Remove from favorites"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    {/* Duration */}
                    <div className="absolute bottom-2.5 right-2.5 bg-black/80 px-2 py-1 rounded-md text-[10px] font-bold text-white border border-[var(--border)] dark:border-white/10">
                      {video.duration}
                    </div>
                  </div>

                  {/* Text area */}
                  <div className="flex-1 flex flex-col justify-start">
                    <h3
                      onClick={() => setCurrentVideo(video as any)}
                      className="text-sm font-extrabold tracking-tight text-[#171717] dark:text-white hover:text-[#E53935] line-clamp-2 mb-2 cursor-pointer transition-colors"
                    >
                      {video.title}
                    </h3>
                    <p className="text-xs text-[#666666] dark:text-neutral-400 font-bold mb-3">
                      {video.channelTitle}
                    </p>
                  </div>

                  {/* Statistics */}
                  <div className="flex items-center justify-between border-t border-[#E5E5E5] dark:border-neutral-800 pt-3 mt-4 text-[10px] font-bold text-[#666666] dark:text-neutral-500">
                    <span className="flex items-center gap-1">
                      <Eye className="w-3.5 h-3.5" />
                      {video.viewCount}
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {video.publishedAt}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* EMBEDDED POPUP MODAL YOUTUBE OVERLAY */}
      {currentVideo && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 md:p-10">
          
          {/* Backdrop screen filter lock */}
          <div 
            className="absolute inset-0 bg-black/85 backdrop-blur-md transition-opacity"
            onClick={() => setCurrentVideo(null)}
          />

          {/* Player Modal Shell */}
          <div className="relative bg-white dark:bg-[#121216] border border-[#E5E5E5] dark:border-neutral-800 rounded-3xl overflow-hidden max-w-4xl w-full mx-auto aspect-video sm:aspect-auto sm:h-auto z-10 flex flex-col shadow-2xl animate-scale-up">
            
            {/* Top Close bar */}
            <div className="absolute top-4 right-4 z-20">
              <button
                onClick={() => setCurrentVideo(null)}
                className="p-2 sm:p-2.5 rounded-full bg-black/70 hover:bg-[#E53935] text-white cursor-pointer transition-colors border border-[var(--border)] dark:border-white/15 shadow"
                title="Exit video player"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Embedded Iframe Player */}
            <div className="relative w-full aspect-video bg-black flex items-center justify-center min-h-[220px] sm:min-h-[440px]">
              <YouTubePlayer
                videoId={currentVideo.id}
                title={currentVideo.title}
              />
            </div>

            {/* Bottom Title bar details */}
            <div className="p-6 bg-[#F7F7F7] dark:bg-[#18181D] border-t border-[#E5E5E5] dark:border-neutral-800 flex flex-col sm:flex-row justify-between gap-4">
              <div className="flex-1">
                <h2 className="text-base sm:text-lg font-extrabold text-[#171717] dark:text-white mb-1.5 leading-snug line-clamp-1">
                  {currentVideo.title}
                </h2>
                <span className="text-xs font-bold text-[#9A7B1C] dark:text-[#F4D06F]">
                  {currentVideo.channelTitle}
                </span>
              </div>
              
              <div className="flex flex-wrap items-center gap-2 sm:self-center">
                <a
                  href={`https://www.youtube.com/watch?v=${currentVideo.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 min-h-[40px] text-xs font-bold rounded-xl border border-[#E5E5E5] dark:border-neutral-700 bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 flex items-center gap-1.5 transition-all shadow-sm"
                  title="Open in YouTube tab"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#E53935]" />
                  YouTube
                </a>
                <button
                  onClick={() => toggleFavoriteVideo(currentVideo)}
                  className={`px-4 py-2 min-h-[40px] text-xs font-bold rounded-xl border flex items-center gap-2 transition-all active:scale-95 cursor-pointer ${
                    favoritesList.some(f => f.videoId === currentVideo.id)
                      ? "bg-[#D4AF37] text-black border-[#F4D06F]"
                      : "bg-white dark:bg-[#121216] text-[#171717] dark:text-neutral-200 border-[#E5E5E5] dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  }`}
                >
                  <Star className={`w-4 h-4 ${favoritesList.some(f => f.videoId === currentVideo.id) ? "fill-black" : ""}`} />
                  {favoritesList.some(f => f.videoId === currentVideo.id) ? "Favorited" : "Save Favorite"}
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Floating Snappy Notification Toast */}
      {toastMessage && (
        <div className="fixed bottom-24 sm:bottom-6 right-6 z-50 bg-white dark:bg-[#121216] text-[#171717] dark:text-white px-5 py-3 rounded-2xl border border-[#D4AF37]/40 shadow-xl flex items-center gap-2 text-xs font-bold animate-slide-in">
          <Sparkles className="w-4 h-4 text-[#9A7B1C] dark:text-[#F4D06F]" />
          {toastMessage}
        </div>
      )}

    </div>
  );
}

import React from "react";
import Premium90DayChallenge from "./Premium90DayChallenge";
import { GymPageBackdrop } from "./GymBackgroundStage";

export default function FitnessChallenges({ initialChallengeId }: { initialChallengeId?: string } = {}) {
  return (
    <div id="fitness_challenges_root" className="min-h-screen bg-black text-white font-sans relative overflow-x-hidden">
      <GymPageBackdrop alt="ALEXFITNESSHUB Challenges Background" />
      <div className="relative z-10">
        <Premium90DayChallenge initialChallengeId={initialChallengeId} />
      </div>
    </div>
  );
}


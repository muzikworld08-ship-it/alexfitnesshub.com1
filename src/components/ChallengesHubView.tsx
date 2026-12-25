import React from "react";
import TrainingHubView, { type TrainingHubViewProps } from "./TrainingHubView";

export type ChallengesHubViewProps = TrainingHubViewProps;

export default function ChallengesHubView(props: ChallengesHubViewProps) {
  return <TrainingHubView {...props} />;
}

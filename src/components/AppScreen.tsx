import React from "react";
import { motion } from "motion/react";
import { getViewMeta } from "../constants/viewMeta";

export interface AppScreenProps {
  view: string;
  direction: number;
  reducedMotion?: boolean;
  slideTabs?: boolean;
  children: React.ReactNode;
}

export const AppScreen: React.FC<AppScreenProps> = ({
  view,
  direction,
  reducedMotion = false,
  slideTabs = false,
  children
}) => {
  const meta = getViewMeta(view);
  const kind = meta.kind;

  const variants =
    reducedMotion
      ? {
          enter: { opacity: 0 },
          center: { opacity: 1 },
          exit: { opacity: 0 }
        }
      : kind === "tab"
        ? slideTabs
          ? {
              enter: (dir: number) => ({ x: dir >= 0 ? "18%" : "-18%", opacity: 0.35 }),
              center: { x: 0, opacity: 1 },
              exit: (dir: number) => ({ x: dir >= 0 ? "-10%" : "10%", opacity: 0 })
            }
          : {
              enter: { opacity: 0 },
              center: { opacity: 1 },
              exit: { opacity: 0 }
            }
        : kind === "sheet"
          ? {
              enter: { y: "100%", opacity: 0.6 },
              center: { y: 0, opacity: 1 },
              exit: { y: "100%", opacity: 0 }
            }
          : {
              enter: (dir: number) => ({ x: dir >= 0 ? "100%" : "-32%", opacity: 0.45 }),
              center: { x: 0, opacity: 1 },
              exit: (dir: number) => ({ x: dir >= 0 ? "-32%" : "100%", opacity: 0 })
            };

  const duration = reducedMotion ? 0.01 : kind === "tab" ? (slideTabs ? 0.14 : 0.08) : 0.16;

  return (
    <motion.div
      key={view}
      custom={direction}
      variants={variants}
      initial="enter"
      animate="center"
      exit="exit"
      transition={{
        duration,
        ease: [0.22, 1, 0.36, 1]
      }}
      data-screen-view={view}
      data-screen-kind={kind}
      data-screen-title={meta.title}
      className="w-full max-w-full flex-grow flex flex-col min-w-0 overflow-x-clip"
    >
      {children}
    </motion.div>
  );
};

export default AppScreen;

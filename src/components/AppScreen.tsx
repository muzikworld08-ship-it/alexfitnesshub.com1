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

export const AppScreen = React.forwardRef<HTMLDivElement, AppScreenProps>(function AppScreen(
  {
    view,
    direction,
    reducedMotion = false,
    slideTabs = true,
    children
  },
  ref
) {
  const meta = getViewMeta(view);
  const kind = meta.kind;

  const variants =
    reducedMotion
      ? {
          enter: { opacity: 0 },
          center: { opacity: 1, transitionEnd: { transform: "none" } },
          exit: { opacity: 0 }
        }
      : kind === "tab"
        ? slideTabs
          ? {
              enter: (dir: number) => ({ x: dir >= 0 ? "18%" : "-18%", opacity: 0.72 }),
              center: { x: 0, opacity: 1, transitionEnd: { transform: "none" } },
              exit: (dir: number) => ({ x: dir >= 0 ? "-14%" : "14%", opacity: 0.08 })
            }
          : {
              enter: { opacity: 0 },
              center: { opacity: 1, transitionEnd: { transform: "none" } },
              exit: { opacity: 0 }
            }
        : kind === "sheet"
          ? {
              enter: { y: "100%", opacity: 0.85 },
              center: { y: 0, opacity: 1, transitionEnd: { transform: "none" } },
              exit: { y: "100%", opacity: 0 }
            }
          : {
              enter: (dir: number) => ({ x: dir >= 0 ? "100%" : "-22%", opacity: 0.85 }),
              center: { x: 0, opacity: 1, transitionEnd: { transform: "none" } },
              exit: (dir: number) => ({ x: dir >= 0 ? "-22%" : "100%", opacity: 0.08 })
            };

  const duration = reducedMotion ? 0.01 : kind === "tab" ? (slideTabs ? 0.18 : 0.08) : 0.21;

  return (
    <motion.div
      ref={ref}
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
});

export default AppScreen;


import { useEffect } from "react";
import type { User } from "firebase/auth";
import { signOut } from "firebase/auth";
import { auth } from "./firebase";

const INACTIVITY_LIMIT = 3 * 60 * 1000;

export function useInactivityLogout(user: User | null) {
  useEffect(() => {
    const currentPath = window.location.pathname.replace(/\/+$/, "");

    if (!user || currentPath === "/apply") {
      return;
    }

    let timeoutId: number;

    function resetTimer() {
      window.clearTimeout(timeoutId);

      timeoutId = window.setTimeout(() => {
        console.info("Signing out due to inactivity.");

        void signOut(auth);
      }, INACTIVITY_LIMIT);
    }

    const activityEvents = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "pointerdown",
      "wheel",
    ];

    activityEvents.forEach((eventName) => {
      window.addEventListener(eventName, resetTimer, {
        passive: true,
      });
    });

    resetTimer();

    return () => {
      window.clearTimeout(timeoutId);

      activityEvents.forEach((eventName) => {
        window.removeEventListener(eventName, resetTimer);
      });
    };
  }, [user]);
}

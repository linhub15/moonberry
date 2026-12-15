import { useEffect, useState } from "react";

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

type InstallNavigator = Navigator & {
  standalone?: boolean;
  getInstalledRelatedApps?: () => Promise<{ platform: string }[]>;
};

export function useInstall() {
  const [available, setAvailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  useEffect(() => {
    const device = navigator as InstallNavigator;
    const standalone = window.matchMedia(
      "(display-mode: standalone), (display-mode: window-controls-overlay)",
    );
    let revision = 0;
    let installedHere = false;
    function hide() {
      setAvailable(false);
      setOpen(false);
      setPrompt(null);
    }
    function installed() {
      installedHere = true;
      revision++;
      hide();
    }
    async function check() {
      const current = ++revision;
      if (standalone.matches || device.standalone || installedHere) {
        hide();
        return;
      }
      // The only related web apps declared in our manifests are Moonberry itself.
      try {
        const apps = await device.getInstalledRelatedApps?.();
        if (current !== revision) return;
        if (apps?.some((app) => app.platform === "webapp")) {
          hide();
          return;
        }
      } catch {
        // Keep manual install instructions available if the browser blocks detection.
      }
      if (current === revision) setAvailable(true);
    }
    function capture(event: Event) {
      event.preventDefault();
      installedHere = false;
      setPrompt(event as InstallPrompt);
      void check();
    }
    void check();
    standalone.addEventListener("change", check);
    window.addEventListener("focus", check);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("beforeinstallprompt", capture);
    return () => {
      revision++;
      standalone.removeEventListener("change", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("appinstalled", installed);
      window.removeEventListener("beforeinstallprompt", capture);
    };
  }, []);
  return { available, open, setOpen, prompt, setPrompt };
}

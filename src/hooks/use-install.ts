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
      revision += 1;
      hide();
    }
    async function check() {
      revision += 1;
      const current = revision;
      if (standalone.matches || device.standalone || installedHere) {
        hide();
        return;
      }
      try {
        const apps = await device.getInstalledRelatedApps?.();
        if (current !== revision) return;
        if (apps?.some((app) => app.platform === "webapp")) {
          hide();
          return;
        }
      } catch {}
      if (current === revision) setAvailable(true);
    }
    function capture(event: Event) {
      event.preventDefault();
      installedHere = false;
      setPrompt(event as InstallPrompt);
      void check();
    }
    const refresh = () => void check();
    refresh();
    standalone.addEventListener("change", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("appinstalled", installed);
    window.addEventListener("beforeinstallprompt", capture);
    return () => {
      revision += 1;
      standalone.removeEventListener("change", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("appinstalled", installed);
      window.removeEventListener("beforeinstallprompt", capture);
    };
  }, []);
  return { available, open, setOpen, prompt, setPrompt };
}

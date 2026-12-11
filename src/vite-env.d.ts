/// <reference types="svelte" />
/// <reference types="vite/client" />

interface Window {
  goatcounter?: {
    count?: (vars?: { path?: string; title?: string; referrer?: string; event?: boolean }) => void;
  };
}

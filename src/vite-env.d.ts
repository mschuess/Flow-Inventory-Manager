/// <reference types="vite/client" />
/// <reference types="@pptb/types" />

declare global {
  const __APP_VERSION__: string;

  interface Window {
    toolboxAPI: typeof import('@pptb/types').toolboxAPI;
    dataverseAPI: typeof import('@pptb/types').dataverseAPI;
  }
}

export {};

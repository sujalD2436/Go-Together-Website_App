interface Window {
  GOTOGETHER_API_BASE?: string;
  L?: any;
  google?: any;
  AppleID?: any;
  GOTOGETHER_ADSENSE?: { client: string; slot: string } | null;
  adsbygoogle?: any[];
}

interface Error {
  networkError?: boolean;
  status?: number;
}

declare module '*?v=20261215';

/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Where the API is, as the Connect page first shows it. Never a key: a key in a build is a key for everyone. */
  readonly VITE_LABTRACK_API_BASE?: string;
}

/// <reference types="vite/client" />

declare module 'three/examples/jsm/libs/meshopt_decoder.module.js' {
  export const MeshoptDecoder: {
    ready: Promise<void>;
    supported?: boolean;
    decodeGltfBuffer: (...args: unknown[]) => void;
    decodeGltfBufferAsync: (...args: unknown[]) => Promise<Uint8Array>;
  };
}

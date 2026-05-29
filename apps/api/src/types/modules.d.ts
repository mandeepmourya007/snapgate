// Type declarations for packages without @types definitions

declare module 'heic-convert' {
  interface ConvertOptions {
    buffer: Uint8Array
    format: 'JPEG' | 'PNG'
    quality?: number
  }
  function heicConvert(options: ConvertOptions): Promise<ArrayBuffer>
  export = heicConvert
}

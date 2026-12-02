declare module 'wa-sqlite/src/examples/AccessHandlePoolVFS.js' {
  export const AccessHandlePoolVFS: {
    new (directoryPath: string): SQLiteVFS & { isReady: Promise<void> }
  }
}

declare module 'wa-sqlite/dist/wa-sqlite.wasm?url' {
  const url: string
  export default url
}

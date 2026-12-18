declare module 'archiver' {
  import type { Writable } from 'node:stream';

  export class ZipArchive {
    constructor(options?: { zlib?: { level?: number } });
    on(event: 'error', listener: (err: Error) => void): this;
    pipe(dest: Writable): Writable;
    directory(dirpath: string, destpath: string | false): this;
    file(filepath: string, data: { name: string }): this;
    append(source: string | Buffer, data: { name: string }): this;
    finalize(): Promise<void>;
  }
}

import { type FileReader, normalizePath } from './reader';

/**
 * A repository held in a plain object.
 *
 * This backs both the unit tests and the web UI — pasted config becomes a
 * virtual repo, which is why the browser build needs no API route, no upload and
 * no server. It also means a test and a demo exercise exactly the same path.
 */
export class MemoryReader implements FileReader {
  private readonly files: Map<string, string>;

  constructor(files: Record<string, string>) {
    this.files = new Map(
      Object.entries(files).map(([path, contents]) => [normalizePath(path), contents]),
    );
  }

  async list(): Promise<string[]> {
    return [...this.files.keys()].sort();
  }

  async read(path: string): Promise<string | null> {
    return this.files.get(normalizePath(path)) ?? null;
  }

  async stat(path: string): Promise<{ bytes: number } | null> {
    const contents = this.files.get(normalizePath(path));
    if (contents === undefined) return null;
    return { bytes: new TextEncoder().encode(contents).length };
  }
}

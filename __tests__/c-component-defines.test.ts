import { describe, expect, it } from 'vitest';
import type { ResolutionContext } from '../src/resolution/types';
import { clearCFeatureVariantMemos, isOffByDefault } from '../src/resolution/c-feature-variants';

const lines = (...l: string[]): string => [...l, ''].join('\n');

describe('component macro lookups', () => {
  function fixture(count: number) {
    const files = new Map<string, string>([
      ['lib/Makefile', 'all:'],
      ['lib/nested/Makefile', 'all:'],
      ['lib/nested/options.HPP', '/* options */\r\n \t#\tdefine\tUSE_OPT(x) (x)\r\n#define USE_OTHER 1'],
      ['lib/options.h', '#define USE_PARENT 1\n#define USE_OTHER 2'],
      ['library/options.h', '#define USE_SIBLING 1'],
      ['lib/options.txt', '#define USE_TEXT 1'],
    ]);
    for (let i = 0; i < count; i++) files.set('lib/f' + i + '.c', '');
    const reads = new Map<string, number>();
    const context = {
      getAllFiles: () => [...files.keys()],
      readFile(path: string) {
        reads.set(path, (reads.get(path) ?? 0) + 1);
        return files.get(path) ?? null;
      },
      fileContains: (path: string, name: string) => files.get(path)?.includes(name) ?? false,
    } as unknown as ResolutionContext;
    const off = (dir: string, name: string) => {
      const path = dir + name + '.h';
      files.set(path, lines('#ifdef ' + name, 'void run();', '#endif'));
      return isOffByDefault(path, 2, context);
    };
    return { files, reads, context, off };
  }

  // Three existing headers and the first query file bring 28 and 29 to 32 and 33.
  it.each([0, 28, 29, 64])('keeps exact macro and directory boundaries with %i extra C files', (count) => {
    const { off, files, context } = fixture(count);
    expect(off('lib/nested/', 'USE_OPT')).toBe(false);
    expect(off('lib/', 'USE_OPT')).toBe(false);
    expect(off('lib/', 'USE_OP')).toBe(true);
    expect(off('lib/', 'USE_TEXT')).toBe(true);
    expect(off('lib/', 'USE_SIBLING')).toBe(true);
    expect(off('', 'USE_SIBLING')).toBe(false);
    expect(off('lib/nested/', 'USE_PARENT')).toBe(true);
    expect(off('lib/nested/', 'USE_OTHER')).toBe(false);
    files.set('lib/nested/options.HPP', '');
    clearCFeatureVariantMemos(context);
    expect(off('lib/nested/', 'USE_OPT')).toBe(true);
  });

  it('scans each requested subtree once across many missing flags and overlapping components', () => {
    const { reads, context, off } = fixture(64);
    context.fileContains = () => { throw new Error('per-file flag probe'); };
    expect(off('lib/nested/', 'CONFIG_NONE')).toBe(true);
    expect(reads.has('lib/f0.c')).toBe(false);
    for (let i = 0; i < 300; i++) expect(off('lib/', 'CONFIG_MISSING_' + i)).toBe(true);
    expect(reads.has('library/options.h')).toBe(false);
    expect(off('', 'USE_OPT')).toBe(false);
    expect(reads.get('lib/nested/options.HPP')).toBe(1);
    for (let i = 0; i < 64; i++) expect(reads.get('lib/f' + i + '.c')).toBe(1);
  });
});

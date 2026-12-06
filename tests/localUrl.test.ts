import { describe, expect, it } from 'vitest';

import { filePathToLocalUrl, localUrlToFilePath, normalizeLocalUrl } from '../src/shared/localUrl';

describe('local media URLs', () => {
  it('keeps the drive in the path of a valid URL and preserves reserved filename characters', () => {
    const path = 'C:/Music/测试 #1%.flac';
    const url = filePathToLocalUrl(path);
    expect(new URL(url).hostname).toBe('media');
    expect(localUrlToFilePath(url)).toBe(path);
  });

  it('migrates old queue links without changing the underlying path', () => {
    expect(normalizeLocalUrl('local:///C%3A/Music/Old%20song.wav')).toBe(
      filePathToLocalUrl('C:/Music/Old song.wav')
    );
    expect(localUrlToFilePath(filePathToLocalUrl('/Music/a.wav'))).toBe('/Music/a.wav');
    expect(localUrlToFilePath(filePathToLocalUrl('//private-share/Music/a.wav'))).toBe(
      '//private-share/Music/a.wav'
    );
    expect(localUrlToFilePath('local://other-host/Music/a.wav')).toBeUndefined();
  });
});

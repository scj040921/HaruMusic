import { type ILyricsTag, TimestampFormat } from 'music-metadata';
import { describe, expect, it } from 'vitest';

import { extractLyrics } from '../src/main/modules/embeddedLyrics';
import { parseLrcToILyric } from '../src/renderer/utils/localMusicUtils';

const tag: ILyricsTag = {
  timeStampFormat: TimestampFormat.milliseconds,
  contentType: 1,
  text: 'Start\nMarker',
  syncText: [
    { timestamp: 0, text: 'Start' },
    { timestamp: 62345, text: 'Marker' }
  ]
};

describe('embedded timing through local scan and playback', () => {
  it('round trips zero and subsecond timestamps as LRC', () => {
    const value = extractLyrics([tag]);
    expect(value).toBe('[00:00.000]Start\n[01:02.345]Marker');
    expect(parseLrcToILyric(value)?.lrcTimeArray).toEqual([0, 62.345]);
  });

  it('preserves plain text for incomplete timestamps and frame offsets', () => {
    expect(extractLyrics([{ ...tag, syncText: [{ text: 'Start' }] }])).toBe(tag.text);
    expect(extractLyrics([{ ...tag, timeStampFormat: TimestampFormat.mpegFrameNumber }])).toBe(
      tag.text
    );
    expect(extractLyrics([])).toBeNull();
  });
});

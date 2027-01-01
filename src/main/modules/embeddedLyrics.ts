import { type ILyricsTag, TimestampFormat } from 'music-metadata';

// music-metadata moves FLAC LRC times out of text and into syncText.
// Keep the existing cache format. MPEG frame numbers are not milliseconds.
export function extractLyrics(tags?: ILyricsTag[]): string | null {
  const tag = tags?.[0];
  if (!tag) return null;
  const lines = tag.syncText;
  if (
    tag.timeStampFormat !== TimestampFormat.milliseconds ||
    !lines?.length ||
    !lines.every(
      ({ timestamp }) =>
        typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp >= 0
    )
  ) {
    return tag.text ?? null;
  }

  return lines
    .map(({ timestamp, text }) => {
      const ms = Math.round(timestamp!);
      const minutes = String(Math.floor(ms / 60000)).padStart(2, '0');
      const seconds = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
      const fraction = String(ms % 1000).padStart(3, '0');
      return `[${minutes}:${seconds}.${fraction}]${text}`;
    })
    .join('\n');
}

import { describe, expect, it } from 'vitest';

import type { SongResult } from '@/types/music';
import { matchMusicFreeItem, musicCatalog } from '@/utils/musicFreeMatch';

describe('matching a foreign MusicFree catalog', () => {
  const song = {
    id: 2745026895,
    name: 'IRIS OUT',
    ar: [{ name: '米津玄師' }],
    dt: 179000
  } as SongResult;
  it('keeps the matched provider ID, hash and quality fields', () => {
    const candidate = {
      id: 'qq-mid',
      title: 'IRIS OUT',
      artist: '米津玄师',
      duration: 179,
      hash: 'native-hash',
      qualities: { super: { hash: 'lossless-hash' } }
    };
    expect(matchMusicFreeItem(song, [candidate])).toBe(candidate);
  });
  it('rejects a same-title cover by another artist', () => {
    expect(
      matchMusicFreeItem(song, [{ id: 'cover', title: 'IRIS OUT', artist: 'Kotoha' }])
    ).toBeNull();
  });
  it('rejects a different recording duration', () => {
    expect(
      matchMusicFreeItem(song, [{ title: 'IRIS OUT', artist: '米津玄師', duration: 60 }])
    ).toBeNull();
  });
  it.each([
    ['Sovereign（主宰）', 'Sovereign', '@LV'],
    ['王道赋（《三国志：王道天下》主题曲）', '王道赋', '真栗']
  ])('accepts the shortened %s only with matching artist and duration', (name, title, artist) => {
    const track = { ...song, name, ar: [{ name: artist }] } as SongResult;
    const item = { title, artist, duration: 180 };
    expect(matchMusicFreeItem(track, [item])).toBe(item);
    expect(matchMusicFreeItem(track, [{ ...item, artist: 'someone' }])).toBeNull();
    expect(matchMusicFreeItem(track, [{ ...item, duration: 0 }])).toBeNull();
    expect(matchMusicFreeItem(track, [{ ...item, title: title + '（伴奏）' }])).toBeNull();
    expect(matchMusicFreeItem(track, [{ ...item, title: title + '（Live）' }])).toBeNull();
  });
  it('recognizes source platform names', () => {
    expect(musicCatalog('网易云音乐')).toBe('netease');
    expect(musicCatalog('QQ音乐')).toBe('qq');
  });
});

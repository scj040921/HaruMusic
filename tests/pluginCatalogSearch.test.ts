import { describe, expect, it, vi } from 'vitest';

import { mapPluginSearchItems, searchPluginCatalogs } from '@/services/musicSource/search';
import type { MusicSourceProvider } from '@/services/musicSource/types';
import { minifySong } from '@/utils/persistedSong';

const mocks = vi.hoisted(() => ({
  providers: vi.fn(),
  runner: vi.fn()
}));
vi.mock('@/services/musicSource/registry', () => ({
  useMusicSourceRegistry: () => ({ orderedProviders: mocks.providers })
}));
vi.mock('@/services/musicSource/PluginSandboxRunner', () => ({
  getPluginSandboxRunner: mocks.runner
}));

const provider = (id: string) =>
  ({ key: `plugin:${id}`, plugin: { id, dialect: 'musicfree' } }) as MusicSourceProvider;
const item = {
  id: 'native-id',
  title: 'IRIS OUT',
  artist: '米津玄師',
  qualities: { super: { hash: 'flac-hash' } }
};

describe('progressive plugin catalog search', () => {
  it('keeps the native item after queue persistence and namespaces matching source IDs', () => {
    const [one] = mapPluginSearchItems(provider('one'), [null, {}, item, item]);
    const [two] = mapPluginSearchItems(provider('two'), [item]);
    expect(one.id).not.toBe(two.id);
    expect(JSON.parse(JSON.stringify(minifySong(one))).musicFreeItem).toEqual(item);
  });

  it('emits a fast source while a slow source is pending and ignores results after cancellation', async () => {
    mocks.providers.mockReturnValue([provider('slow'), provider('fast')]);
    let finishSlow!: (items: unknown[]) => void;
    mocks.runner.mockImplementation(async ({ id }: { id: string }) => ({
      searchMusic: () =>
        id === 'slow'
          ? new Promise((resolve) => {
              finishSlow = resolve;
            })
          : Promise.resolve([item])
    }));
    const changes = vi.fn();
    const controller = new AbortController();
    const searching = searchPluginCatalogs('IRIS OUT', controller.signal, changes);
    await vi.waitFor(() => expect(changes).toHaveBeenCalledTimes(1));
    expect(changes.mock.calls[0][0][0].source).toBe('plugin:fast');
    controller.abort();
    finishSlow([item]);
    await searching;
    expect(changes).toHaveBeenCalledTimes(1);
  });
});

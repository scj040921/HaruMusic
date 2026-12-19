// Keep large scripts out of Android's synchronous settings JSON. Old inline
// scripts remain readable. Only publish a reference after the transaction commits.
import { hashMusicSource } from '@/utils/musicSourcePlugin';

async function scriptTransaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('haru-plugin-scripts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('scripts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('scripts', mode);
      tx.onabort = () => reject(tx.error || new Error('无法保存音源脚本'));
      const request = action(tx.objectStore('scripts'));
      tx.oncomplete = () => resolve(request.result);
    });
  } finally {
    db.close();
  }
}

export const savePluginScript = (id: string, source: string) =>
  scriptTransaction('readwrite', (store) => store.put(source, id));
export const removePluginScript = (id: string) =>
  scriptTransaction('readwrite', (store) => store.delete(id));
export async function readPluginScript(id: string): Promise<string> {
  const source = await scriptTransaction('readonly', (store) => store.get(id));
  if (typeof source !== 'string' || hashMusicSource(source) !== id)
    throw new Error('找不到音源脚本，请重新导入');
  return source;
}

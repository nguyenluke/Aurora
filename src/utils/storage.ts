import type { Project } from '../types/project';

const STORAGE_KEY = 'aurora_studio_project_v1';

interface SaveFilePickerAcceptType {
  description: string;
  accept: Record<string, string[]>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: SaveFilePickerAcceptType[];
  excludeAcceptAllOption?: boolean;
}

interface WritableStreamLike {
  write: (data: Blob) => Promise<void>;
  close: () => Promise<void>;
  abort?: () => Promise<void>;
}

export interface SaveFileHandleLike {
  name: string;
  createWritable: () => Promise<WritableStreamLike>;
}

type WindowWithSavePicker = Window & {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<SaveFileHandleLike>;
};

export type PickSaveResult =
  | { status: 'picked'; handle: SaveFileHandleLike }
  | { status: 'cancelled' }
  | { status: 'unsupported' };

export function supportsSaveFilePicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as WindowWithSavePicker).showSaveFilePicker === 'function'
  );
}

/**
 * Opens the OS native "Save As" dialog so the user can pick any folder and filename.
 * Must be called directly inside a user gesture (click / keydown) before long async work.
 */
export async function pickSaveFileHandle(
  suggestedName: string,
  mimeType: string,
  description: string,
  extensions: string[]
): Promise<PickSaveResult> {
  const picker = (window as WindowWithSavePicker).showSaveFilePicker;
  if (typeof picker !== 'function') {
    return { status: 'unsupported' };
  }
  try {
    const handle = await picker({
      suggestedName,
      types: [{ description, accept: { [mimeType]: extensions } }],
    });
    return { status: 'picked', handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled' };
    }
    // Restricted context (e.g., cross-origin iframe / unsupported browser quirk): fall back to download
    return { status: 'unsupported' };
  }
}

export async function writeBlobToHandle(handle: SaveFileHandleLike, blob: Blob): Promise<void> {
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
    await writable.close();
  } catch (err) {
    await writable.abort?.().catch(() => {});
    throw err;
  }
}

export function saveProjectToStorage(project: Project): boolean {
  try {
    const serialized = JSON.stringify(project);
    if (serialized.length > 4_500_000) {
      // Avoid overflowing localStorage quota when users drop huge embedded images
      return false;
    }
    localStorage.setItem(STORAGE_KEY, serialized);
    return true;
  } catch {
    return false;
  }
}

export function loadProjectFromStorage(): Project | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Project;
    if (!parsed || !Array.isArray(parsed.layers) || typeof parsed.width !== 'number') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getProjectFilename(project: Project): string {
  const safeName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '') || 'aurora-project';
  return `${safeName}.aurora.json`;
}

export function downloadProjectJson(project: Project): string {
  const filename = getProjectFilename(project);
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  triggerBlobDownload(blob, filename);
  return filename;
}

export async function saveProjectJsonWithPicker(
  project: Project
): Promise<{ status: 'saved' | 'downloaded' | 'cancelled'; filename: string }> {
  const filename = getProjectFilename(project);
  const pick = await pickSaveFileHandle(filename, 'application/json', 'Aurora Project', [
    '.aurora.json',
    '.json',
  ]);
  if (pick.status === 'cancelled') {
    return { status: 'cancelled', filename };
  }
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  if (pick.status === 'picked') {
    await writeBlobToHandle(pick.handle, blob);
    return { status: 'saved', filename: pick.handle.name || filename };
  }
  triggerBlobDownload(blob, filename);
  return { status: 'downloaded', filename };
}

export function readProjectFile(file: File): Promise<Project> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Project;
        if (!parsed || !Array.isArray(parsed.layers) || typeof parsed.width !== 'number') {
          reject(new Error('Invalid .aurora.json project file'));
          return;
        }
        resolve(parsed);
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Could not parse project file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsText(file);
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

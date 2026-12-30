import type { Project } from '../types/project';

const STORAGE_KEY = 'aurora_studio_project_v1';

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

export function downloadProjectJson(project: Project): void {
  const safeName =
    project.name
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-|-$/g, '') || 'aurora-project';
  const blob = new Blob([JSON.stringify(project, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.aurora.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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

import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { Header } from './components/Header';
import { LeftSidebar, type LeftTab } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { ShortcutsModal } from './components/ShortcutsModal';
import { Stage } from './components/Stage';
import { Toast, type ToastMessage } from './components/Toast';
import { TransportBar } from './components/TransportBar';
import {
  buildProjectFromPreset,
  createCountdownLayer,
  createDefaultProject,
  createImageLayer,
  createKineticLayer,
  createLowerThirdLayer,
  createScriptureLayer,
  createShaderLayer,
  createShapeLayer,
  createTextLayer,
  resolveBackground,
} from './data/presets';
import { AuroraCompositor } from './engine/compositor';
import type {
  BackgroundConfig,
  GlobalFX,
  ImageLayer,
  KineticKind,
  Layer,
  LyricOverlayConfig,
  Project,
  ShaderKind,
  ShapeKind,
  ShapeLayer,
  TextLayer,
} from './types/project';
import { clamp, createId } from './utils/id';
import { isAnyModKey, isModKey } from './utils/platform';
import {
  loadProjectFromStorage,
  readProjectFile,
  saveProjectJsonWithPicker,
  saveProjectToStorage,
} from './utils/storage';

const MAX_HISTORY = 40;

function readImageAsLayerData(
  file: File
): Promise<{ src: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const img = new Image();
      img.onload = () =>
        resolve({ src, width: img.naturalWidth || 800, height: img.naturalHeight || 800 });
      img.onerror = () => reject(new Error('Could not decode image file'));
      img.src = src;
    };
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [project, setProject] = useState<Project>(() => {
    return loadProjectFromStorage() ?? createDefaultProject();
  });
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [leftTab, setLeftTab] = useState<LeftTab>('layers');
  const [isPlaying, setIsPlaying] = useState(true);
  const [t, setT] = useState(0.15);
  const [showExport, setShowExport] = useState(false);
  const [showLive, setShowLive] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [focusTextSeq, setFocusTextSeq] = useState(0);
  const [contrastRatio, setContrastRatio] = useState(12.5);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const historyRef = useRef<{ past: Project[]; future: Project[] }>({ past: [], future: [] });
  const [, bumpHistory] = useState(0);

  const projectRef = useRef<Project>(project);
  projectRef.current = project;

  const tRef = useRef(t);
  tRef.current = t;

  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compositorRef = useRef<AuroraCompositor | null>(null);
  const dragSnapshotRef = useRef<Project | null>(null);

  const notify = useCallback(
    (
      text: string,
      kind: ToastMessage['kind'] = 'success',
      action?: { label: string; onAction: () => void },
      durationMs = 3400
    ) => {
      const id = createId('toast');
      setToasts((prev) => [
        ...prev.slice(-2),
        {
          id,
          text,
          kind,
          actionLabel: action?.label,
          onAction: action
            ? () => {
                action.onAction();
                setToasts((cur) => cur.filter((item) => item.id !== id));
              }
            : undefined,
        },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
    },
    []
  );

  const commitProject = useCallback((updater: (prev: Project) => Project) => {
    const prev = projectRef.current;
    const next = updater(prev);
    if (next === prev) return;
    const stamped: Project = { ...next, updatedAt: Date.now() };
    historyRef.current.past.push(prev);
    if (historyRef.current.past.length > MAX_HISTORY) {
      historyRef.current.past.shift();
    }
    historyRef.current.future = [];
    projectRef.current = stamped;
    setProject(stamped);
    bumpHistory((n) => n + 1);
  }, []);

  const undo = useCallback(() => {
    dragSnapshotRef.current = null;
    const past = historyRef.current.past;
    if (past.length === 0) return;
    const prev = past.pop()!;
    historyRef.current.future.push(projectRef.current);
    projectRef.current = prev;
    setProject(prev);
    setSelectedLayerId((cur) => (cur && prev.layers.some((l) => l.id === cur) ? cur : null));
    bumpHistory((n) => n + 1);
  }, []);

  const redo = useCallback(() => {
    dragSnapshotRef.current = null;
    const future = historyRef.current.future;
    if (future.length === 0) return;
    const next = future.pop()!;
    historyRef.current.past.push(projectRef.current);
    projectRef.current = next;
    setProject(next);
    setSelectedLayerId((cur) => (cur && next.layers.some((l) => l.id === cur) ? cur : null));
    bumpHistory((n) => n + 1);
  }, []);

  // Auto-save debounced to localStorage
  useEffect(() => {
    const timer = setTimeout(() => {
      saveProjectToStorage(project);
    }, 650);
    return () => clearTimeout(timer);
  }, [project]);

  // Initialize shared GPU compositor + smooth RAF loop
  useEffect(() => {
    const compositor = new AuroraCompositor();
    compositorRef.current = compositor;

    let rafId = 0;
    let lastTime = performance.now();
    let lastContrastCheck = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      const curProj = projectRef.current;

      if (playingRef.current) {
        const dur = Math.max(1, curProj.duration);
        tRef.current = (tRef.current + dtSec / dur) % 1;
      }

      const preview = previewCanvasRef.current;
      if (preview) {
        compositor.renderFrame(preview, curProj, tRef.current, {
          includeLyricOverlay: false,
          shaderScale: 0.72,
        });

        if (now - lastContrastCheck > 380) {
          lastContrastCheck = now;
          const ratio = compositor.sampleCenterContrast(preview, curProj.lyricOverlay.color);
          setContrastRatio(ratio);
        }
      }

      const live = liveCanvasRef.current;
      if (live) {
        compositor.renderFrame(live, curProj, tRef.current, {
          includeLyricOverlay: curProj.lyricOverlay.enabled && curProj.lyricOverlay.includeInExport,
          shaderScale: 1,
        });
      }

      if (now - lastUiSync > 50) {
        lastUiSync = now;
        setT(tRef.current);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      compositor.dispose();
      compositorRef.current = null;
    };
  }, []);

  // Layer actions
  const updateLayer = useCallback(
    (id: string, patch: Partial<Layer>) => {
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
      }));
    },
    [commitProject]
  );

  // Fast live update during canvas drag (pushes single history entry on pointerup)
  const updateLayerLive = useCallback((id: string, patch: Partial<Layer>) => {
    if (!dragSnapshotRef.current) {
      dragSnapshotRef.current = projectRef.current;
    }
    setProject((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
    }));
  }, []);

  const commitDragHistory = useCallback(() => {
    if (dragSnapshotRef.current) {
      historyRef.current.past.push(dragSnapshotRef.current);
      if (historyRef.current.past.length > MAX_HISTORY) historyRef.current.past.shift();
      historyRef.current.future = [];
      dragSnapshotRef.current = null;
      bumpHistory((n) => n + 1);
    }
  }, []);

  const toggleVisible = useCallback(
    (id: string) => {
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
      }));
    },
    [commitProject]
  );

  const toggleLock = useCallback(
    (id: string) => {
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l)),
      }));
    },
    [commitProject]
  );

  const moveLayer = useCallback(
    (id: string, direction: 'up' | 'down') => {
      commitProject((prev) => {
        const idx = prev.layers.findIndex((l) => l.id === id);
        if (idx === -1) return prev;
        const nextIdx = direction === 'up' ? idx + 1 : idx - 1;
        if (nextIdx < 0 || nextIdx >= prev.layers.length) return prev;
        const copy = [...prev.layers];
        const [item] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, item);
        return { ...prev, layers: copy };
      });
    },
    [commitProject]
  );

  const reorderLayer = useCallback(
    (id: string, toIndex: number) => {
      commitProject((prev) => {
        const fromIdx = prev.layers.findIndex((l) => l.id === id);
        if (fromIdx === -1) return prev;
        const clamped = Math.max(0, Math.min(prev.layers.length - 1, toIndex));
        if (fromIdx === clamped) return prev;
        const copy = [...prev.layers];
        const [item] = copy.splice(fromIdx, 1);
        copy.splice(clamped, 0, item);
        return { ...prev, layers: copy };
      });
    },
    [commitProject]
  );

  const duplicateLayer = useCallback(
    (id: string) => {
      const target = projectRef.current.layers.find((l) => l.id === id);
      if (!target) return;
      const copy: Layer = {
        ...target,
        id: createId(target.type),
        name: `${target.name} Copy`,
      } as Layer;
      if (copy.type === 'shape' || copy.type === 'text' || copy.type === 'image' || copy.type === 'kinetic') {
        copy.x = clamp(copy.x + 0.02, 0.05, 0.95);
        copy.y = clamp(copy.y + 0.02, 0.05, 0.95);
      }
      commitProject((prev) => ({ ...prev, layers: [...prev.layers, copy] }));
      setSelectedLayerId(copy.id);
      notify('Layer duplicated', 'info');
    },
    [commitProject, notify]
  );

  const deleteLayer = useCallback(
    (id: string) => {
      const removed = projectRef.current.layers.find((l) => l.id === id);
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.filter((l) => l.id !== id),
      }));
      setSelectedLayerId((cur) => (cur === id ? null : cur));
      if (removed) {
        notify(`Deleted "${removed.name}"`, 'info', { label: 'Undo', onAction: undo }, 5500);
      }
    },
    [commitProject, notify, undo]
  );

  const clearLayers = useCallback(() => {
    if (projectRef.current.layers.length === 0) return;
    commitProject((prev) => ({ ...prev, layers: [] }));
    setSelectedLayerId(null);
    notify('Cleared all layers', 'info', { label: 'Undo', onAction: undo }, 5500);
  }, [commitProject, notify, undo]);

  const addShader = useCallback(
    (shader: ShaderKind) => {
      const layer = createShaderLayer(shader);
      commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
      setSelectedLayerId(layer.id);
      notify(`Added ${layer.name}`);
    },
    [commitProject, notify]
  );

  const addShape = useCallback(
    (shape: ShapeKind) => {
      const layer = createShapeLayer(shape);
      commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
      setSelectedLayerId(layer.id);
      notify(`Added ${layer.name}`);
    },
    [commitProject, notify]
  );

  const addKinetic = useCallback(
    (style: KineticKind) => {
      const layer = createKineticLayer(style);
      commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
      setSelectedLayerId(layer.id);
      setFocusTextSeq((n) => n + 1);
      notify(`Inserted ${layer.name}`);
    },
    [commitProject, notify]
  );

  const addText = useCallback(
    (variant: 'title' | 'scripture' | 'lower-third' | 'countdown' = 'title') => {
      const layer =
        variant === 'scripture'
          ? createScriptureLayer()
          : variant === 'lower-third'
          ? createLowerThirdLayer()
          : variant === 'countdown'
          ? createCountdownLayer()
          : createTextLayer();
      commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
      setSelectedLayerId(layer.id);
      setFocusTextSeq((n) => n + 1);
      notify(`Inserted ${layer.name}`);
    },
    [commitProject, notify]
  );

  const updateBackground = useCallback(
    (background: BackgroundConfig) => {
      commitProject((prev) => ({
        ...prev,
        background,
        backgroundColor: background.solidColor,
      }));
    },
    [commitProject]
  );

  const uploadImage = useCallback(
    async (file: File) => {
      try {
        const data = await readImageAsLayerData(file);
        const layer = createImageLayer(data.src, file.name, data.width, data.height);
        commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
        setSelectedLayerId(layer.id);
        notify(`Imported ${file.name}`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to import image', 'error');
      }
    },
    [commitProject, notify]
  );

  const replaceImage = useCallback(
    async (layerId: string, file: File) => {
      try {
        const data = await readImageAsLayerData(file);
        updateLayer(layerId, {
          src: data.src,
          fileName: file.name,
          naturalWidth: data.width,
          naturalHeight: data.height,
        } as Partial<ImageLayer>);
        notify(`Replaced image with ${file.name}`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Failed to replace image', 'error');
      }
    },
    [updateLayer, notify]
  );

  const applyPreset = useCallback(
    (presetId: string) => {
      const built = buildProjectFromPreset(presetId, projectRef.current);
      commitProject(() => built);
      // Auto-select & focus the editable text input only for blank Text-Only looks
      if (
        (presetId === 'clean-text-only' || presetId.startsWith('text-only-')) &&
        built.layers.length === 1 &&
        (built.layers[0].type === 'text' || built.layers[0].type === 'kinetic')
      ) {
        setSelectedLayerId(built.layers[0].id);
        setFocusTextSeq((n) => n + 1);
      } else {
        setSelectedLayerId(null);
      }
      notify('Look loaded');
    },
    [commitProject, notify]
  );

  const updateProjectPatch = useCallback(
    (patch: Partial<Project>) => {
      commitProject((prev) => ({ ...prev, ...patch }));
    },
    [commitProject]
  );

  const updateFX = useCallback(
    (patch: Partial<GlobalFX>) => {
      commitProject((prev) => ({ ...prev, fx: { ...prev.fx, ...patch } }));
    },
    [commitProject]
  );

  const updateLyric = useCallback(
    (patch: Partial<LyricOverlayConfig>) => {
      commitProject((prev) => ({
        ...prev,
        lyricOverlay: { ...prev.lyricOverlay, ...patch },
      }));
    },
    [commitProject]
  );

  const handleSaveJson = useCallback(async () => {
    try {
      const result = await saveProjectJsonWithPicker(projectRef.current);
      if (result.status === 'saved') {
        notify(`Saved ${result.filename}`);
      } else if (result.status === 'downloaded') {
        notify(`Downloaded ${result.filename}`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save project file', 'error');
    }
  }, [notify]);

  const handleLoadJson = useCallback(
    async (file: File) => {
      try {
        const loaded = await readProjectFile(file);
        commitProject(() => loaded);
        setSelectedLayerId(null);
        notify(`Opened ${loaded.name}`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'Could not open project file', 'error');
      }
    },
    [commitProject, notify]
  );

  // Fullscreen live output escape handling
  const openLive = useCallback(() => {
    setShowLive(true);
    document.documentElement.requestFullscreen?.().catch(() => {});
  }, []);

  const closeLive = useCallback(() => {
    setShowLive(false);
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && showLive) {
        setShowLive(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [showLive]);

  // Cross-platform Cmd (Mac) / Ctrl (Windows & Mac) keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const inputType = tag === 'INPUT' ? (target as HTMLInputElement).type.toLowerCase() : '';
      const isFreeTextInput =
        tag === 'TEXTAREA' ||
        target?.isContentEditable ||
        (tag === 'INPUT' &&
          !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(
            inputType
          ));
      const isEditingText = isFreeTextInput || tag === 'SELECT';
      const lower = e.key.toLowerCase();

      if (e.key === 'Escape') {
        if (showLive) closeLive();
        else if (showShortcuts) setShowShortcuts(false);
        else if (showExport) setShowExport(false);
        else setSelectedLayerId(null);
        return;
      }

      if (isAnyModKey(e) && lower === 's') {
        e.preventDefault();
        handleSaveJson();
        return;
      }

      if (isModKey(e) && e.key === '/') {
        e.preventDefault();
        setShowShortcuts((s) => !s);
        return;
      }

      // Allow Ctrl+Z / Cmd+Z undo & redo even after focusing sliders, dropdowns, checkboxes, or color pickers
      if (!e.isComposing && !isFreeTextInput && !showLive && !showExport && !showShortcuts) {
        if (isAnyModKey(e) && lower === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
          return;
        }

        if (isAnyModKey(e) && lower === 'y') {
          e.preventDefault();
          redo();
          return;
        }
      }

      if (isEditingText) return;

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShowShortcuts((s) => !s);
        return;
      }

      if (isModKey(e) && lower === 'd' && selectedLayerId) {
        e.preventDefault();
        duplicateLayer(selectedLayerId);
        return;
      }

      if (isModKey(e) && lower === 'l' && selectedLayerId) {
        e.preventDefault();
        toggleLock(selectedLayerId);
        return;
      }

      if (isModKey(e) && lower === 'e') {
        e.preventDefault();
        setShowExport(true);
        return;
      }

      // Layer z-order & selection cycling (Photoshop muscle memory)
      if ((e.key === '[' || e.key === ']') && projectRef.current.layers.length > 0) {
        e.preventDefault();
        if (isModKey(e) && selectedLayerId) {
          moveLayer(selectedLayerId, e.key === ']' ? 'up' : 'down');
        } else {
          const list = projectRef.current.layers;
          const idx = list.findIndex((l) => l.id === selectedLayerId);
          const nextIdx =
            idx === -1
              ? list.length - 1
              : e.key === ']'
              ? (idx + 1) % list.length
              : (idx - 1 + list.length) % list.length;
          setSelectedLayerId(list[nextIdx].id);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
        return;
      }

      // Frame step (, / . — Shift jumps 10 frames) & jump to start (0)
      if (e.key === ',' || e.key === '.') {
        e.preventDefault();
        setIsPlaying(false);
        const cur = projectRef.current;
        const totalFrames = Math.max(1, cur.duration * cur.fps);
        const stepFrames = e.shiftKey ? 10 : 1;
        const dir = e.key === '.' ? 1 : -1;
        const nextT = ((tRef.current + (dir * stepFrames) / totalFrames) % 1 + 1) % 1;
        tRef.current = nextT;
        setT(nextT);
        return;
      }

      if (e.key === '0' && !isModKey(e)) {
        e.preventDefault();
        tRef.current = 0;
        setT(0);
        return;
      }

      // Quick panel switchers
      if (!isModKey(e) && e.key === '1') {
        setLeftTab('layers');
        return;
      }
      if (!isModKey(e) && e.key === '2') {
        setLeftTab('looks');
        return;
      }
      if (!isModKey(e) && e.key === '3') {
        setLeftTab('insert');
        return;
      }

      // View & quick toggle hotkeys
      if (!isModKey(e) && lower === 'l') {
        updateLyric({ enabled: !projectRef.current.lyricOverlay.enabled });
        return;
      }
      if (!isModKey(e) && lower === 'g') {
        const ov = projectRef.current.lyricOverlay;
        if (!ov.enabled) {
          updateLyric({ enabled: true, showSafeZones: true });
        } else {
          updateLyric({ showSafeZones: !ov.showSafeZones });
        }
        return;
      }
      if (!isModKey(e) && lower === 'f') {
        if (showLive) closeLive();
        else openLive();
        return;
      }
      if (!isModKey(e) && lower === 'e') {
        setShowExport(true);
        return;
      }
      if (!isModKey(e) && lower === 'v' && selectedLayerId) {
        toggleVisible(selectedLayerId);
        return;
      }

      // Center & Reset Rotation
      if (!isModKey(e) && lower === 'c' && selectedLayerId) {
        const layer = projectRef.current.layers.find((l) => l.id === selectedLayerId);
        if (
          layer &&
          !layer.locked &&
          (layer.type === 'shape' ||
            layer.type === 'text' ||
            layer.type === 'image' ||
            layer.type === 'kinetic')
        ) {
          updateLayer(layer.id, { x: 0.5, y: 0.5 } as Partial<ShapeLayer | TextLayer | ImageLayer>);
          notify('Centered layer', 'info');
        }
        return;
      }
      if (!isModKey(e) && lower === 'r' && selectedLayerId) {
        const layer = projectRef.current.layers.find((l) => l.id === selectedLayerId);
        if (layer && !layer.locked) {
          if (layer.type === 'shader' || layer.type === 'kinetic') {
            updateLayer(layer.id, { angle: 0 });
          } else {
            updateLayer(layer.id, { rotation: 0 } as Partial<ShapeLayer | TextLayer | ImageLayer>);
          }
          notify('Reset rotation to 0°', 'info');
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedLayerId) {
        e.preventDefault();
        deleteLayer(selectedLayerId);
        return;
      }

      // Arrow key nudge for positioned layers
      if (
        selectedLayerId &&
        ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
      ) {
        const layer = projectRef.current.layers.find((l) => l.id === selectedLayerId);
        if (
          layer &&
          !layer.locked &&
          (layer.type === 'shape' ||
            layer.type === 'text' ||
            layer.type === 'image' ||
            layer.type === 'kinetic')
        ) {
          e.preventDefault();
          const step = e.shiftKey ? 0.02 : 0.004;
          const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
          const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
          updateLayer(layer.id, {
            x: clamp(layer.x + dx, -0.2, 1.2),
            y: clamp(layer.y + dy, -0.2, 1.2),
          } as Partial<ShapeLayer | TextLayer | ImageLayer>);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showLive,
    showExport,
    showShortcuts,
    selectedLayerId,
    closeLive,
    openLive,
    handleSaveJson,
    undo,
    redo,
    duplicateLayer,
    deleteLayer,
    moveLayer,
    toggleLock,
    toggleVisible,
    updateLyric,
    updateLayer,
    notify,
  ]);

  const selectedLayer = project.layers.find((l) => l.id === selectedLayerId) ?? null;

  return (
    <div className="studio-shell">
      <Header
        project={project}
        canUndo={historyRef.current.past.length > 0}
        canRedo={historyRef.current.future.length > 0}
        onRename={(name) => updateProjectPatch({ name })}
        onResize={(width, height) => {
          updateProjectPatch({ width, height });
          notify(`Canvas resized to ${width}×${height}`, 'info');
        }}
        onUndo={undo}
        onRedo={redo}
        onToggleLyricOverlay={() => updateLyric({ enabled: !project.lyricOverlay.enabled })}
        onOpenExport={() => setShowExport(true)}
        onOpenLive={openLive}
        onOpenShortcuts={() => setShowShortcuts(true)}
        onSaveJson={handleSaveJson}
        onLoadJson={handleLoadJson}
      />

      <main className="studio-workspace">
        <LeftSidebar
          activeTab={leftTab}
          onTabChange={setLeftTab}
          layers={project.layers}
          background={resolveBackground(project)}
          selectedLayerId={selectedLayerId}
          onSelectLayer={setSelectedLayerId}
          onToggleVisible={toggleVisible}
          onToggleLock={toggleLock}
          onMoveLayer={moveLayer}
          onReorderLayer={reorderLayer}
          onDuplicateLayer={duplicateLayer}
          onDeleteLayer={deleteLayer}
          onClearLayers={clearLayers}
          onApplyPreset={applyPreset}
          onAddShader={addShader}
          onAddShape={addShape}
          onAddKinetic={addKinetic}
          onAddText={addText}
          onUploadImage={uploadImage}
        />

        <div className="center-column">
          <Stage
            project={project}
            canvasRef={previewCanvasRef}
            selectedLayer={selectedLayer}
            contrastRatio={contrastRatio}
            onSelectLayer={setSelectedLayerId}
            onUpdateLayerLive={updateLayerLive}
            onCommitHistory={commitDragHistory}
          />
          <TransportBar
            isPlaying={isPlaying}
            t={t}
            duration={project.duration}
            fps={project.fps}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onRestart={() => {
              tRef.current = 0;
              setT(0);
            }}
            onSeek={(nextT) => {
              tRef.current = nextT;
              setT(nextT);
            }}
            onChangeDuration={(duration) => updateProjectPatch({ duration })}
            onChangeFps={(fps) => updateProjectPatch({ fps })}
          />
        </div>

        <RightInspector
          project={project}
          selectedLayer={selectedLayer}
          focusTextSeq={focusTextSeq}
          onUpdateLayer={updateLayer}
          onDeleteLayer={deleteLayer}
          onUpdateProject={updateProjectPatch}
          onUpdateBackground={updateBackground}
          onUpdateFX={updateFX}
          onUpdateLyric={updateLyric}
          onReplaceImage={replaceImage}
        />
      </main>

      {showExport && (
        <ExportModal
          project={project}
          currentT={tRef.current}
          onClose={() => setShowExport(false)}
          onNotify={notify}
        />
      )}

      {showLive && (
        <div className="live-output-screen">
          <canvas ref={liveCanvasRef} width={project.width} height={project.height} />
          <div className="live-exit-hint">
            <button className="btn" onClick={closeLive}>
              <X size={14} />
              Exit Live (Esc)
            </button>
          </div>
        </div>
      )}

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      <Toast toasts={toasts} />
    </div>
  );
}

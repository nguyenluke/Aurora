import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExportModal } from './components/ExportModal';
import { Header } from './components/Header';
import { LeftSidebar } from './components/LeftSidebar';
import { RightInspector } from './components/RightInspector';
import { Stage } from './components/Stage';
import { Toast, type ToastMessage } from './components/Toast';
import { TransportBar } from './components/TransportBar';
import {
  buildProjectFromPreset,
  createDefaultProject,
  createImageLayer,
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
  Layer,
  LyricOverlayConfig,
  Project,
  ShaderKind,
  ShapeKind,
  ShapeLayer,
  TextLayer,
} from './types/project';
import { clamp, createId } from './utils/id';
import { isModKey } from './utils/platform';
import {
  downloadProjectJson,
  loadProjectFromStorage,
  readProjectFile,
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
  const [isPlaying, setIsPlaying] = useState(true);
  const [t, setT] = useState(0.15);
  const [showExport, setShowExport] = useState(false);
  const [showLive, setShowLive] = useState(false);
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

  const notify = useCallback((text: string, kind: ToastMessage['kind'] = 'success') => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-2), { id, text, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const commitProject = useCallback((updater: (prev: Project) => Project) => {
    setProject((prev) => {
      const next = updater(prev);
      historyRef.current.past.push(prev);
      if (historyRef.current.past.length > MAX_HISTORY) {
        historyRef.current.past.shift();
      }
      historyRef.current.future = [];
      bumpHistory((n) => n + 1);
      return { ...next, updatedAt: Date.now() };
    });
  }, []);

  const undo = useCallback(() => {
    const past = historyRef.current.past;
    if (past.length === 0) return;
    const prev = past.pop()!;
    historyRef.current.future.push(projectRef.current);
    bumpHistory((n) => n + 1);
    setProject(prev);
  }, []);

  const redo = useCallback(() => {
    const future = historyRef.current.future;
    if (future.length === 0) return;
    const next = future.pop()!;
    historyRef.current.past.push(projectRef.current);
    bumpHistory((n) => n + 1);
    setProject(next);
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

  const duplicateLayer = useCallback(
    (id: string) => {
      const target = projectRef.current.layers.find((l) => l.id === id);
      if (!target) return;
      const copy: Layer = {
        ...target,
        id: createId(target.type),
        name: `${target.name} Copy`,
      } as Layer;
      if (copy.type === 'shape' || copy.type === 'text' || copy.type === 'image') {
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
      commitProject((prev) => ({
        ...prev,
        layers: prev.layers.filter((l) => l.id !== id),
      }));
      setSelectedLayerId((cur) => (cur === id ? null : cur));
    },
    [commitProject]
  );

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

  const addText = useCallback(
    (variant: 'title' | 'scripture' | 'lower-third' = 'title') => {
      const layer =
        variant === 'scripture'
          ? createScriptureLayer()
          : variant === 'lower-third'
          ? createLowerThirdLayer()
          : createTextLayer();
      commitProject((prev) => ({ ...prev, layers: [...prev.layers, layer] }));
      setSelectedLayerId(layer.id);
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
      commitProject((prev) => buildProjectFromPreset(presetId, prev));
      setSelectedLayerId(null);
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

  const handleSaveJson = useCallback(() => {
    downloadProjectJson(projectRef.current);
    notify('Saved .aurora.json project file');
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

  // Cross-platform Cmd (Mac) / Ctrl (Windows) keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditingText = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (showLive) closeLive();
        else if (showExport) setShowExport(false);
        else setSelectedLayerId(null);
        return;
      }

      if (isModKey(e) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveJson();
        return;
      }

      if (isEditingText) return;

      if (isModKey(e) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }

      if (isModKey(e) && e.key.toLowerCase() === 'd' && selectedLayerId) {
        e.preventDefault();
        duplicateLayer(selectedLayerId);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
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
        if (layer && !layer.locked && (layer.type === 'shape' || layer.type === 'text' || layer.type === 'image')) {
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
    selectedLayerId,
    closeLive,
    handleSaveJson,
    undo,
    redo,
    duplicateLayer,
    deleteLayer,
    updateLayer,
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
        onSaveJson={handleSaveJson}
        onLoadJson={handleLoadJson}
      />

      <main className="studio-workspace">
        <LeftSidebar
          layers={project.layers}
          background={resolveBackground(project)}
          selectedLayerId={selectedLayerId}
          onSelectLayer={setSelectedLayerId}
          onToggleVisible={toggleVisible}
          onToggleLock={toggleLock}
          onMoveLayer={moveLayer}
          onDuplicateLayer={duplicateLayer}
          onDeleteLayer={deleteLayer}
          onApplyPreset={applyPreset}
          onAddShader={addShader}
          onAddShape={addShape}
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

      <Toast toasts={toasts} />
    </div>
  );
}

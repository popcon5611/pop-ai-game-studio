import { useCallback, useState } from 'react';
import type { SceneDefinition } from '../../shared/schema/projectSchema.js';

const MAX_HISTORY = 50;

export function useSceneHistory() {
  const [past, setPast] = useState<SceneDefinition[]>([]);
  const [future, setFuture] = useState<SceneDefinition[]>([]);

  const recordSnapshot = useCallback((snapshot: SceneDefinition) => {
    setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), structuredClone(snapshot)]);
    setFuture([]);
  }, []);

  const undo = useCallback(
    (current: SceneDefinition): SceneDefinition | null => {
      if (past.length === 0) return null;
      const previous = past[past.length - 1];
      setPast((prev) => prev.slice(0, -1));
      setFuture((prev) => [structuredClone(current), ...prev.slice(0, MAX_HISTORY - 1)]);
      return structuredClone(previous);
    },
    [past]
  );

  const redo = useCallback(
    (current: SceneDefinition): SceneDefinition | null => {
      if (future.length === 0) return null;
      const next = future[0];
      setFuture((prev) => prev.slice(1));
      setPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), structuredClone(current)]);
      return structuredClone(next);
    },
    [future]
  );

  const clear = useCallback(() => {
    setPast([]);
    setFuture([]);
  }, []);

  return {
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undoCount: past.length,
    redoCount: future.length,
    recordSnapshot,
    undo,
    redo,
    clear,
  };
}

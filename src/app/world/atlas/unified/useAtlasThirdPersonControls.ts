/**
 * useAtlasThirdPersonControls — Manages Third-Person (`Spaziergang`) state, avatar selection,
 * `WASD`/Arrow/`Shift` key tracking, `V` toggle, and `Esc` exit inside AtlasThreeWorkstation.
 * Location: src/app/world/atlas/unified/useAtlasThirdPersonControls.ts
 */
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { AtlasThreeRuntime } from '../../../../infrastructure/world/atlas-three';
import type { ThirdPersonAvatarChoice } from './AtlasThirdPersonHud';

export function useAtlasThirdPersonControls(
  runtimeRef: MutableRefObject<AtlasThreeRuntime | null>,
) {
  const [thirdPersonActive, setThirdPersonActive] = useState(false);
  const [avatarId, setAvatarId] = useState<ThirdPersonAvatarChoice>('feminine');
  const keysRef = useRef<Set<string>>(new Set());

  const syncKeysToRuntime = useCallback(() => {
    const rt = runtimeRef.current;
    if (!rt || !rt.isThirdPersonActive()) return;
    const keys = keysRef.current;
    const forward =
      (keys.has('w') || keys.has('arrowup') ? 1 : 0) -
      (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    const right =
      (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
      (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const sprint = keys.has('shift');
    rt.setThirdPersonInput({ forward, right, sprint });
  }, [runtimeRef]);

  const enterThirdPerson = useCallback(() => {
    const rt = runtimeRef.current;
    if (!rt) return;
    keysRef.current.clear();
    rt.enterThirdPerson(avatarId);
    setThirdPersonActive(true);
  }, [avatarId, runtimeRef]);

  const exitThirdPerson = useCallback(() => {
    keysRef.current.clear();
    const rt = runtimeRef.current;
    if (rt) {
      rt.setThirdPersonInput({ forward: 0, right: 0, sprint: false });
      rt.exitThirdPerson();
    }
    setThirdPersonActive(false);
  }, [runtimeRef]);

  const toggleThirdPerson = useCallback(() => {
    if (runtimeRef.current?.isThirdPersonActive()) exitThirdPerson();
    else enterThirdPerson();
  }, [enterThirdPerson, exitThirdPerson, runtimeRef]);

  const selectAvatar = useCallback(
    (next: ThirdPersonAvatarChoice) => {
      setAvatarId(next);
      runtimeRef.current?.setThirdPersonAvatar(next);
    },
    [runtimeRef],
  );

  const codeToKey = (ev: KeyboardEvent): string => {
    switch (ev.code) {
      case 'KeyW': return 'w';
      case 'KeyA': return 'a';
      case 'KeyS': return 's';
      case 'KeyD': return 'd';
      case 'ArrowUp': return 'arrowup';
      case 'ArrowDown': return 'arrowdown';
      case 'ArrowLeft': return 'arrowleft';
      case 'ArrowRight': return 'arrowright';
      case 'ShiftLeft':
      case 'ShiftRight': return 'shift';
      case 'Escape': return 'escape';
      case 'KeyV': return 'v';
      default: return ev.key.toLowerCase();
    }
  };

  useEffect(() => {
    const isInputTarget = (ev: KeyboardEvent): boolean => {
      const el = ev.target as HTMLElement | null;
      const tag = el?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(el?.isContentEditable);
    };
    const isBlockedSurface = (ev: KeyboardEvent): boolean => {
      if (isInputTarget(ev)) return true;
      const el = ev.target as HTMLElement | null;
      if (el?.closest?.('[role="dialog"], [data-city-blueprint-canvas], [data-city-blueprint-panel]')) return true;
      if (typeof document !== 'undefined' && document.querySelector('[data-atlas-city-blueprint-mode="true"], [role="dialog"]')) {
        return true;
      }
      return false;
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (isBlockedSurface(ev)) return;
      const k = codeToKey(ev);
      if (k === 'v' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
        ev.preventDefault();
        ev.stopPropagation();
        toggleThirdPerson();
        return;
      }
      if (!runtimeRef.current?.isThirdPersonActive()) return;
      if (k === 'escape') {
        ev.preventDefault();
        ev.stopPropagation();
        exitThirdPerson();
        return;
      }
      if (
        k === 'w' || k === 'a' || k === 's' || k === 'd' ||
        k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' ||
        k === 'shift'
      ) {
        ev.preventDefault();
        keysRef.current.add(k);
        syncKeysToRuntime();
      }
    };
    const onKeyUp = (ev: KeyboardEvent) => {
      const k = codeToKey(ev);
      if (keysRef.current.delete(k)) syncKeysToRuntime();
    };
    const onBlur = () => {
      keysRef.current.clear();
      syncKeysToRuntime();
    };
    const onVisChange = () => {
      if (document.hidden) onBlur();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('visibilitychange', onVisChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisChange);
    };
  }, [exitThirdPerson, runtimeRef, syncKeysToRuntime, toggleThirdPerson]);

  return {
    thirdPersonActive,
    avatarId,
    enterThirdPerson,
    exitThirdPerson,
    toggleThirdPerson,
    selectAvatar,
  };
}

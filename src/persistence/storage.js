/**
 * localStorage keys. They hold players' settings and progress, so they must never
 * change; data saved by the prototype (build 0.9) must keep loading. `families` is new
 * in 2.4 (the shape-family Collection).
 */
export const STORAGE_KEYS = {
    settings: 'boxedIn_settings',
    colors: 'boxedIn_colors',
    progress: 'boxedIn_goals',
    replay: 'boxedin-replay',
    families: 'boxedIn_families',
};

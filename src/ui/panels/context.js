/**
 * What the panels share. Built once in the game's wiring; each panel takes what it needs.
 *
 * @typedef {{ usingNumbers: boolean, swapMode: 'neumann'|'moore'|'free', minMatchSize: number,
 *             colorCount: number, activeColorKeys: string[] }} GameSettings
 *   The Settings panel's choices, read live by the board, the turn and the renderer.
 *
 * @typedef {{ spinningCubes: boolean, particleDensity: string, gameSpeed: string,
 *             textPopups: boolean, starfield: boolean, matchFlash: boolean, enabled: boolean }} Effects
 *   The Effects panel's choices (the original flairSettings), read live by render and UI.
 *
 * @typedef {{
 *   state: import('../../game/game-state.js').GameState,
 *   sound: import('../../audio/sound-manager.js').RetroSoundManager,
 *   settings: import('../../persistence/settings.js').SettingsManager,
 *   colors: import('../../persistence/colors.js').ColorManager,
 *   progress: import('../../persistence/progress.js').Progress,
 *   effects: Effects,
 *   gameSettings: GameSettings,
 *   allColorKeys: string[],
 *   cubeRenderer: import('../../render/cube-renderer.js').InstancedCubeRenderer,
 *   starfield: { visible: boolean },
 *   hud: import('../hud.js').Hud,
 *   resetBoard: () => void,
 *   enterReplayMode: () => void,
 *   canExportReplay: () => boolean,
 *   exportReplay: () => void,
 *   importReplay: () => void,
 * }} UiContext
 */
export {};

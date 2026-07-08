import { ghLoadConfig, ghSaveToken, ghTest, ghPush, ghPull, ghBackup, ghListarBackups } from '../../core/api-github.js';

let _app = null;
export function init(app) { _app = app; }
export function destroy() {}
export function render() { ghLoadConfig(); }

// Expose on window for onclick handlers in index.html
window.ghSaveToken     = ghSaveToken;
window.ghTest          = ghTest;
window.ghPush          = () => ghPush(true);
window.ghPull          = () => ghPull(true);
window.ghBackup        = ghBackup;
window.ghListarBackups = ghListarBackups;

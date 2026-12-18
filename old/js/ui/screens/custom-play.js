// Playing a level that isn't in the campaign, under the same rules, with a results card at the end:
//   #test/<id>         a play-test from the editor; back goes to the editor
//   #mine/<id>         a level from My Levels; keeps its best score there
//   #playlevel=<code>  a level from a share link; back goes to its card
import { loadCustomLevel } from '../../challenges/challenge.js';
import { LEVEL_FILES } from '../../challenges/levels.js';
import { levelProblems, sanitizeLevelDef } from '../../editor/level.js';
import { decodeLevel } from '../../editor/share.js';
import { getLevel, markTested, recordLevelBest } from '../../editor/store.js';
import { clearCanvas } from '../../scene/editing.js';
import { goTo } from '../screens.js';
import { showToast } from '../toast.js';
import { resultsCard, showResultsOnSolve } from './play.js';
import { BTN, BTN_PRIMARY, icon } from './kit.js';

// Opening one of these screens from inside the app: then going back is the browser's Back
let openedFrom = null;
export function openLevelPlay(route) {
    openedFrom = route;
    goTo(route);
}

// Where the pause menu's leave button goes while one of these screens is open: { label, icon, route }
export let leaveLevel = null;

// A My Levels id, or game:<id> for a campaign level open in the editor (as it is now, edits and all)
function storedLevel(id) {
    if (id.startsWith('game:')) {
        const file = LEVEL_FILES.find(def => def.level.id === id.slice(5));
        return file ? structuredClone(file) : null;
    }
    const entry = getLevel(id);
    return entry ? sanitizeLevelDef(entry.def) : null;
}

function customPlayScreen(kind) {
    return {
        mode: kind.mode,
        pausesWorld: true,
        mount(layer, arg) {
            const route = kind.route(arg);
            const fromApp = openedFrom === route;
            openedFrom = null;
            const back = kind.back(arg);
            const goBack = () => {
                if (fromApp) history.back(); // the page before this one
                else goTo(back.route, { replace: true });
            };
            let alive = true;
            let def = null;
            let saved = null; // { record, newBest } of the last solve
            const start = () => loadCustomLevel(def, kind.levelId(arg), kind.prefix);

            const stopResults = showResultsOnSolve(
                layer,
                detail => resultsCard({ ...detail, ...(saved || {}) }, {
                    kicker: kind.kicker,
                    title: def.level.title,
                    actions: `<button data-act="back" class="${BTN_PRIMARY}">${icon(back.icon, 'w-5 h-5')}${back.label}</button>
                        <div class="grid ${kind.edit ? 'grid-cols-2' : 'grid-cols-1'} gap-2.5">
                            <button data-act="again" class="${BTN}">${icon('rotate-ccw', 'w-4 h-4')}Play again</button>
                            ${kind.edit ? `<button data-act="edit" class="${BTN}">${icon('pencil-ruler', 'w-4 h-4')}Edit</button>` : ''}
                        </div>`
                }),
                act => {
                    if (act === 'back') goBack();
                    else if (act === 'edit') goTo(`editor/${arg}`, { replace: true });
                    else start();
                }
            );
            const onSolved = e => { saved = kind.solved ? kind.solved(arg, e.detail) : null; };
            window.addEventListener('gravity-sketch:level-solved', onSolved);
            window.addEventListener('gravity-sketch:leave-custom', goBack);
            leaveLevel = { label: back.label, icon: back.icon, route: back.route };

            Promise.resolve(kind.load(arg)).then(found => {
                if (!alive) return;
                const problems = found ? levelProblems(found) : [];
                if (!found || problems.length > 0) {
                    showToast(found ? `This level can't be played yet: ${problems.join(', ').toLowerCase()}` : kind.missing);
                    goTo(back.route, { replace: true });
                    return;
                }
                def = found;
                start();
            });

            return () => {
                alive = false;
                stopResults();
                window.removeEventListener('gravity-sketch:level-solved', onSolved);
                window.removeEventListener('gravity-sketch:leave-custom', goBack);
                leaveLevel = null;
                clearCanvas(true); // also leaves the challenge, which puts back the sandbox's gravity
            };
        }
    };
}

export const testScreen = customPlayScreen({
    mode: 'test',
    route: id => `test/${id}`,
    levelId: id => id,
    prefix: 'Play-test: ',
    kicker: 'Play-test solved',
    missing: "That level isn't in My Levels",
    load: storedLevel,
    back: id => ({ label: 'Back to editor', icon: 'pencil-ruler', route: `editor/${id}` }),
    solved: id => {
        markTested(id);
        return null;
    }
});

export const mineScreen = customPlayScreen({
    mode: 'custom',
    route: id => `mine/${id}`,
    levelId: id => id,
    prefix: '',
    kicker: 'Level solved',
    missing: "That level isn't in My Levels",
    edit: true,
    load: storedLevel,
    back: () => ({ label: 'My Levels', icon: 'folder-heart', route: 'mylevels' }),
    solved: (id, detail) => recordLevelBest(id, { stars: detail.score.stars, points: detail.score.points })
});

export const sharedPlayScreen = customPlayScreen({
    mode: 'custom',
    route: code => `playlevel=${code}`,
    levelId: () => null,
    prefix: 'Shared: ',
    kicker: 'Shared level solved',
    missing: "That share link couldn't be read",
    load: decodeLevel,
    back: code => ({ label: 'Back to the level', icon: 'arrow-left', route: `level=${code}` })
});

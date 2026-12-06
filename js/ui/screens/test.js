// Play-testing a level from the editor (#test/<id>): campaign rules and a results card, then back to the
// editor, which opens the saved level again exactly as it was.
import { loadCustomLevel } from '../../challenges/challenge.js';
import { levelProblems } from '../../editor/level.js';
import { getLevel, markTested } from '../../editor/store.js';
import { state } from '../../core/state.js';
import { clearCanvas } from '../../scene/editing.js';
import { applyGravityDirection } from '../../scene/simulation.js';
import { goTo } from '../screens.js';
import { showToast } from '../toast.js';
import { takeTestOpenedFromEditor } from './editor.js';
import { resultsCard, showResultsOnSolve } from './play.js';
import { BTN, BTN_PRIMARY, icon } from './kit.js';

export const testScreen = {
    mode: 'test',
    pausesWorld: true,
    mount(layer, id) {
        const entry = getLevel(id);
        if (!entry) {
            showToast("That level isn't in My Levels");
            goTo('editor', { replace: true });
            return null;
        }
        const problems = levelProblems(entry.def);
        if (problems.length > 0 || !loadCustomLevel(entry.def, id)) {
            showToast(`Not ready to test: ${problems.join(', ').toLowerCase() || "it couldn't be loaded"}`);
            goTo(`editor/${id}`, { replace: true });
            return null;
        }
        const fromEditor = takeTestOpenedFromEditor(id);
        const backToEditor = () => {
            if (fromEditor) history.back(); // the editor is the page before this one
            else goTo(`editor/${id}`, { replace: true });
        };
        const title = entry.def.level.title || 'Untitled level';
        const stopResults = showResultsOnSolve(
            layer,
            detail => resultsCard(detail, {
                kicker: 'Play-test solved',
                title,
                actions: `<button data-act="editor" class="${BTN_PRIMARY}">${icon('pencil-ruler', 'w-5 h-5')}Back to editor</button>
                    <button data-act="again" class="${BTN}">${icon('rotate-ccw', 'w-4 h-4')}Play again</button>`
            }),
            act => {
                if (act === 'editor') backToEditor();
                else loadCustomLevel(entry.def, id);
            }
        );
        const onSolved = () => markTested(id);
        window.addEventListener('gravity-sketch:level-solved', onSolved);
        window.addEventListener('gravity-sketch:leave-test', backToEditor);
        return () => {
            stopResults();
            window.removeEventListener('gravity-sketch:level-solved', onSolved);
            window.removeEventListener('gravity-sketch:leave-test', backToEditor);
            clearCanvas(true); // also leaves the challenge
            if (state.gravityDir !== 'down') applyGravityDirection('down', false); // the level's own setting
        };
    }
};

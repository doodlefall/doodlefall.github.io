"""Counts the places the game's code tests a kind of matter by its name (docs/material-framework.md, stage 1).

    python dev/namechecks.py          totals by file
    python dev/namechecks.py -v       and every line counted

What counts as a name check (js/, without js/dev/ and js/matter/):
  - a comparison with a kind's name: x === 'wood', 'lava' !== kind, case 'metal':
    (not a terrain prop's type, p.type === 'tnt', which names a prop, not a kind);
  - a hand-written list or set of kinds' names: new Set(['wood', 'coal']), ['sand', 'ash', 'powder'] (not in a
    scene's presets, js/scene/*-presets.js, where a list of kinds is what the scene is built of);
  - a kind's entry taken from a kind table by its name: MATERIALS.balloon, FUELS.tar, LOOKS.acid.
Naming a kind to make one (makeFluidDrop(x, y, 'ash'), emitGas('smoke'), applyMaterial(b, 'stone')) is not a check:
it is a product, which stage 4 moves.
"""
import os
import re
import sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'js')
KINDS = ('wood paper metal coal charcoal ice glass rubber stone tnt balloon plain '
         'water sand acid lava ash moltenGlass slag oil tar powder cinder '
         'steam smoke soot fumes hydrogen').split()
K = '|'.join(KINDS)
COMPARE = re.compile(r"(?<![\w.])(?:[!=]==?\s*'(?:%s)'|'(?:%s)'\s*[!=]==?|case\s+'(?:%s)'\s*:)" % (K, K, K))
PROP_TYPE = re.compile(r"\btype\s*[!=]==?\s*'")
LIST = re.compile(r"new Set\(\[\s*'(?:%s)'\s*(?:,\s*'(?:%s)'\s*)*\]|\[\s*'(?:%s)'\s*(?:,\s*'(?:%s)'\s*)+\]" % (K, K, K, K))
TABLES = 'MATERIALS|FLUID_TYPES|FLUID_HINTS|FUELS|COOLS|LOOKS|LOOK|KINDS|CELL_RULES|SMOKES|EATS|STOPS|HOLDS|BREAK_STYLES|DEBRIS|BREAK_NOTES|FLASH_COLORS|PAINTERS'
LOOKUP = re.compile(r"\b(?:%s)\.(?:%s)\b" % (TABLES, K))


def strip_comment(line):
    # (good enough here: no '//' inside the strings these files compare)
    i = line.find('//')
    return line if i < 0 else line[:i]


def count():
    by_file = {}
    for folder, dirs, files in os.walk(ROOT):
        rel = os.path.relpath(folder, ROOT).replace('\\', '/')
        if rel == 'dev' or rel.startswith('dev/') or rel == 'matter' or rel.startswith('matter/'):
            continue
        for name in files:
            if not name.endswith('.js'):
                continue
            path = os.path.join(folder, name)
            shown = 'js/' + (name if rel == '.' else rel + '/' + name)
            with open(path, encoding='utf-8') as f:
                for n, line in enumerate(f, 1):
                    code = strip_comment(line)
                    hits = []
                    for m in COMPARE.finditer(code):
                        before = code[max(0, m.start() - 12):m.end()]
                        if PROP_TYPE.search(before):
                            continue
                        hits.append(('compare', m.group(0)))
                    if not name.endswith('-presets.js'):  # (a scene's own choice of kinds is data, not a check)
                        hits += [('list', m.group(0)) for m in LIST.finditer(code)]
                    hits += [('lookup', m.group(0)) for m in LOOKUP.finditer(code)]
                    for kind, text in hits:
                        by_file.setdefault(shown, []).append((n, kind, text, line.strip()))
    return by_file


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    verbose = '-v' in sys.argv
    by_file = count()
    totals = {'compare': 0, 'list': 0, 'lookup': 0}
    rows = sorted(by_file.items(), key=lambda kv: (-len(kv[1]), kv[0]))
    for shown, hits in rows:
        kinds = {'compare': 0, 'list': 0, 'lookup': 0}
        for _, kind, _, _ in hits:
            kinds[kind] += 1
            totals[kind] += 1
        print('%4d  %-40s compare %d, list %d, lookup %d' % (len(hits), shown, kinds['compare'], kinds['list'], kinds['lookup']))
        if verbose:
            for n, kind, text, line in hits:
                print('        %5d %-7s %s' % (n, kind, line[:150]))
    print('%4d  in %d files: compare %d, list %d, lookup %d' % (sum(totals.values()), len(rows), totals['compare'], totals['list'], totals['lookup']))


if __name__ == '__main__':
    main()

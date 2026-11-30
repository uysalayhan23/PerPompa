#!/usr/bin/env python3
"""Test-only adapter for the pinned simavr v1.8+ EEPROM nominal overlay.

The existing v1.6 P004 overlay is deliberately signature-locked. Its sole
incompatibility with simavr commit 13d4ed3 is the callback declaration's
line wrapping. Normalize exactly that signature in a *disposable copy*, then
reuse the existing fail-closed 3400us deferred-commit patch unchanged.

This is neither firmware modification nor calibrated physical hardware.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import subprocess

from patch_simavr_eeprom import TAG, patch

PINNED_SIMAVR = '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0'
OLD_DECL = '''static avr_cycle_count_t
\t\tavr_eei_raise(struct avr_t * avr,
\t\tavr_cycle_count_t when,
\t\tvoid * param)'''
CANON_DECL = '''static avr_cycle_count_t avr_eei_raise(struct avr_t * avr, avr_cycle_count_t when, void * param)'''


def adapt(header: str, source: str) -> tuple[str, str]:
    if TAG in source or TAG in header:
        raise ValueError('EEPROM overlay already present: refusing a second patch')
    if source.count(OLD_DECL) != 1 or CANON_DECL in source:
        raise ValueError('pinned simavr callback declaration mismatch: fail closed')
    return patch(header, source.replace(OLD_DECL, CANON_DECL))


def main() -> None:
    cli = argparse.ArgumentParser()
    cli.add_argument('--upstream', type=Path, required=True)
    cli.add_argument('--dry-run', action='store_true')
    args = cli.parse_args()
    root = args.upstream.resolve()
    rev = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'],
                                  text=True).strip()
    if rev != PINNED_SIMAVR:
        raise ValueError('unpinned simavr upstream: fail closed')
    folder = root / 'simavr' / 'sim'
    h, c = folder / 'avr_eeprom.h', folder / 'avr_eeprom.c'
    for target in (h, c):
        if subprocess.check_output(['git', '-C', str(root), 'diff', '--',
                                    str(target)], text=True):
            raise ValueError(f'uncommitted upstream change: {target.name}')
    new_h, new_c = adapt(h.read_text(), c.read_text())
    if not args.dry_run:
        h.write_text(new_h)
        c.write_text(new_c)
    print('SOFT36_NOMINAL_EEPROM_OVERLAY=' + ('DRY_RUN_OK' if args.dry_run else 'APPLIED'))
    print('SIMAVR_PINNED=YES;EEPE_DEFERRED_COMMIT_US=3400;PHYSICAL_NOT_RUN;RELEASE_BLOCKED')


if __name__ == '__main__':
    main()

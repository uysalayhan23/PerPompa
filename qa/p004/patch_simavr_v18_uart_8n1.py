#!/usr/bin/env python3
"""Fail-closed, test-only 8N1 timing correction for pinned simavr v1.8.

Apply to a disposable copy of the SOFT-36 nominal-EEPROM simavr build.
Fixes its unconditionally counted parity bit, but does NOT make simavr's
64-slot UART input FIFO or RXC/DOR behavior hardware accurate. Do not use
this overlay as physical acceptance, and never modify the pinned upstream.
"""
from __future__ import annotations

import argparse
from hashlib import sha256
from pathlib import Path
import shutil
import subprocess


PINNED_SIMAVR = '13d4ed32433ad7a37bb757b7e0f7dbb5373396c0'
PINNED_UART_SHA256 = 'e4e51b9d6f77c1cffd9251fa6c2be548dea4494c372084c84044775b7e3a10f9'
OLD = 'int word_size = 1 /* start */ + db /* data bits */ + 1 /* parity */ + sb /* stops */;'
NEW = '''/* SOFT-39 TEST MODEL ONLY: AVR USART parity is absent when UPMn=0.
     * UPMn occupies bits 5:4 of UCSRnC for the pinned ATmega328P. */
    int parity_bits = ((avr->data[p->usbs.reg] >> 4) & 3) != 0;
    int word_size = 1 /* start */ + db /* data bits */ + parity_bits + sb /* stops */;'''


def adapt(source: str) -> str:
    if source.count(OLD) != 1 or 'SOFT-39 TEST MODEL ONLY' in source:
        raise ValueError('unpinned/already patched simavr UART source: fail closed')
    return source.replace(OLD, NEW)


def main() -> None:
    cli = argparse.ArgumentParser()
    cli.add_argument('--source', type=Path, required=True,
                     help='Read-only pinned nominal-EEPROM simavr source')
    cli.add_argument('--output', type=Path,
                     help='New, nonexistent disposable target directory')
    cli.add_argument('--dry-run', action='store_true')
    args = cli.parse_args()
    root = args.source.resolve()
    revision = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'],
                                       text=True).strip()
    if revision != PINNED_SIMAVR:
        raise ValueError('unpinned simavr revision: fail closed')
    source = root / 'simavr' / 'sim' / 'avr_uart.c'
    original = source.read_bytes()
    if sha256(original).hexdigest() != PINNED_UART_SHA256:
        raise ValueError('unpinned simavr UART source hash: fail closed')
    corrected = adapt(original.decode('utf8'))
    if not args.dry_run:
        if args.output is None:
            raise ValueError('output directory required; original is read-only')
        target = args.output.resolve()
        if target == root or root in target.parents or target in root.parents:
            raise ValueError('output must be a separate disposable directory')
        if target.exists():
            raise ValueError('output must not already exist')
        shutil.copytree(root, target, symlinks=True)
        (target / 'simavr' / 'sim' / 'avr_uart.c').write_text(corrected)
    print('SOFT39_UART_8N1_OVERLAY=' + ('DRY_RUN_OK' if args.dry_run else 'APPLIED'))
    print('SIMAVR_PINNED=YES FRAME_8N1_BITS=10 OLD_FRAME_BITS=11 '
          'FIFO64_AND_DOR_STILL_UNREALISTIC PHYSICAL_NOT_RUN RELEASE_BLOCKED')


if __name__ == '__main__':
    main()

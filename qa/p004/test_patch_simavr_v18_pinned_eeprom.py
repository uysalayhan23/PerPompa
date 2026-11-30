#!/usr/bin/env python3
"""SOFT-36 negative and positive source checks for test-only simavr overlay."""
from pathlib import Path
import os
import unittest

from patch_simavr_eeprom import TAG, patch
from patch_simavr_v18_pinned_eeprom import adapt, OLD_DECL, CANON_DECL

SIM = Path(os.environ['P004_UPSTREAM_DIR']) / 'simavr' / 'sim'


class PinnedNominalOverlay(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.header = (SIM / 'avr_eeprom.h').read_text()
        cls.source = (SIM / 'avr_eeprom.c').read_text()

    def test_01_pinned_head_has_new_callback_declaration(self):
        self.assertEqual(self.source.count(OLD_DECL), 1)
        self.assertNotIn(TAG, self.source)

    def test_02_legacy_patch_fail_closed_on_pinned_head(self):
        with self.assertRaisesRegex(ValueError, 'commit callback'):
            patch(self.header, self.source)

    def test_03_single_signature_adapter_keeps_3400us_busy(self):
        h, c = adapt(self.header, self.source)
        self.assertIn(TAG, h)
        self.assertEqual(c.count(CANON_DECL), 1)
        self.assertIn('p->eeprom[p->qa_pending_address] = p->qa_pending_value;', c)
        self.assertIn('avr_cycle_timer_register_usec(avr, 3400, avr_eei_raise, p)', c)
        self.assertIn('if (p->qa_pending_active) avr_regbit_set(avr, p->eepe);', c)
        self.assertIn('unsupported EEPM write mode', c)

    def test_04_double_patch_rejected(self):
        h, c = adapt(self.header, self.source)
        with self.assertRaisesRegex(ValueError, 'already present'):
            adapt(h, c)

    def test_05_wrong_declaration_rejected(self):
        c = self.source.replace(OLD_DECL, OLD_DECL.replace('when', 'bad'), 1)
        with self.assertRaisesRegex(ValueError, 'declaration mismatch'):
            adapt(self.header, c)

    def test_06_wrong_writer_rejected(self):
        c = self.source.replace('p->eeprom[ee_addr] = avr->data[p->r_eedr];',
                                '/* unexpected model */', 1)
        with self.assertRaisesRegex(ValueError, 'deferred write'):
            adapt(self.header, c)


if __name__ == '__main__':
    unittest.main(verbosity=2)

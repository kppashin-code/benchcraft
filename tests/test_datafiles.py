import tempfile
import unittest
from pathlib import Path

from benchcraft import datafiles


class KindTest(unittest.TestCase):
    def test_microscope_files_are_microscopy(self):
        for name in ("stack.nd2", "SCAN.CZI", "series.lif"):
            self.assertEqual(datafiles.check(name, 1024), "microscopy", name)

    def test_pictures_stay_images(self):
        for name in ("gel.png", "blot.jpg", "blot.jpeg", "cells.tif", "CELLS.TIFF"):
            self.assertEqual(datafiles.check(name, 1024), "image", name)

    def test_unknown_suffix_is_refused(self):
        with self.assertRaises(datafiles.DataError):
            datafiles.check("raw.oib", 10)

    def test_microscopy_has_no_profile_or_preview(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "stack.nd2"
            p.write_bytes(b"\x00\x01binary,not,a,table\n1,2,3\n")
            self.assertEqual(datafiles.profile(p), {"n_rows": None, "n_cols": None, "columns": []})
            self.assertEqual(datafiles.preview(p), {"header": [], "rows": []})

    def test_tables_still_profile(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "plate.csv"
            p.write_text("well,od\nA1,0.5\nA2,0.7\n")
            self.assertEqual(datafiles.check(p.name, 10), "table")
            self.assertEqual(datafiles.profile(p)["n_rows"], 2)


if __name__ == "__main__":
    unittest.main()

import unittest

from benchcraft import transcribe


class PromptTest(unittest.TestCase):
    def test_hint_is_one_short_line(self):
        self.assertEqual(transcribe.clean_prompt("  p53,\n anti-p53 "), "p53, anti-p53")
        self.assertEqual(transcribe.clean_prompt(None), "")
        long = transcribe.clean_prompt("word " * 500)
        self.assertLessEqual(len(long), transcribe.PROMPT_CHARS)
        self.assertFalse(long.endswith(" "))


if __name__ == "__main__":
    unittest.main()

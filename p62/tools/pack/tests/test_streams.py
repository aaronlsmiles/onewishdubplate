import unittest

from pack import streams


class StreamTest(unittest.TestCase):
    def test_block_is_a_fixed_sha256_counter(self):
        import hashlib
        self.assertEqual(streams.block(62, "glance", 3), hashlib.sha256(b"62:glance:3").digest())

    def test_shuffle_is_stable_and_a_permutation(self):
        a = streams.shuffled(range(20), 62, "glance")
        self.assertEqual(a, streams.shuffled(range(20), 62, "glance"))
        self.assertEqual(sorted(a), list(range(20)))

    def test_seed_and_label_change_the_order(self):
        base = streams.shuffled(range(20), 62, "glance")
        self.assertNotEqual(base, streams.shuffled(range(20), 63, "glance"))
        self.assertNotEqual(base, streams.shuffled(range(20), 62, "inspect"))

    def test_codes_use_the_alphabet_and_skip_used_suffixes(self):
        used = set()
        codes = [streams.draw_code(62, "g", k, used) for k in range(200)]
        self.assertEqual(len(set(codes)), 200)
        for c in codes:
            self.assertRegex(c, r"^g-[abcdefghjkmnpqrstuvwxyz23456789]{4}$")
        self.assertEqual(len(used), 200)


if __name__ == "__main__":
    unittest.main()

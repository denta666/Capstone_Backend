import unittest

from image_decision import classify_compost_score


class CompostDecisionTests(unittest.TestCase):
    def test_review_band_boundaries(self):
        self.assertEqual(classify_compost_score(0.45, 0.5, 0.05), "bukan_kompos")
        self.assertEqual(classify_compost_score(0.46, 0.5, 0.05), "review")
        self.assertEqual(classify_compost_score(0.54, 0.5, 0.05), "review")
        self.assertEqual(classify_compost_score(0.55, 0.5, 0.05), "kompos")

    def test_rejects_invalid_configuration_or_score(self):
        with self.assertRaises(ValueError):
            classify_compost_score(1.01, 0.5, 0.05)
        with self.assertRaises(ValueError):
            classify_compost_score(0.5, 0.5, 0.6)


if __name__ == "__main__":
    unittest.main()

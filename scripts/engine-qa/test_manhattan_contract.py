import copy
import math
import unittest
from manhattan_contract import expand_matrix, validate_comparison, sanitize_console


def capture():
    return {"viewport":{"width":720,"height":405},
            "city":{"weather":{"condition":"clear"},"quality":"Auto","backend":"webgl2"},
            "clockLimited":False,"graphicsTier":"high","mobile":False,
            "room":[18,1.6,35.7],"yaw":math.pi,"pitch":0,"fov":70,"errors":[]}


class CaptureContractTests(unittest.TestCase):
    def test_matrix_expands_exactly(self):
        self.assertEqual(expand_matrix(["all"],["all"],{"a":0,"b":1},{"clear":0,"night":1}),
                         [("a","clear"),("a","night"),("b","clear"),("b","night")])

    def test_invalid_or_duplicate_excluded(self):
        for keys in (["missing"],["a","a"],["all","a"]):
            with self.assertRaises(ValueError):
                expand_matrix(keys,["clear"],{"a":0},{"clear":0})

    def test_console_redacts_query_credentials(self):
        self.assertEqual(sanitize_console("Failed wss://host/?key=secret&id=test&token=abc"),
                         "Failed wss://host/?key=[redacted]&id=test&token=[redacted]")

    def test_equivalent_wrapped_angle(self):
        before,after=capture(),capture()
        after["yaw"]=-math.pi
        validate_comparison(before,after)

    def test_rejects_mismatched_camera_weather_backend_and_clock(self):
        for mutate in (
            lambda c:c["room"].__setitem__(0,19),
            lambda c:c.__setitem__("fov",71),
            lambda c:c["city"]["weather"].__setitem__("condition","rain"),
            lambda c:c["city"].__setitem__("backend","webgpu"),
            lambda c:c.__setitem__("clockLimited",True),
            lambda c:c["errors"].append("runtime crash"),
            lambda c:c.__setitem__("fov",float("nan")),
        ):
            before=capture();after=copy.deepcopy(before);mutate(after)
            with self.assertRaises(ValueError):
                validate_comparison(before,after)


if __name__ == "__main__":
    unittest.main()

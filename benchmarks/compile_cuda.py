from types import SimpleNamespace
from unittest.mock import patch

from numba import float64, int16, int64

from junction.parallel import _gpu, cuda

# Supply the target architecture to the nested function compiler on a driverless host.
target = (8, 0)
signature = (int16[:, :, ::1], float64[:, ::1], int64[:, ::1])
with patch(
    "numba.cuda.dispatcher.get_current_device",
    return_value=SimpleNamespace(compute_capability=target),
):
    ptx, _ = cuda.compile_ptx(_gpu.py_func, signature, cc=target)
print(ptx)

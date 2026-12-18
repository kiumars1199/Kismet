"""Volume-aware free-space check, shared by ops/scheduler.py and engine/shadow.py (neither imports the other).

The Railway volume (mounted at data/) is 5 GB, but statvfs there reports the host disk (3 TB), so the share free is worked
out from what data/ actually holds, and the smaller of that and the statvfs share is used. Change VOLUME_GB if the volume
is resized.
"""
import os
import shutil

LOW_DISK = 0.10   # below this share free the scheduler logs what uses the volume, and the shadow ledger stops logging
VOLUME_BYTES = float(os.environ.get("VOLUME_GB", "5")) * 1e9


def dir_bytes(path):
    total = 0
    for base, _, files in os.walk(path):
        for n in files:
            try:
                total += os.path.getsize(os.path.join(base, n))
            except OSError:
                pass
    return total


def free_share(data_dir, volume_bytes=None, used=None):
    """Share of the volume still free, in [.., 1]: min(1 - used/volume, statvfs free share). `used` skips the walk."""
    vb = VOLUME_BYTES if volume_bytes is None else volume_bytes
    used = dir_bytes(data_dir) if used is None else used
    du = shutil.disk_usage(data_dir if os.path.isdir(data_dir) else os.path.dirname(os.path.abspath(data_dir)))
    return min(1 - used / vb, du.free / du.total if du.total else 1.0)

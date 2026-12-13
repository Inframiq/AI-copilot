"""The throwaway process that opens untrusted files. Run only by app.services.sandbox.

    python -I sandbox_worker.py pdf    < upload.pdf   -> {"text": ...}
    python -I sandbox_worker.py layout < upload.pdf   -> the same, plus {"layout": ...}
    python -I sandbox_worker.py image  < photo        -> {"image": <base64>, "mime": ...}

It starts with an empty environment (no database URL, no keys), loads the
few modules it needs, then — before reading a single byte of the file —
locks itself down: memory, CPU time, no new files, no new processes, few
file handles. A file that exploits the parser takes over this process and
nothing else, and the API kills it on timeout. Answers are one JSON object
on stdout; a refusal the uploader should see is {"rejected": message}.
"""
import base64
import io
import json
import sys
import warnings
from pathlib import Path

MAX_INPUT_BYTES = 12 * 1024 * 1024
MEMORY_BYTES = 1024 * 1024 * 1024
CPU_SECONDS = 20
# A photo is printed a few centimetres wide; this is plenty for that.
MAX_IMAGE_SIDE = 1200
MAX_IMAGE_PIXELS = 40_000_000
IMAGE_FORMATS = ["JPEG", "PNG", "WEBP", "GIF"]


def _load(job: str):
    """Everything the job needs, imported while imports can still open files."""
    if job in ("pdf", "layout"):
        # -I leaves the app off sys.path; add only its root, for pdf_text.
        sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
        import pypdf  # noqa: F401
        import pypdf.filters  # noqa: F401
        # The word check in pdf_text (rejoin_split_words). Its CMaps load
        # lazily as plain reads, which the lock-down still allows.
        import pdfminer.high_level  # noqa: F401
        import pdfminer.layout  # noqa: F401
        from app.services import pdf_text
        return pdf_text
    from PIL import GifImagePlugin, Image, ImageOps, JpegImagePlugin, PngImagePlugin, WebPImagePlugin  # noqa: F401
    return Image, ImageOps


def _lock_down() -> None:
    try:
        import resource
    except ImportError:  # Windows: dev only; the timeout kill still applies
        return
    limits = [
        (resource.RLIMIT_AS, MEMORY_BYTES),
        (resource.RLIMIT_CPU, CPU_SECONDS),
        (resource.RLIMIT_FSIZE, 0),   # write no files (stdout is a pipe, unaffected)
        (resource.RLIMIT_NOFILE, 16),
        (resource.RLIMIT_CORE, 0),
        (resource.RLIMIT_NPROC, 0),   # start no processes or threads
    ]
    for which, value in limits:
        try:
            resource.setrlimit(which, (value, value))
        except (ValueError, OSError):
            pass


# ── No network ───────────────────────────────────────────────────────────────
#
# The limits above stop files and processes, not sockets: a file that took
# this process over could still reach the internet or the host's internal
# network. A seccomp filter makes the calls that open a connection fail
# (EPERM) for the rest of the process's life: socket and socketpair, and
# io_uring_setup, whose rings can open sockets without calling socket().
# Nothing here needs a socket — the answer goes out on the stdout pipe the
# API handed over. Installed with no_new_privs, which needs no privilege.

_SECCOMP_ARCH = {
    # machine: (AUDIT_ARCH_*, socket, socketpair, io_uring_setup)
    "x86_64": (0xC000003E, 41, 53, 425),
    "aarch64": (0xC00000B7, 198, 199, 425),
}
_PR_SET_NO_NEW_PRIVS = 38
_PR_SET_SECCOMP = 22
_SECCOMP_MODE_FILTER = 2
_BPF_LD_W_ABS, _BPF_JEQ, _BPF_JGE, _BPF_RET = 0x20, 0x15, 0x35, 0x06
_RET_ALLOW, _RET_KILL = 0x7FFF0000, 0x80000000
_RET_EPERM = 0x00050000 | 1


def _seccomp_program(machine: str) -> list[tuple[int, int, int, int]] | None:
    """The filter as (code, jt, jf, k) instructions, or None off x86_64 and
    aarch64. Another architecture's calls are killed outright (its numbers
    mean other things); on x86_64 the x32 numbers (bit 30) are refused."""
    arch = _SECCOMP_ARCH.get(machine)
    if arch is None:
        return None
    audit, *blocked = arch
    prog: list[list[int]] = [
        [_BPF_LD_W_ABS, 0, 0, 4],          # seccomp_data.arch
        [_BPF_JEQ, 1, 0, audit],
        [_BPF_RET, 0, 0, _RET_KILL],
        [_BPF_LD_W_ABS, 0, 0, 0],          # seccomp_data.nr
    ]
    jumps: list[list[int]] = []
    if machine == "x86_64":
        jumps.append([_BPF_JGE, 0, 0, 0x40000000])
    jumps += [[_BPF_JEQ, 0, 0, nr] for nr in blocked]
    prog += jumps + [[_BPF_RET, 0, 0, _RET_ALLOW], [_BPF_RET, 0, 0, _RET_EPERM]]
    deny = len(prog) - 1
    for i, ins in enumerate(prog):
        if any(ins is j for j in jumps):
            ins[1] = deny - (i + 1)
    return [tuple(ins) for ins in prog]


def _no_network() -> bool:
    """Install the filter; True once socket() can no longer succeed."""
    import ctypes
    import platform

    program = _seccomp_program(platform.machine())
    if program is None:
        return False

    class SockFilter(ctypes.Structure):
        _fields_ = [("code", ctypes.c_ushort), ("jt", ctypes.c_ubyte),
                    ("jf", ctypes.c_ubyte), ("k", ctypes.c_uint)]

    class SockFprog(ctypes.Structure):
        _fields_ = [("len", ctypes.c_ushort), ("filter", ctypes.POINTER(SockFilter))]

    filters = (SockFilter * len(program))(*[SockFilter(*ins) for ins in program])
    fprog = SockFprog(len(program), filters)
    libc = ctypes.CDLL(None, use_errno=True)
    libc.prctl.restype = ctypes.c_int
    ulong = ctypes.c_ulong
    if libc.prctl(_PR_SET_NO_NEW_PRIVS, ulong(1), ulong(0), ulong(0), ulong(0)) != 0:
        return False
    if libc.prctl(_PR_SET_SECCOMP, ulong(_SECCOMP_MODE_FILTER), ctypes.byref(fprog), ulong(0), ulong(0)) != 0:
        return False
    return _network_state() == "blocked"


def _network_state() -> str:
    import socket
    try:
        socket.socket(socket.AF_INET, socket.SOCK_STREAM).close()
    except PermissionError:
        return "blocked"
    except OSError:
        return "error"
    return "open"


def _secure() -> bool:
    """Lock down. False on Linux when the network can't be shut off: the
    file is then not opened at all, rather than opened with a way out."""
    _lock_down()
    if not sys.platform.startswith("linux"):
        return True  # Windows/macOS: dev only, as with the limits above
    try:
        return _no_network()
    except Exception:
        return False


def _pdf(pdf_text, data: bytes) -> dict:
    try:
        text, hidden = pdf_text.read_pdf(data)
        return {"text": text, "hidden": hidden}
    except pdf_text.PdfRejected as exc:
        return {"rejected": str(exc)}


def _layout(pdf_text, data: bytes) -> dict:
    """The ATS checker's read: the text, then how the page is laid out. A
    refused file gets no second look."""
    result = _pdf(pdf_text, data)
    return result if "rejected" in result else {**result, "layout": pdf_text.read_layout(data)}


def _image(Image, ImageOps, data: bytes) -> dict:
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    warnings.simplefilter("error", Image.DecompressionBombWarning)
    img = Image.open(io.BytesIO(data), formats=IMAGE_FORMATS)
    img.load()
    img = ImageOps.exif_transpose(img)
    img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
    out = io.BytesIO()
    # Freshly encoded pixels, nothing carried over: no metadata (EXIF, GPS),
    # no extra chunks, nothing a decoder further on could trip over.
    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        img.convert("RGBA").save(out, "PNG")
        mime = "image/png"
    else:
        img.convert("RGB").save(out, "JPEG", quality=90)
        mime = "image/jpeg"
    return {"image": base64.b64encode(out.getvalue()).decode("ascii"), "mime": mime}


def _inspect() -> dict:
    """What a file opened here could reach: the environment, who we run as,
    the limits. For the tests and the startup check — no file involved."""
    import os
    report: dict = {"env": sorted(os.environ)}
    if hasattr(os, "geteuid"):
        report["uid"] = os.geteuid()
    try:
        import resource
        report["limits"] = {
            name: resource.getrlimit(getattr(resource, name))[1]
            for name in ("RLIMIT_AS", "RLIMIT_CPU", "RLIMIT_FSIZE", "RLIMIT_NPROC")
        }
    except ImportError:
        pass
    return report


def main() -> None:
    job = sys.argv[1] if len(sys.argv) > 1 else ""
    if job == "inspect":
        secured = _secure()
        report = _inspect()
        report["secured"] = secured
        report["network"] = _network_state()
        sys.stdout.write(json.dumps(report))
        return
    if job not in ("pdf", "layout", "image"):
        sys.exit(2)
    loaded = _load(job)
    if not _secure():
        sys.stdout.write(json.dumps({"error": "network lock-down unavailable"}))
        sys.stdout.flush()
        return
    data = sys.stdin.buffer.read(MAX_INPUT_BYTES + 1)
    if len(data) > MAX_INPUT_BYTES:
        result = {"rejected": "File is too large."}
    else:
        try:
            if job == "image":
                result = _image(*loaded, data)
            else:
                result = (_pdf if job == "pdf" else _layout)(loaded, data)
        except Exception as exc:  # a broken file, not a crash worth a traceback
            result = {"error": type(exc).__name__}
    sys.stdout.write(json.dumps(result))
    sys.stdout.flush()


if __name__ == "__main__":
    main()

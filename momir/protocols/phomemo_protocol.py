"""ESC/POS-based Phomemo printer protocol over BLE."""

import asyncio
import struct

from PIL import Image

from momir.printer_profiles import PrinterProfile

SERVICE_UUID = "0000ff00-0000-1000-8000-00805f9b34fb"
WRITE_UUID = "0000ff02-0000-1000-8000-00805f9b34fb"
NOTIFY_UUID = "0000ff03-0000-1000-8000-00805f9b34fb"

MAX_LINES_PER_BLOCK = 255
POST_PRINT_DELAY = 2.0

PROFILE_M02 = PrinterProfile(
    name="M02",
    print_width=384,
    init_commands=b'\x1b\x40\x1f\x11\x02\x04\x1b\x61\x01\x1f\x11\x24\x00',
    finalize_commands=b'\x1b\x64\x02\x1b\x64\x02\x1f\x11\x08\x1f\x11\x0e\x1f\x11\x07\x1f\x11\x09',
)

PROFILE_M02S = PrinterProfile(
    name="M02S",
    print_width=576,
    init_commands=b'\x1b\x40\x1f\x11\x02\x04\x1b\x61\x01\x1f\x11\x24\x00',
    finalize_commands=b'\x1b\x64\x02\x1b\x64\x02\x1f\x11\x08\x1f\x11\x0e\x1f\x11\x07\x1f\x11\x09',
    chunks_per_burst=2,
)

PROFILE_M04S = PrinterProfile(
    name="M04S",
    print_width=1232,
    init_commands=(
        b'\x1f\x11\x02\x04'
        b'\x1f\x11\x37\x96'
        b'\x1f\x11\x0b'
        b'\x1f\x11\x35\x00'
    ),
    finalize_commands=b'\x1b\x64\x02',
    chunk_size=205,
    chunks_per_burst=3,
    burst_delay=0.05,
)

DEFAULT_PROFILE = PROFILE_M02S
DEVICE_NAMES = ("M04S", "M04AS", "M02S", "M02 Pro", "M02", "T02", "Mr.in_")


def pack_image_to_bytes(img: Image.Image, bytes_per_line: int) -> bytes:
    """Pack a 1-bit image into printer bytes. Width must match bytes_per_line * 8."""
    assert img.mode == "1"
    assert img.width == bytes_per_line * 8

    result = bytearray()
    for y in range(img.height):
        for x_byte in range(bytes_per_line):
            byte = 0
            for bit in range(8):
                px = img.getpixel((x_byte * 8 + bit, y))
                if px == 0:
                    byte |= 1 << (7 - bit)
            if byte == 0x0A:
                byte = 0x14
            result.append(byte)
    return bytes(result)


def build_print_commands(
    img: Image.Image, profile: PrinterProfile | None = None
) -> bytes:
    """Build ESC/POS commands for the given printer profile."""
    if profile is None:
        profile = DEFAULT_PROFILE
    if profile.protocol != "escpos":
        raise ValueError(f"ESC/POS command generation is not supported for {profile.name}")

    bitmap = pack_image_to_bytes(img, profile.bytes_per_line)
    commands = bytearray()
    commands.extend(profile.init_commands)

    total_lines = img.height
    offset = 0
    while offset < total_lines:
        lines = min(MAX_LINES_PER_BLOCK, total_lines - offset)
        commands.extend(b'\x1d\x76\x30\x00')
        commands.extend(struct.pack('<H', profile.bytes_per_line))
        commands.extend(struct.pack('<H', lines))
        start = offset * profile.bytes_per_line
        end = start + (lines * profile.bytes_per_line)
        commands.extend(bitmap[start:end])
        offset += lines

    commands.extend(profile.finalize_commands)
    return bytes(commands)


def write_dry_run(
    img: Image.Image, output_path: str, profile: PrinterProfile | None = None
) -> int:
    """Write generated Phomemo ESC/POS commands to a file."""
    commands = build_print_commands(img, profile)
    with open(output_path, "wb") as output_file:
        output_file.write(commands)
    return len(commands)


class PhomemoProtocol:
    """Implements the ESC/POS-based Phomemo protocol over Bleak."""

    supports_raw_commands = True

    @classmethod
    def detect_profile(cls, device_name: str | None) -> PrinterProfile | None:
        name = device_name.upper() if device_name else ""
        if "M04" in name:
            return PROFILE_M04S
        if "M02S" in name or "M02 PRO" in name:
            return PROFILE_M02S
        if "T02" in name or "M02" in name:
            return PROFILE_M02
        return None

    @classmethod
    def get_device_names(cls) -> tuple[str, ...]:
        return DEVICE_NAMES

    def __init__(self, client, profile: PrinterProfile):
        self._client = client
        self._profile = profile

    async def start(self) -> None:
        pass

    async def stop(self) -> None:
        pass

    async def print_image(self, img: Image.Image) -> None:
        await self.send_raw_commands(build_print_commands(img, self._profile))

    async def send_raw_commands(self, commands: bytes) -> None:
        chunk_size = self._profile.chunk_size
        burst = self._profile.chunks_per_burst
        delay = self._profile.burst_delay
        chunks = [
            commands[i:i + chunk_size]
            for i in range(0, len(commands), chunk_size)
        ]
        for i, chunk in enumerate(chunks):
            await self._client.write_gatt_char(WRITE_UUID, chunk, response=False)
            if (i + 1) % burst == 0:
                await asyncio.sleep(delay)
        await asyncio.sleep(POST_PRINT_DELAY)

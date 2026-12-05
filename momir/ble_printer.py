"""BLE connection and print orchestration for supported thermal printers."""

import asyncio
from enum import Enum
from PIL import Image
from momir.printer_profiles import PrinterProfile
from momir.protocols import (
    DEFAULT_PROFILE,
    PrinterProtocol,
    create_protocol,
    detect_profile,
    get_device_names,
)

DEVICE_NAMES = get_device_names()


class PrinterState(str, Enum):
    DISCONNECTED = "disconnected"
    CONNECTING = "connecting"
    READY = "ready"
    PRINTING = "printing"


# --- BLE Connection Layer ---

try:
    from bleak import BleakClient, BleakScanner
except ImportError:
    BleakClient = None
    BleakScanner = None


class BLEPrinter:
    def __init__(self):
        self._client: BleakClient | None = None
        self._state = PrinterState.DISCONNECTED
        self._lock = asyncio.Lock()
        self._profile = DEFAULT_PROFILE
        self._device_name: str | None = None
        self._protocol: PrinterProtocol | None = None

    @property
    def state(self) -> PrinterState:
        return self._state

    @property
    def profile(self) -> PrinterProfile:
        return self._profile

    @property
    def device_name(self) -> str | None:
        return self._device_name

    def _on_disconnect(self, client) -> None:
        """Callback fired by bleak when BLE link drops."""
        self._state = PrinterState.DISCONNECTED
        self._client = None
        self._protocol = None

    async def _cleanup_client(self):
        """Best-effort disconnect and cleanup of the BLE client."""
        client = self._client
        self._client = None
        protocol = self._protocol
        self._protocol = None
        if protocol is not None:
            try:
                await protocol.stop()
            except Exception:
                pass
        if client is not None:
            try:
                if client.is_connected:
                    await client.disconnect()
            except Exception:
                pass

    async def _scan_device(self, timeout: float = 10.0):
        if BleakScanner is None:
            raise RuntimeError("bleak not installed")
        devices = await BleakScanner.discover(timeout=timeout)
        for d in devices:
            if d.name and any(name in d.name for name in DEVICE_NAMES):
                return d
        return None

    async def scan(self, timeout: float = 10.0) -> tuple[str, str] | None:
        """Scan for printer. Returns (address, name) or None."""
        device = await self._scan_device(timeout)
        if device is None:
            return None
        return (device.address, device.name)

    async def _connect_locked(self, address: str | None = None) -> bool:
        """Internal connect — caller must hold self._lock."""
        # Check for stale READY state
        if self._state == PrinterState.READY:
            if self._client and self._client.is_connected:
                return True
            # Stale — fall through to reconnect
            self._state = PrinterState.DISCONNECTED
            self._client = None
        if self._state == PrinterState.CONNECTING:
            return False
        if self._state == PrinterState.PRINTING:
            return False
        if self._state != PrinterState.DISCONNECTED:
            return False

        self._state = PrinterState.CONNECTING
        try:
            if address is None:
                device = await self._scan_device()
                if device is None:
                    self._state = PrinterState.DISCONNECTED
                    return False
                address = device.address
                self._device_name = device.name
            else:
                device = address
            self._profile = detect_profile(self._device_name or "")
            self._client = BleakClient(device, disconnected_callback=self._on_disconnect)
            await self._client.connect()
            protocol = create_protocol(
                self._profile.protocol, self._client, self._profile
            )
            self._protocol = protocol
            await protocol.start()
            self._state = PrinterState.READY
            return True
        except Exception:
            self._state = PrinterState.DISCONNECTED
            await self._cleanup_client()
            return False

    async def connect(self, address: str | None = None) -> bool:
        """Connect to the printer. Thread-safe — acquires lock."""
        async with self._lock:
            return await self._connect_locked(address)

    async def disconnect(self):
        """Disconnect from the printer. Thread-safe — acquires lock."""
        async with self._lock:
            await self._cleanup_client()
            self._state = PrinterState.DISCONNECTED

    async def print_image(self, img: Image.Image) -> bool:
        async with self._lock:
            if self._state != PrinterState.READY:
                if not await self._connect_locked():
                    return False
            self._state = PrinterState.PRINTING
            try:
                # Ensure 1-bit mode before any transforms
                if img.mode != "1":
                    img = img.convert("1")
                # For wide printers, rotate landscape and top-align
                if self._profile.print_width > 576:
                    img = img.rotate(90, expand=True)
                    padded = Image.new("1", (self._profile.print_width, img.height), 1)
                    padded.paste(img, (0, 0))
                    img = padded
                elif img.width != self._profile.print_width:
                    ratio = img.height / img.width
                    img = img.resize((self._profile.print_width, int(self._profile.print_width * ratio)))
                    if img.mode != "1":
                        img = img.convert("1")

                if self._protocol is None:
                    raise RuntimeError("Printer protocol is not initialized")
                await self._protocol.print_image(img)
                self._state = PrinterState.READY
                return True
            except Exception:
                await self._cleanup_client()
                self._state = PrinterState.DISCONNECTED
                return False
            finally:
                if self._state == PrinterState.PRINTING:
                    self._state = PrinterState.DISCONNECTED

    async def send_raw_commands(self, commands: bytes) -> bool:
        """Send pre-built command bytes via BLE with chunk/burst pacing."""
        async with self._lock:
            if self._state != PrinterState.READY:
                if not await self._connect_locked():
                    return False
            protocol = self._protocol
            if protocol is None or not protocol.supports_raw_commands:
                return False
            self._state = PrinterState.PRINTING
            try:
                await protocol.send_raw_commands(commands)
                self._state = PrinterState.READY
                return True
            except Exception:
                await self._cleanup_client()
                self._state = PrinterState.DISCONNECTED
                return False
            finally:
                if self._state == PrinterState.PRINTING:
                    self._state = PrinterState.DISCONNECTED


if __name__ == "__main__":
    import argparse
    import sys

    parser = argparse.ArgumentParser(description="BLE Printer CLI")
    parser.add_argument("image", nargs="?", help="Path to image to print")
    parser.add_argument("--scan-only", action="store_true", help="Just scan for printers")
    parser.add_argument("--dry-run", metavar="OUTPUT", help="Write commands to file instead of printing")
    args = parser.parse_args()

    async def main():
        if args.scan_only:
            printer = BLEPrinter()
            print("Scanning for Phomemo printers...")
            result = await printer.scan()
            if result:
                addr, name = result
                profile = detect_profile(name)
                print(f"Found: {name} at {addr} ({profile.print_width} dots/line)")
            else:
                print("No printer found.")
            return

        if not args.image:
            print("Provide an image path, or use --scan-only")
            sys.exit(1)

        img = Image.open(args.image)
        if img.mode != "1":
            img = img.convert("1")

        if args.dry_run:
            from momir.protocols.phomemo_protocol import write_dry_run

            size = write_dry_run(img, args.dry_run)
            print(f"Wrote {size} bytes to {args.dry_run}")
            return

        printer = BLEPrinter()
        print("Connecting...")
        if not await printer.connect():
            print("Failed to connect.")
            sys.exit(1)
        print(f"Connected to {printer._device_name} ({printer.profile.name}, {printer.profile.print_width} dots/line)")
        print(f"Printing {img.width}x{img.height} image...")
        success = await printer.print_image(img)
        print("Success!" if success else "Print failed.")
        await printer.disconnect()

    asyncio.run(main())
